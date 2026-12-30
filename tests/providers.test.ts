/** اختبار الربط مع ستريم وMoyasar وBunny وTaqnyat وResend بردود محاكاة: يتأكد من شكل الطلبات ومن رفض أي مبلغ غير مطابق. */
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { after, test } from "node:test";
import { eq } from "drizzle-orm";
Object.assign(process.env, {
  TREE_CACHE_SECONDS: "0",
  PAYMENT_PROVIDER: "moyasar",
  MOYASAR_SECRET_KEY: "sk_test_x",
  STREAM_API_KEY: "k",
  STREAM_API_SECRET: "s",
  STREAM_WEBHOOK_SECRET: "wh",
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
const { closeDb, courses, db, enrollments, mediaAssets, orders, settings, terms, users } =
  await import("../src/db");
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
test("Moyasar: إشعار استرداد جزئي أو قديم ما يسحب المادة، والكامل يسحبها بعد سؤال البوابة", async () => {
  const p = { id: "pay_1", amount: 19900, currency: "SAR" };
  reply = () => ({ ...p, status: "refunded", refunded: 5000 });
  assert.equal(await pay.moyasarRefunded("pay_1"), false);
  reply = () => ({ ...p, status: "paid", refunded: 0 });
  assert.equal(await pay.moyasarRefunded("pay_1"), false);
  reply = () => ({ ...p, status: "refunded", refunded: 19900 });
  assert.equal(await pay.moyasarRefunded("pay_1"), true);
});
/* ---------- ستريم ---------- */
/** ستريم وهمي بنفس أشكال الردود في docs.streampay.sa، وله ذاكرة */
const S = {
  consumers: [] as any[], // eslint-disable-line
  products: [] as any[], // eslint-disable-line
  links: [] as any[], // eslint-disable-line
  invoices: [] as any[], // eslint-disable-line
  lost: "" as string,
};
const err = (status: number, code: string) =>
  Response.json({ error: { code, message: code, additional_info: null } }, { status });
const oldFetch = globalThis.fetch;
const streamFetch = (async (u: string | URL | Request, i?: RequestInit) => {
  const q = new Request(u as string, i),
    x = new URL(q.url);
  if (x.host !== "stream-app-service.streampay.sa") return oldFetch(u, i);
  const t = await q.clone().text(),
    body = t ? JSON.parse(t) : null,
    p = x.pathname.replace("/api/v2", "");
  seen.push({ url: q.url, method: q.method, body, headers: q.headers });
  if (q.headers.get("x-api-key") !== Buffer.from("k:s").toString("base64")) return err(401, "UNAUTHORIZED");
  if (q.method === "GET" && p === "/consumers") {
    const w = x.searchParams.get("search_term")!;
    return Response.json({
      data: S.consumers.filter((c) => `${c.phone_number} ${c.email}`.includes(w)),
      pagination: {},
    });
  }
  if (p === "/consumers") {
    const c = { id: `c${S.consumers.length + 1}`, ...body };
    S.consumers.push(c);
    return Response.json(c);
  }
  if (p === "/products") {
    const c = { id: `p${S.products.length + 1}`, ...body };
    S.products.push(c);
    return Response.json(c);
  }
  if (p === "/payment_links") {
    if (!S.products.some((r) => r.id === body.items[0].product_id)) return err(404, "NOT_FOUND");
    const c = { id: crypto.randomUUID(), status: "ACTIVE", ...body };
    S.links.push(c);
    return Response.json({ ...c, url: `https://streampay.sa/s/${c.id.slice(0, 5)}` });
  }
  if (/^\/payment_links\/.+\/status$/.test(p)) {
    S.links.find((l) => p.includes(l.id)).status = body.status;
    return Response.json({});
  }
  if (p === "/invoices")
    return Response.json({
      data: S.invoices.filter((v) => v.payment_link_id === x.searchParams.get("payment_link_id")),
      pagination: {},
    });
  const pay = S.invoices.flatMap((v) => v.payments).find((y) => p.includes(y.id));
  if (!pay) return err(404, "NOT_FOUND");
  if (p.endsWith("/refund")) {
    if (S.lost === "before") return err(400, "PAYMENT_REFUND_INSUFFICIENT_BALANCE");
    if (pay.current_status === "REFUNDED") return err(400, "PAYMENT_REFUNDED_ALREADY");
    pay.current_status = "REFUNDED";
    if (S.lost === "after") throw new Error("socket hang up");
  }
  return Response.json(pay);
}) as typeof fetch;
/** الطالب دفع في صفحة ستريم */
const paid = (
  link: string,
  o: { amount?: string; currency?: string; status?: string; method?: string } = {},
) => {
  const { amount = "199.00", currency = "SAR", status = "SUCCEEDED", method = "MADA" } = o,
    id = crypto.randomUUID();
  S.invoices.push({
    id: crypto.randomUUID(),
    payment_link_id: link,
    total_amount: amount,
    paid_amount: amount,
    currency,
    status: "COMPLETED",
    payments: [{ id, amount, currency, current_status: status, payment_method: method }],
  });
  return id;
};
const hook = async (event_type: string, data: object, secret = "wh", at = Math.floor(Date.now() / 1000)) => {
  const { POST } = await import("../src/app/api/payments/stream/route"),
    raw = JSON.stringify({ event_type, event_idempotency_id: crypto.randomUUID(), data });
  return (
    await POST(
      new Request("http://x/api/payments/stream", {
        method: "POST",
        body: raw,
        headers: {
          "x-webhook-signature": `t=${at},v1=${createHmac("sha256", secret).update(`${at}.${raw}`).digest("hex")}`,
        },
      }),
    )
  ).status;
};
const people: string[] = [];
const newOrder = async (phone: string | null = null, total = 19900) => {
  const [u2] = await db
    .insert(users)
    .values({ email: `s${Date.now()}${Math.random()}@example.com`, name: "طالب ستريم", phone })
    .returning();
  people.push(u2.id);
  const [o2] = await db
    .insert(orders)
    .values({ userId: u2.id, courseId: c.id, termId: t.id, price: 19900, total, provider: "stream" })
    .returning();
  return { u: u2, o: o2 };
};
const order = async (x: string) => (await db.select().from(orders).where(eq(orders.id, x)))[0];
const access = async (x: string) =>
  (await db.select().from(enrollments).where(eq(enrollments.userId, x))).filter((e) => !e.revokedAt).length;
const phone = () => `05${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
test("ستريم", async (T) => {
  process.env.PAYMENT_PROVIDER = "stream";
  globalThis.fetch = streamFetch;
  reply = () => ({});
  const shelf = `stream:${createHash("sha256").update("k").digest("hex").slice(0, 12)}`;
  await db.delete(settings).where(eq(settings.key, shelf));
  await T.test("رابط لمرة وحدة بسعر الطلب واسم الطالب، وبدون تقسيط", async () => {
    const n = phone(),
      { o } = await newOrder(n),
      url = new URL(await pay.createCheckout(o, "Java 2")),
      l = S.links.at(-1)!;
    assert.deepEqual([url.host, url.searchParams.get("language")], ["streampay.sa", "ar"]);
    assert.equal(S.products.at(-1)!.prices[0].amount, "199.00");
    assert.equal(S.consumers.at(-1)!.phone_number, `+966${n.slice(1)}`);
    assert.equal(l.organization_consumer_id, S.consumers.at(-1)!.id);
    assert.deepEqual(
      [l.max_number_of_payments, l.payment_methods.installment, l.payment_methods.bank_transfer],
      [1, false, false],
    );
    assert.ok(+new Date(l.valid_until) - Date.now() < 3601e3);
    assert.ok(l.success_redirect_url.endsWith(`/checkout/return/ok/${o.id}`));
    assert.equal((await order(o.id)).providerRef, l.id);
  });
  await T.test("نفس السعر ما يسوي منتج ثاني، والكوبون له منتجه، والمحذوف ينعمل من جديد", async () => {
    const n = S.products.length;
    await pay.createCheckout((await newOrder()).o, "Java 2");
    assert.equal(S.products.length, n);
    await pay.createCheckout((await newOrder(null, 14925)).o, "Java 2");
    assert.equal(S.products.at(-1)!.prices[0].amount, "149.25");
    S.products = S.products.map((p) => ({ ...p, id: `gone-${p.id}` }));
    await pay.createCheckout((await newOrder()).o, "Java 2");
    assert.equal(S.products.at(-1)!.prices[0].amount, "199.00");
  });
  await T.test("عميل موجود من قبل (روابط الدفع القديمة) نستخدمه، والمشابه ما ناخذه", async () => {
    const n = phone();
    S.consumers.push({ id: "old", phone_number: `+966${n.slice(1)}`, email: null });
    await pay.createCheckout((await newOrder(n)).o, "Java 2");
    assert.equal(S.links.at(-1)!.organization_consumer_id, "old");
  });
  await T.test("ما تنفتح المادة إلا بدفع ناجح ومبلغ وعملة مطابقة", async () => {
    for (const bad of [
      { status: "PENDING" },
      { status: "UNDER_REVIEW" },
      { amount: "1.00" },
      { currency: "USD" },
    ]) {
      const { u, o } = await newOrder();
      await pay.createCheckout(o, "Java 2");
      paid(S.links.at(-1)!.id, bad);
      assert.equal((await pay.reconcile(o.id))!.status, "pending", JSON.stringify(bad));
      assert.equal(await access(u.id), 0);
    }
  });
  await T.test("فشلت البطاقة ثم نجحت الثانية في نفس الصفحة", async () => {
    const { u, o } = await newOrder();
    await pay.createCheckout(o, "Java 2");
    const l = S.links.at(-1)!.id;
    paid(l, { status: "FAILED" });
    assert.equal((await pay.reconcile(o.id))!.status, "failed");
    const ref = paid(l, { method: "APPLE_PAY" }),
      x = (await pay.reconcile(o.id))!;
    assert.deepEqual([x.status, x.paymentRef, x.method, await access(u.id)], ["paid", ref, "Apple Pay", 1]);
  });
  await T.test("قفل الصفحة بعد الدفع: الإشعار يفتح المادة، وتكراره ما يسوي شيء", async () => {
    const { u, o } = await newOrder();
    await pay.createCheckout(o, "Java 2");
    const link = S.links.at(-1)!.id,
      id = paid(link),
      data = { payment: { id }, payment_link: { id: link } };
    assert.equal(await hook("PAYMENT_SUCCEEDED", data, "غلط"), 401);
    assert.equal(await access(u.id), 0);
    // إعادة إرسال بعد 12 ساعة بتوقيعها القديم
    assert.equal(await hook("PAYMENT_SUCCEEDED", data, "wh", Math.floor(Date.now() / 1000) - 43200), 200);
    const at = (await order(o.id)).paidAt;
    assert.equal(await hook("PAYMENT_SUCCEEDED", data), 200);
    assert.deepEqual([(await order(o.id)).paidAt, await access(u.id)], [at, 1]);
  });
  await T.test("إشعار مزوّر المحتوى أو لرابط ثاني في حسابه: ما يفتح شيء", async () => {
    const { u, o } = await newOrder();
    await pay.createCheckout(o, "Java 2");
    assert.equal(await hook("PAYMENT_SUCCEEDED", { payment_link: { id: S.links.at(-1)!.id } }), 200);
    assert.equal(await access(u.id), 0);
    assert.equal(await hook("PAYMENT_SUCCEEDED", { payment_link: { id: crypto.randomUUID() } }), 200);
    assert.equal(await hook("INVOICE_CREATED", {}), 200);
  });
  await T.test("ستريم واقف: نرد 503 عشان يعيد الإرسال", async () => {
    const { o } = await newOrder();
    await pay.createCheckout(o, "Java 2");
    globalThis.fetch = (async () => err(500, "X")) as typeof fetch;
    assert.equal(await hook("PAYMENT_SUCCEEDED", { payment_link: { id: S.links.at(-1)!.id } }), 503);
    globalThis.fetch = streamFetch;
  });
  await T.test("الاسترداد: الرفض يبقي المادة، وانقطاع الرد بعد التنفيذ ما يضيع", async () => {
    const { u, o } = await newOrder(),
      by = { id: u.id, name: "م", role: "admin" };
    await pay.createCheckout(o, "Java 2");
    paid(S.links.at(-1)!.id);
    await pay.reconcile(o.id);
    S.lost = "before";
    await assert.rejects(pay.refundOrder(o.id, "x", by), /رفضت بوابة الدفع/);
    assert.equal(await access(u.id), 1);
    S.lost = "after";
    await pay.refundOrder(o.id, "طلب خلال فترة الاسترجاع", by);
    S.lost = "";
    assert.deepEqual([(await order(o.id)).status, await access(u.id)], ["refunded", 0]);
  });
  await T.test("استرداد من لوحة ستريم: الإشعار يسحب المادة، والجزئي ما يسحبها", async () => {
    const { u, o } = await newOrder();
    await pay.createCheckout(o, "Java 2");
    const id = paid(S.links.at(-1)!.id),
      p = S.invoices.at(-1)!.payments[0];
    await pay.reconcile(o.id);
    p.current_status = "PARTIALLY_REFUNDED";
    await hook("PAYMENT_PARTIALLY_REFUNDED", { payment: { id } });
    await hook("PAYMENT_REFUNDED", { payment: { id } });
    assert.equal(await access(u.id), 1);
    p.current_status = "REFUNDED";
    await hook("PAYMENT_REFUNDED", { payment: { id } });
    assert.deepEqual([(await order(o.id)).status, await access(u.id)], ["refunded", 0]);
  });
  await T.test("بدأ طلب ثاني: رابط الأول ينقفل", async () => {
    const { o } = await newOrder();
    await pay.createCheckout(o, "Java 2");
    await pay.dropCheckout(await order(o.id));
    assert.equal(S.links.at(-1)!.status, "INACTIVE");
  });
  globalThis.fetch = oldFetch;
  process.env.PAYMENT_PROVIDER = "moyasar";
  await db.delete(settings).where(eq(settings.key, shelf));
  for (const x of people) {
    await db.execute(`delete from refunds where order_id in (select id from orders where user_id='${x}')`);
    await db.execute(
      `delete from payment_events where order_id in (select id from orders where user_id='${x}')`,
    );
    await db.delete(enrollments).where(eq(enrollments.userId, x));
    await db.delete(orders).where(eq(orders.userId, x));
    await db.delete(users).where(eq(users.id, x));
  }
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
test("«نبّهني»: ما يرسل قبل ما ينزل درس، ثم مرة وحدة بالجوال والبريد، والفاشل يعيد ثم يوقف", async () => {
  const { items, sections, waitlist, notifications } = await import("../src/db"),
    { tellWaiting } = await import("../src/lib/jobs"),
    m = Date.now();
  const [k] = await db
    .insert(courses)
    .values({ slug: `w-${m}`, name: "Wait", nameAr: "ت", code: "X", price: 10000, position: 99 })
    .returning();
  const [s] = await db
    .insert(sections)
    .values({ courseId: k.id, kind: "chapter", number: 1, title: "Chapter 1", position: 0 })
    .returning();
  await db.insert(waitlist).values([
    { courseId: k.id, via: "phone", contact: "0551112223", userId: u.id },
    { courseId: k.id, via: "email", contact: `a${m}@example.com` },
  ]);
  const rows = () => db.select().from(waitlist).where(eq(waitlist.courseId, k.id)),
    n0 = seen.length;
  reply = () => ({});
  try {
    await tellWaiting();
    assert.equal(seen.length, n0, "ما نزل شيء");
    await db.insert(items).values({
      courseId: k.id,
      sectionId: s.id,
      type: "text",
      title: "درس",
      status: "published",
      position: 0,
    });
    const real = globalThis.fetch;
    globalThis.fetch = (async (a: string, b?: RequestInit) =>
      String(a).includes("resend") ? new Response("", { status: 500 }) : real(a, b)) as typeof fetch;
    for (let i = 0; i < 5; i++) await tellWaiting();
    globalThis.fetch = real;
    const l = await rows(),
      sms = seen.slice(n0).filter((x) => x.url.includes("taqnyat"));
    assert.equal(sms.length, 1, "رسالة وحدة");
    assert.match(sms[0].body.body, new RegExp(`/courses/w-${m}`));
    assert.ok(l.find((w) => w.via === "phone")!.sentAt && l.find((w) => w.via === "phone")!.toldAt);
    const e = l.find((w) => w.via === "email")!;
    assert.deepEqual([e.sentAt, e.tries], [null, 3], "ثلاث محاولات ويوقف");
    assert.equal(
      (await db.select().from(notifications).where(eq(notifications.userId, u.id))).filter((x) =>
        x.link.endsWith(`w-${m}`),
      ).length,
      1,
    );
  } finally {
    await db.delete(courses).where(eq(courses.id, k.id));
    await db.delete(notifications).where(eq(notifications.userId, u.id));
  }
});
