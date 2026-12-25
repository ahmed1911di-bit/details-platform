/** اختبار الربط مع Moyasar وBunny وTaqnyat وResend بردود محاكاة: يتأكد من شكل الطلبات ومن رفض أي مبلغ غير مطابق. */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { after, test } from "node:test";
import { eq } from "drizzle-orm";
Object.assign(process.env, {
  PAYMENT_PROVIDER: "moyasar",
  MOYASAR_SECRET_KEY: "sk_test_x",
  SMS_PROVIDER: "taqnyat",
  TAQNYAT_TOKEN: "tok",
  TAQNYAT_SENDER: "DETAILS",
  EMAIL_PROVIDER: "resend",
  RESEND_API_KEY: "re",
  EMAIL_FROM: "a@b.co",
  VIDEO_PROVIDER: "bunny",
  BUNNY_LIBRARY_ID: "55",
  BUNNY_API_KEY: "bk",
  STORAGE_PROVIDER: "s3",
  S3_ENDPOINT: "https://acc.r2.cloudflarestorage.com",
  S3_BUCKET: "details",
  S3_ACCESS_KEY_ID: "id",
  S3_SECRET_ACCESS_KEY: "sec",
});
const { closeDb, courses, db, enrollments, mediaAssets, orders, terms, users } = await import("../src/db");
const pay = await import("../src/lib/pay"),
  media = await import("../src/lib/media"),
  msg = await import("../src/lib/messaging");
const seen: { url: string; method: string; body: any; headers: Headers }[] = []; // eslint-disable-line
let reply: (u: string, m: string) => unknown = () => ({});
globalThis.fetch = (async (u: string | URL | Request, i?: RequestInit) => {
  const q = u instanceof Request ? u : new Request(u, i),
    t = await q.clone().text();
  seen.push({ url: q.url, method: q.method, body: t ? JSON.parse(t) : null, headers: q.headers });
  return Response.json(reply(q.url, q.method));
}) as typeof fetch;
const [c] = await db.select().from(courses).where(eq(courses.slug, "java-2")),
  [t] = await db.select().from(terms);
const [u] = await db
  .insert(users)
  .values({ email: `t${Date.now()}@example.com`, name: "ط" })
  .returning();
const [o] = await db
  .insert(orders)
  .values({ userId: u.id, courseId: c.id, termId: t.id, price: 19900, total: 19900, provider: "moyasar" })
  .returning();
after(async () => {
  await db.execute(`delete from refunds where order_id='${o.id}'`);
  await db.delete(enrollments).where(eq(enrollments.userId, u.id));
  await db.delete(orders).where(eq(orders.id, o.id));
  await db.delete(users).where(eq(users.id, u.id));
  await closeDb();
});
const owned = async () => (await db.select().from(enrollments).where(eq(enrollments.userId, u.id)))[0];

test("Moyasar: فاتورة بالهللات، ثم لا تنفتح المادة إلا بحالة ومبلغ وعملة مطابقة", async () => {
  reply = () => ({
    id: "inv_1",
    url: "https://checkout.moyasar.com/invoices/inv_1",
    status: "initiated",
    amount: 19900,
    currency: "SAR",
  });
  assert.equal(await pay.createCheckout(o, "Java 2"), "https://checkout.moyasar.com/invoices/inv_1");
  const r = seen.at(-1)!;
  assert.equal(r.url, "https://api.moyasar.com/v1/invoices");
  assert.equal(r.body.amount, 19900);
  assert.equal(r.body.currency, "SAR");
  assert.equal(r.headers.get("authorization"), `Basic ${Buffer.from("sk_test_x:").toString("base64")}`);
  const cb = new URL(r.body.callback_url);
  assert.ok(pay.validCallback(cb.searchParams.get("order")!, cb.searchParams.get("t")!));
  assert.ok(!pay.validCallback(o.id, "x"));
  for (const x of [
    { status: "initiated", amount: 19900, currency: "SAR" },
    { status: "paid", amount: 100, currency: "SAR" },
    { status: "paid", amount: 19900, currency: "USD" },
  ]) {
    reply = () => ({ id: "inv_1", ...x });
    assert.equal((await pay.reconcile(o.id))!.status, "pending");
    assert.equal(await owned(), undefined);
  }
  reply = () => ({
    id: "inv_1",
    status: "paid",
    amount: 19900,
    currency: "SAR",
    payments: [
      { id: "pay_0", status: "failed" },
      { id: "pay_1", status: "paid", source: { type: "applepay", company: "mada" } },
    ],
  });
  const p = (await pay.reconcile(o.id))!;
  assert.deepEqual([p.status, p.paymentRef, p.method], ["paid", "pay_1", "Apple Pay (مدى)"]);
  assert.equal((await owned()).expiresOn, t.endsOn);
  assert.ok(seen.some((s) => s.url === "https://api.resend.com/emails" && s.body.to[0] === u.email));
});
test("Moyasar: فشل الاسترداد يبقي الصلاحية، ونجاحه يسحبها", async () => {
  const by = { id: u.id, name: "م", role: "admin" };
  reply = () => {
    throw new Error("down");
  };
  await assert.rejects(pay.refundOrder(o.id, "x", by), /رفضت بوابة الدفع/);
  assert.equal((await owned()).revokedAt, null);
  reply = () => ({ status: "refunded" });
  await pay.refundOrder(o.id, "x", by);
  assert.ok(
    seen.some((s) => s.url === "https://api.moyasar.com/v1/payments/pay_1/refund" && s.body.amount === 19900),
  );
  assert.ok((await owned()).revokedAt);
});
test("Bunny: توقيع مجلد الفيديو بنفس خوارزمية المرجع الرسمي، وبيانات رفع بدون كشف المفتاح", async () => {
  const url = media.bunnyUrl("vz.b-cdn.net", "key", "abc", 1700000000),
    sig = createHmac("sha256", "key")
      .update("/abc/" + "1700000000" + "token_path=/abc/")
      .digest("base64url");
  assert.equal(
    url,
    `https://vz.b-cdn.net/bcdn_token=HS256-${sig}&token_path=%2Fabc%2F&expires=1700000000/abc/playlist.m3u8`,
  );
  reply = () => ({ guid: "g-1" });
  const p = await media.startUpload("video", "x.mp4", 1000);
  assert.ok(p.via === "tus" && p.headers.VideoId === "g-1" && !JSON.stringify(p).includes("bk"));
  let [a] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, p.assetId));
  await media.finishUpload(a);
  [a] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, p.assetId));
  reply = () => ({ status: 4, length: 754, storageSize: 5 });
  await media.refreshAsset(a);
  [a] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, p.assetId));
  assert.deepEqual([a.status, a.durationSec], ["ready", 754]);
  await db.delete(mediaAssets).where(eq(mediaAssets.id, a.id));
});
test("R2/S3: رابط رفع وتحميل موقّع ومؤقت", async () => {
  const p = await media.startUpload("pdf", "x.pdf", 1000);
  assert.ok(
    p.via === "put" &&
      p.url.startsWith("https://acc.r2.cloudflarestorage.com/details/pdf/") &&
      /X-Amz-Signature=/.test(p.url) &&
      !p.url.includes("sec"),
  );
  const [a] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, p.assetId));
  assert.match(await media.fileUrl(a, true), /X-Amz-Expires=600.*X-Amz-Signature=/);
  await db.delete(mediaAssets).where(eq(mediaAssets.id, a.id));
});
test("Taqnyat: الرقم بصيغة 966 والمرسل المعتمد", async () => {
  reply = () => ({});
  await msg.sendSms("0551234567", "رمز");
  const r = seen.at(-1)!;
  assert.deepEqual(r.body, { recipients: ["966551234567"], body: "رمز", sender: "DETAILS" });
  assert.equal(r.headers.get("authorization"), "Bearer tok");
});
