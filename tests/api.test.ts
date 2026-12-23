/** اختبارات القبول عبر HTTP ضد خادم شغال ببيئة تجربة (npm run db:demo قبلها). */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { and, eq, isNull, sql } from "drizzle-orm";
import { zipSync, strToU8 } from "fflate";
import { closeDb, courses, db, enrollments, items, notifications, orders, otpCodes, pendingReviews, progress, questions, rateLimits, users, mediaAssets, sections, attempts, replayEvents, javaFiles } from "../src/db";
import { hmac } from "../src/lib/crypto";
import { addDays, today } from "../src/lib/fmt";
import { BULK_COLS } from "../src/actions/content";
import { readXlsx, writeXlsx } from "../src/lib/xlsx";

const URL_ = process.env.SITE_URL ?? "http://localhost:3000";
if (process.env.APP_ENV === "production") throw new Error("لا تشغل الاختبارات على الإنتاج");
class Client {
  jar = new Map<string, string>();
  constructor(public ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1", public city = "") {}
  async fetch(path: string, init: RequestInit = {}) {
    const r = await fetch(URL_ + path, { redirect: "manual", ...init, headers: { "user-agent": this.ua, ...(this.city && { "x-vercel-ip-city": this.city }), cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "), ...init.headers } });
    for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(";")[0].split("="); if (v) this.jar.set(k, v); else this.jar.delete(k); }
    return r;
  }
  async call(name: string, input: unknown = {}, headers: Record<string, string> = { origin: URL_ }) {
    const r = await this.fetch(`/api/a/${name}`, { method: "POST", body: JSON.stringify(input), headers: { "content-type": "application/json", ...headers } });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: r.status, body: (await r.json()) as any };
  }
  async text(path: string) { return (await this.fetch(path)).text(); }
  /** الصفحة غير موجودة (الرد يتدفق بحالة 200 مع noindex، فنفحص المحتوى) */
  async gone(path: string) { const r = await this.fetch(path); return r.status === 404 || (await r.text()).includes("ما لقينا هذه الصفحة"); }
  async login(phone: string) {
    const code = "4321";
    await db.insert(otpCodes).values({ target: phone, codeHash: hmac(`${phone}:${code}`, "otp"), expiresAt: new Date(Date.now() + 60e3) });
    return this.call("otpVerify", { to: { via: "phone", value: phone }, code });
  }
}
const rnd = () => "05" + String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
const [c2] = await db.select().from(courses).where(eq(courses.slug, "java-2"));
const item = async (t: string) => (await db.select().from(items).where(and(eq(items.courseId, c2.id), eq(items.title, t))))[0];
const free = await item("Chapter 1 (Part 1) | Defining Classes"), paid = await item("Chapter 1 (Part 2) | Constructors"), quiz = await item("اختبار قصير | Chapter 6 Generics"), soon = await item("Chapter 7 (Part 1) | JFrame Basics"), draft = await item("Chapter 7 (Part 2) | Layout Managers");
const admin = new Client(), student = new Client(), visitor = new Client();
const phone = rnd();
after(async () => { await db.delete(rateLimits); await closeDb(); });

async function buy(c: Client, code = "", method = "مدى") {
  const price = c2.price, k = code ? (await c.call("coupon", { courseId: c2.id, code })).body : null;
  const r = await c.call("checkout", { courseId: c2.id, code, expected: k?.total ?? price });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const id = r.body.url.split("order=")[1], [o] = await db.select().from(orders).where(eq(orders.id, id));
  const raw = JSON.stringify({ id: crypto.randomUUID(), orderId: id, amount: o.total, paid: true, method });
  return { id, raw, sig: hmac(raw, "mock-webhook"), total: o.total };
}
const hook = (raw: string, sig: string) => fetch(`${URL_}/api/payments/mock`, { method: "POST", body: raw, headers: { "x-signature": sig } });

test("زائر: لوحة التحكم مقفلة، والمدفوع مرفوض، والمجاني مفتوح", async () => {
  const r = await visitor.fetch("/admin/sales");
  assert.ok([302, 303, 307].includes(r.status) && r.headers.get("location")!.includes("/login"));
  assert.equal((await visitor.call("itemSave", { id: free.id, title: "x" })).status, 401);
  assert.equal((await visitor.call("video", { itemId: paid.id })).status, 403);
  assert.equal((await visitor.call("video", { itemId: soon.id })).status, 403);
  assert.equal((await visitor.call("video", { itemId: draft.id })).status, 404);
  const v = await visitor.call("video", { itemId: free.id });
  assert.equal(v.status, 200);
  const m = await visitor.fetch(v.body.url);
  assert.ok(m.status === 200 && (await m.text()).includes("#EXTM3U"));
  assert.equal((await visitor.fetch(v.body.url.replace(/stream\/(.)/, (_: string, x: string) => `stream/${x === "a" ? "b" : "a"}`))).status, 403);
  assert.equal((await visitor.fetch(v.body.url.replace("playlist.m3u8", "..%2F..%2Fpdf%2Fx.pdf"))).status, 404);
  const html = await visitor.text(`/courses/java-2`);
  assert.ok(!html.includes("نسبة الإنجاز") && !html.includes("Layout Managers") && html.includes("JFrame Basics"));
  assert.ok(await visitor.gone(`/lesson/${draft.id}`));
});
test("الأرقام في الرئيسية تطابق صفحة المادة", async () => {
  const pick = (h: string) => /(\d+ أقسام|\d+ قسمًا)<\/span><span>· (?:<!-- -->)?([^<]+)/.exec(h);
  const home = await visitor.text("/"), page = await visitor.text("/courses/java-2");
  const at = home.indexOf('href="/courses/java-2"', home.indexOf('id="courses"')), a = pick(home.slice(home.lastIndexOf("CS1241", at), at)), b = pick(page);
  assert.ok(a && b, "لقينا الأرقام"); assert.equal(a![1] + a![2], b![1] + b![2]);
});
test("CSRF والتحويل لموقع خارجي", async () => {
  assert.equal((await visitor.call("logout", {}, {})).status, 403);
  assert.equal((await visitor.call("logout", {}, { origin: "https://evil.example" })).status, 403);
  assert.equal((await visitor.call("logout", {}, { origin: URL_, "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await visitor.call("constructor")).status, 404);
});
test("OTP: ثلاث محاولات خاطئة ثم قفل، حتى مع الرمز الصحيح", async () => {
  const c = new Client(), p = rnd();
  assert.equal((await c.call("otpSend", { via: "phone", value: p })).status, 200);
  assert.equal((await c.call("otpSend", { via: "phone", value: p })).status, 429, "فاصل بين الرسائل");
  await db.insert(otpCodes).values({ target: p, codeHash: hmac(`${p}:4321`, "otp"), expiresAt: new Date(Date.now() + 60e3) });
  const to = { via: "phone", value: p };
  assert.match((await c.call("otpVerify", { to, code: "1111" })).body.error, /محاولتان/);
  assert.match((await c.call("otpVerify", { to, code: "1111" })).body.error, /محاولة واحدة/);
  const l = await c.call("otpVerify", { to, code: "1111" });
  assert.ok(l.status === 429 && l.body.locked);
  assert.equal((await c.login(p)).status, 429);
  assert.equal((await c.call("otpSend", { via: "phone", value: "0512" })).status, 400);
});
test("OTP: الرمز المنتهي مرفوض، والمستخدم ما يشتغل مرتين", async () => {
  const c = new Client(), p = rnd(), to = { via: "phone", value: p };
  await db.insert(otpCodes).values({ target: p, codeHash: hmac(`${p}:4321`, "otp"), expiresAt: new Date(Date.now() - 1000) });
  assert.ok((await c.call("otpVerify", { to, code: "4321" })).body.expired);
  assert.equal((await c.login(p)).status, 200);
  assert.equal((await new Client().call("otpVerify", { to, code: "4321" })).status, 400);
});
test("شراء: كوبون خاطئ برسالة عامة، والدفع يفتح المادة من الإشعار فقط", async () => {
  assert.equal((await student.login(phone)).body.needsName, true);
  assert.equal((await student.call("profile", { name: "طالب اختبار" })).status, 200);
  const bad = await student.call("coupon", { courseId: c2.id, code: "NOPE" }), old = await student.call("coupon", { courseId: c2.id, code: "OLD10" });
  assert.ok(bad.status === 400 && bad.body.error === old.body.error && !/TEST20/.test(JSON.stringify(bad.body)));
  const { total } = (await student.call("coupon", { courseId: c2.id, code: "test20" })).body;
  assert.equal(total, 15920);
  assert.equal((await student.call("checkout", { courseId: c2.id, code: "TEST20", expected: 100 })).status, 409, "ما نقبل سعرًا من المتصفح");
  const o = await buy(student, "TEST20");
  assert.equal(o.total, 15920);
  await student.fetch(`/checkout/result?order=${o.id}`);
  assert.equal((await student.call("video", { itemId: paid.id })).status, 403, "رجوع المتصفح ما يفتح المادة");
  assert.equal((await hook(o.raw, "forged")).status, 401);
  assert.equal((await hook(o.raw.replace("15920", "1"), hmac(o.raw.replace("15920", "1"), "mock-webhook"))).status, 400);
  assert.equal((await student.call("video", { itemId: paid.id })).status, 403);
  assert.equal((await hook(o.raw, o.sig)).status, 200);
  assert.equal((await hook(o.raw, o.sig)).status, 200, "تكرار الإشعار آمن");
  assert.equal((await student.call("video", { itemId: paid.id })).status, 200);
  assert.ok((await student.text(`/checkout/result?order=${o.id}`)).includes("تم الدفع بنجاح"));
  assert.ok(!(await student.text(`/invoice/${o.id}`)).includes("ضريب"));
  assert.equal((await student.call("checkout", { courseId: c2.id, expected: c2.price })).status, 400, "ما يشتري مرتين");
  const other = new Client(); await other.login(rnd());
  assert.ok(await other.gone(`/invoice/${o.id}`));
  assert.ok(await other.gone(`/checkout/result?order=${o.id}`));
});
test("المشغّل: يحفظ المكان بين الأجهزة، والإعادات مجهولة", async () => {
  assert.equal((await student.call("beat", { itemId: paid.id, pos: 42, watched: 10, replayed: [1, 2] })).status, 200);
  const [me] = await db.select().from(users).where(eq(users.phone, phone));
  assert.equal((await db.select().from(progress).where(and(eq(progress.userId, me.id), eq(progress.itemId, paid.id))))[0].positionSec, 42);
  assert.ok((await db.select().from(replayEvents).where(eq(replayEvents.itemId, paid.id))).length >= 2);
  assert.equal((await visitor.call("beat", { itemId: paid.id, pos: 1, watched: 1 })).status, 401);
  const n = await student.call("noteAdd", { itemId: paid.id, sec: 42, text: "ملاحظة خاصة" });
  const other = new Client(); await other.login(rnd());
  assert.equal((await other.call("noteEdit", { id: n.body.id, text: "x" })).status, 404);
  await other.call("noteDelete", { id: n.body.id });
  assert.ok((await student.text("/notes")).includes("ملاحظة خاصة"));
});
test("الاختبار القصير: بدون تسريب إجابات، الدرجة والنجاح والمراجعة", async () => {
  assert.equal((await student.call("done", { itemId: quiz.id, done: true })).status, 400, "ما يكتمل يدويًا");
  await student.call("quizStart", { itemId: quiz.id });
  const html = await student.text(`/quiz/${quiz.id}`);
  assert.ok(html.includes("تسليم الإجابات") && !html.includes("7banana") && !html.includes("correctIndex") && !html.includes("Wrapper Class"));
  const [me] = await db.select().from(users).where(eq(users.phone, phone)), qs = await db.select().from(questions).where(and(eq(questions.itemId, quiz.id), isNull(questions.deletedAt))).orderBy(questions.position);
  const [a] = await db.select().from(attempts).where(and(eq(attempts.userId, me.id), isNull(attempts.submittedAt)));
  const ends = a.endsAt.getTime();
  await student.call("quizStart", { itemId: quiz.id });
  assert.equal((await db.select().from(attempts).where(eq(attempts.id, a.id)))[0].endsAt.getTime(), ends, "التحديث ما يرجع الوقت");
  const ans = { [qs[0].id]: qs[0].correctIndex, [qs[1].id]: (qs[1].correctIndex + 1) % 4, [qs[2].id]: "7 banana", [qs[3].id]: " Hi5 \n10" };
  assert.equal((await student.call("quizSubmit", { attemptId: a.id, answers: ans })).body.blank, 1);
  assert.equal((await student.call("quizSubmit", { attemptId: a.id, answers: ans, force: true })).status, 200);
  let [r] = await db.select().from(attempts).where(eq(attempts.id, a.id));
  assert.deepEqual([r.score, r.total, r.passed], [2, 5, false]);
  const done = async () => (await db.select().from(progress).where(and(eq(progress.userId, me.id), eq(progress.itemId, quiz.id))))[0]?.completedAt;
  assert.ok(!(await done()), "الراسب ما ينحسب مكتمل");
  const [p] = await db.select().from(pendingReviews).where(and(eq(pendingReviews.userId, me.id), eq(pendingReviews.status, "pending")));
  assert.equal(p.value, "7 banana");
  { const r = await admin.login("0500000001"); if (r.body.confirm) await admin.call("confirmDevice", { ticket: r.body.confirm.ticket }); }
  assert.equal((await admin.call("answerAccept", { id: p.id })).status, 200);
  [r] = await db.select().from(attempts).where(eq(attempts.id, a.id));
  assert.deepEqual([r.score, r.passed], [3, true]);
  assert.ok(await done(), "ينحسب مكتمل بعد النجاح");
  assert.ok((await db.select().from(notifications).where(eq(notifications.userId, me.id))).some((n) => n.text.includes("اعتمد المدرّس")));
  assert.equal((await student.call("mistakeCheck", { questionId: qs[1].id, value: qs[1].correctIndex })).body.correct, true);
  await db.update(questions).set({ accepted: qs[2].accepted }).where(eq(questions.id, qs[2].id));
});
test("انتهاء الوقت: التسليم تلقائي والإجابات المتأخرة ما تنحسب", async () => {
  const [me] = await db.select().from(users).where(eq(users.phone, phone));
  await student.call("quizStart", { itemId: quiz.id });
  const [a] = await db.select().from(attempts).where(and(eq(attempts.userId, me.id), isNull(attempts.submittedAt)));
  await db.update(attempts).set({ endsAt: new Date(Date.now() - 10_000) }).where(eq(attempts.id, a.id));
  const [q] = await db.select().from(questions).where(eq(questions.itemId, quiz.id)).orderBy(questions.position);
  assert.equal((await student.call("quizSave", { attemptId: a.id, answers: { [q.id]: q.correctIndex } })).body.saved, false);
  await student.text(`/quiz/${quiz.id}`);
  const [r] = await db.select().from(attempts).where(eq(attempts.id, a.id));
  assert.ok(r.submittedAt && r.auto && r.score === 0);
});
test("الجهاز الثالث: تنبيه ثم خروج الأقدم", async () => {
  const p = rnd(), a = new Client(), b = new Client("Mozilla/5.0 (Windows NT 10.0) Chrome/130"), c = new Client("Mozilla/5.0 (Linux; Android 15) Chrome/130");
  await a.login(p); await b.login(p); await db.execute(sql`update devices set last_seen_at = now() - interval '1 day' where user_id = (select id from users where phone = ${p}) and name like 'iPhone%'`);
  const r = await c.login(p);
  assert.ok(r.body.confirm.device.startsWith("iPhone") && !r.body.ok);
  assert.equal((await c.call("prefs", { content: true, ann: true, expiry: true })).status, 401, "ما يدخل قبل التأكيد");
  assert.equal((await c.call("confirmDevice", { ticket: r.body.confirm.ticket })).status, 200);
  assert.equal((await new Client().call("confirmDevice", { ticket: r.body.confirm.ticket })).status, 429, "التذكرة مرة وحدة");
  const pref = { content: true, ann: true, expiry: true };
  assert.deepEqual([(await a.call("prefs", pref)).status, (await b.call("prefs", pref)).status, (await c.call("prefs", pref)).status], [401, 200, 200]);
});
test("النمط المشبوه: 3 مدن خلال 48 ساعة", async () => {
  const p = rnd(); for (const city of ["Riyadh", "Jeddah", "Dammam"]) await new Client(undefined, city).login(p).then(async (r) => r);
  const c = new Client("x", "Abha"), r = await c.login(p); await c.call("confirmDevice", { ticket: r.body.confirm.ticket });
  const [u] = await db.select().from(users).where(eq(users.phone, p));
  assert.match(u.flagReason ?? "", /3 مدن/);
});
test("المساعد: يشتغل على المحتوى، والمالية مرفوضة بـ 403 حتى عبر API", async () => {
  const p = rnd(), asst = new Client();
  assert.equal((await admin.call("assistantAdd", { name: "مساعد اختبار", contact: p, perms: ["content", "media"] })).status, 200);
  assert.equal((await admin.call("assistantAdd", { name: "x", contact: rnd(), perms: ["sales"] })).status, 400);
  assert.equal((await asst.login(p)).body.role, "assistant");
  assert.equal((await asst.call("itemSave", { id: free.id, title: free.title })).status, 200);
  for (const [n, i] of [["refund", { orderId: free.id, reason: "x" }], ["couponAdd", {}], ["courseSave", {}], ["assistantAdd", {}], ["grant", {}], ["annAdd", {}]] as const) assert.equal((await asst.call(n, i)).status, 403, n);
  assert.equal((await asst.fetch("/api/export/sales")).status, 403);
  const page = await asst.text("/admin/sales");
  assert.ok(page.includes("ما عندك صلاحية") && !page.includes("المجموع بعد الاسترداد"));
  const [u] = await db.select().from(users).where(eq(users.phone, p));
  await admin.call("assistantRemove", { userId: u.id });
  assert.equal((await asst.call("itemSave", { id: free.id, title: free.title })).status, 401);
  assert.equal((await student.call("itemSave", { id: free.id, title: "اختراق" })).status, 403);
  assert.ok(await student.gone("/admin"));
});
test("الاسترداد يسحب الصلاحية، والسجل ما ينحذف", async () => {
  const c = new Client(), p = rnd(); await c.login(p);
  const o = await buy(c, "", "Apple Pay"); await hook(o.raw, o.sig);
  assert.equal((await c.call("video", { itemId: paid.id })).status, 200);
  assert.equal((await admin.call("refund", { orderId: o.id, reason: "اختبار" })).status, 200);
  assert.equal((await c.call("video", { itemId: paid.id })).status, 403);
  assert.equal((await admin.call("refund", { orderId: o.id, reason: "اختبار" })).status, 400);
  await assert.rejects(db.execute(sql`delete from audit_log`)); await assert.rejects(db.execute(sql`update audit_log set action = 'x'`));
  const x = readXlsx(new Uint8Array(await (await admin.fetch("/api/export/sales")).arrayBuffer()));
  assert.equal(x[0][0], "رقم الفاتورة"); assert.ok(x.some((r) => r.includes("مسترد")) && x.some((r) => r.includes("TEST20")));
});
test("الطلاب: إيقاف، منح، سحب، تمديد", async () => {
  const c = new Client(), p = rnd(); await c.login(p); const [u] = await db.select().from(users).where(eq(users.phone, p));
  await admin.call("grant", { userId: u.id, courseId: c2.id, until: addDays(today(), 3) });
  assert.equal((await c.call("video", { itemId: paid.id })).status, 200);
  assert.ok((await c.text("/my")).includes("انتهاء صلاحية"), "تنبيه قبل أسبوع");
  await admin.call("extendAll", { courseId: c2.id, until: addDays(today(), 100) });
  assert.equal((await db.select().from(enrollments).where(eq(enrollments.userId, u.id)))[0].expiresOn, addDays(today(), 100));
  await db.update(enrollments).set({ expiresOn: addDays(today(), -1) }).where(eq(enrollments.userId, u.id));
  assert.equal((await c.call("video", { itemId: paid.id })).status, 403, "انتهت الصلاحية");
  await admin.call("suspend", { userId: u.id, on: true });
  assert.equal((await c.call("prefs", {})).status, 401); assert.equal((await c.login(p)).status, 403);
});
test("المحتوى: Chapter من القالب، نقل، نشر، ملفات Java من ZIP", async () => {
  const [c3] = await db.select().from(courses).where(eq(courses.slug, "java-3"));
  const ch = await admin.call("chapterAdd", { courseId: c3.id, title: "Recursion" });
  assert.ok(/^Chapter \d+ \| Recursion$/.test(ch.body.title) && ch.body.folders === 3);
  const it = await admin.call("itemAdd", { sectionId: ch.body.id, type: "code", title: "Lab 1 | ملفات" });
  const src = "public class A {\r\n\t// تعليق عربي\r\n\tint x;\r\n}\r\n", zip = zipSync({ "src/A.java": strToU8(src), "src/readme.txt": strToU8("x"), "__MACOSX/A.java": strToU8("y") });
  const up = await admin.call("javaUpload", { itemId: it.body.id, files: [{ name: "lab.zip", b64: Buffer.from(zip).toString("base64") }] });
  assert.deepEqual([up.body.added, up.body.replaced], [1, 0]);
  assert.equal((await db.select().from(javaFiles).where(eq(javaFiles.itemId, it.body.id)))[0].code, src.replace(/\r\n/g, "\n"), "نفس المسافات والتعليق العربي");
  const v = await admin.call("itemAdd", { sectionId: ch.body.id, type: "video", title: "بدون ملف" });
  assert.equal((await admin.call("itemSave", { id: v.body.id, status: "published" })).status, 400);
  assert.equal((await admin.call("itemMove", { id: v.body.id, sectionId: free.sectionId, folderId: null, order: [] })).status, 400, "ما ينتقل بين المواد");
  assert.equal((await admin.call("sectionDelete", { id: ch.body.id })).status, 400);
  await admin.call("itemDelete", { id: v.body.id }); await admin.call("itemDelete", { id: it.body.id });
  assert.equal((await admin.call("sectionDelete", { id: ch.body.id })).status, 200);
  const cl = await admin.call("cloneCourse", { courseId: c2.id, label: "اختبار" });
  assert.ok(cl.body.items > 5 && !(await visitor.text("/")).includes("Java 2 — اختبار")); assert.ok(await visitor.gone(`/courses/${cl.body.slug}`));
  const [nc] = await db.select().from(courses).where(eq(courses.slug, cl.body.slug));
  assert.equal((await admin.call("cloneDelete", { courseId: nc.id })).status, 200);
});
test("الرفع الجماعي: معاينة بالمشاكل ثم استيراد كمسودات", async () => {
  const f = Buffer.from(writeXlsx("x", [...BULK_COLS], [["Java 2", "Chapter 2", "شرح التشابتر", 1, "Chapter 2 (Part 1) | extends", "CH1_P1.mp4", "00:00 مقدمة; 00:30 مثال", "مجاني"], ["Java 2", "Chapter 2", "", 2, "", "nofile.mp4", "", "مدفوع"], ["Python", "Chapter 1", "", 1, "x", "CH1_P1.mp4", "", ""]])).toString("base64");
  const p = await admin.call("bulkPreview", { b64: f });
  assert.deepEqual(p.body.rows.map((r: { problems: string[] }) => r.problems.length), [0, 2, 1]);
  const r = await admin.call("bulkImport", { rows: p.body.rows.map((x: { cells: string[] }) => x.cells) });
  assert.deepEqual([r.body.imported, r.body.partial, r.body.skipped], [2, 1, 1]);
  const l = await db.select({ i: items }).from(items).innerJoin(sections, eq(sections.id, items.sectionId)).where(and(eq(sections.courseId, c2.id), eq(sections.number, 2)));
  assert.ok(l.every((x) => x.i.status === "draft") && l.length === 2);
  for (const x of l) await admin.call("itemDelete", { id: x.i.id });
});
test("رفع PDF: نتحقق من المحتوى مو الامتداد", async () => {
  const put = async (body: string) => { const s = await admin.call("uploadStart", { kind: "pdf", name: "ملف.pdf", size: body.length }); assert.equal((await visitor.fetch(s.body.url.split("?")[0], { method: "PUT", body, headers: { origin: URL_ } })).status, 403); assert.equal((await admin.fetch(s.body.url, { method: "PUT", body, headers: { origin: URL_ } })).status, 200); return { id: s.body.assetId, r: await admin.call("uploadFinish", { assetId: s.body.assetId }) }; };
  assert.equal((await put("<html><script>alert(1)</script>")).r.status, 400);
  const ok = await put("%PDF-1.4 test"); assert.equal(ok.r.status, 200);
  assert.equal((await admin.call("uploadStart", { kind: "pdf", name: "x.exe", size: 10 })).status, 400);
  assert.equal((await admin.call("mediaDelete", { id: ok.id })).status, 200);
  assert.equal((await admin.call("mediaDelete", { id: free.mediaId })).status, 400, "الملف المستخدم ما ينحذف");
  await db.delete(mediaAssets).where(eq(mediaAssets.status, "failed"));
});
test("المهام الدورية: نشر المجدول وإشعار واحد مجمّع", async () => {
  assert.equal((await fetch(`${URL_}/api/cron`)).status, 401);
  const run = () => fetch(`${URL_}/api/cron`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }).then((r) => r.json());
  await run();
  const t = await admin.call("itemAdd", { sectionId: free.sectionId, type: "text", title: "درس مجدول" });
  await admin.call("itemSave", { id: t.body.id, status: "scheduled", publishOn: today() });
  assert.equal((await run()).published, 1); assert.equal((await run()).published, 0);
  const [me] = await db.select().from(users).where(eq(users.phone, phone));
  assert.equal((await db.select().from(notifications).where(and(eq(notifications.userId, me.id), sql`text like '%درس مجدول%'`))).length, 1);
  await admin.call("itemDelete", { id: t.body.id });
});
test("حذف الحساب يمسح البيانات الشخصية ويبقي الفاتورة", async () => {
  const [me] = await db.select().from(users).where(eq(users.phone, phone));
  assert.equal((await student.call("deleteAccount", { confirm: "لا" })).status, 400);
  assert.equal((await student.call("deleteAccount", { confirm: "حذف" })).status, 200);
  const [u] = await db.select().from(users).where(eq(users.id, me.id));
  assert.ok(!u.name && !u.phone && !u.email && u.deletedAt); assert.equal((await db.select().from(orders).where(eq(orders.userId, me.id))).length, 1);
  assert.equal((await student.call("video", { itemId: paid.id })).status, 403);
});
test("ترويسات الأمان", async () => {
  const r = await visitor.fetch("/"); const csp = r.headers.get("content-security-policy") ?? "";
  assert.ok(/script-src 'self' 'nonce-/.test(csp) && csp.includes("frame-ancestors 'none'") && !/script-src[^;]*unsafe-inline/.test(csp));
  assert.equal(r.headers.get("x-content-type-options"), "nosniff"); assert.equal(r.headers.get("x-powered-by"), null);
  assert.match((await visitor.fetch("/login")).headers.get("x-robots-tag") ?? "", /noindex/);
});

test("ملف HTML: رفع، ونشر، وعرض معزول، وقفل المدفوع والتحميل", async () => {
  const up = async (name: string, body: string) => { const s = await admin.call("uploadStart", { kind: "html", name, size: Buffer.byteLength(body) }); assert.equal(s.status, 200); assert.equal((await admin.fetch(s.body.url, { method: "PUT", body, headers: { origin: URL_ } })).status, 200); return { id: s.body.assetId as string, r: await admin.call("uploadFinish", { assetId: s.body.assetId }) }; };
  assert.equal((await admin.call("uploadStart", { kind: "html", name: "x.php", size: 10 })).status, 400);
  assert.equal((await up("فاضي.html", "نص بدون وسوم")).r.status, 400);
  const a = await up("مراجعة.html", "<!DOCTYPE html><html><head><title>م</title></head><body><h1>مراجعة</h1></body></html>");
  assert.equal(a.r.status, 200);
  const [src] = await db.select().from(items).where(eq(items.id, paid.id));
  const add = await admin.call("itemAdd", { sectionId: src.sectionId, type: "html", title: "مراجعة تفاعلية", mediaId: a.id }); assert.equal(add.status, 200, JSON.stringify(add.body));
  const iid = add.body.id as string;
  assert.equal((await visitor.call("file", { itemId: iid, mediaId: a.id })).status, 404);
  assert.equal((await admin.call("itemSave", { id: iid, status: "published" })).status, 200);
  assert.equal((await visitor.call("file", { itemId: iid, mediaId: a.id })).status, 403);
  assert.equal((await admin.call("itemSave", { id: iid, isFree: true })).status, 200);
  const f = await visitor.call("file", { itemId: iid, mediaId: a.id }); assert.equal(f.status, 200);
  const h = await visitor.fetch(f.body.url), csp = h.headers.get("content-security-policy")!;
  assert.ok(h.status === 200 && (await h.text()).includes("<h1>مراجعة</h1>") && csp.startsWith("sandbox ") && !csp.includes("allow-same-origin") && csp.includes("frame-ancestors 'self'") && !h.headers.get("x-frame-options"));
  assert.equal((await visitor.fetch("/courses/java-2")).headers.get("x-frame-options"), "DENY");
  assert.equal((await visitor.fetch("/api/html/" + "x".repeat(40))).status, 403);
  assert.equal((await visitor.call("file", { itemId: iid, mediaId: a.id, download: true })).status, 403);
  await admin.call("itemSave", { id: iid, allowDownload: true });
  const d = await visitor.call("file", { itemId: iid, mediaId: a.id, download: true });
  assert.match((await visitor.fetch(d.body.url)).headers.get("content-disposition")!, /^attachment/);
  assert.equal((await admin.call("itemDelete", { id: iid })).status, 200); assert.equal((await admin.call("mediaDelete", { id: a.id })).status, 200);
});

test("تقدم صفحة HTML ينحفظ لكل طالب لوحده", async () => {
  const body = "<!DOCTYPE html><html><body><p>x</p></body></html>", s = await admin.call("uploadStart", { kind: "html", name: "تقدم.html", size: body.length });
  await admin.fetch(s.body.url, { method: "PUT", body, headers: { origin: URL_ } }); await admin.call("uploadFinish", { assetId: s.body.assetId });
  const [src] = await db.select().from(items).where(eq(items.id, paid.id));
  const itemId = (await admin.call("itemAdd", { sectionId: src.sectionId, type: "html", title: "تقدم", mediaId: s.body.assetId })).body.id as string;
  await admin.call("itemSave", { id: itemId, status: "published" });
  const a = new Client(), b = new Client(); await a.login(rnd()); await b.login(rnd());
  assert.equal((await a.call("htmlSave", { itemId, data: { q: "1" } })).status, 403); // غير مشترك
  await admin.call("itemSave", { id: itemId, isFree: true });
  assert.equal((await visitor.call("htmlSave", { itemId, data: { q: "1" } })).status, 401);
  assert.deepEqual((await visitor.call("htmlLoad", { itemId })).body, { user: false, data: null });
  assert.equal((await a.call("htmlSave", { itemId, data: { q1: "صح", n: "3" } })).status, 200);
  assert.deepEqual((await a.call("htmlLoad", { itemId })).body.data, { q1: "صح", n: "3" });
  assert.equal((await b.call("htmlLoad", { itemId })).body.data, null);
  assert.equal((await a.call("htmlSave", { itemId, data: { big: "x".repeat(500_000) } })).status, 400);
  assert.equal((await a.call("htmlSave", { itemId, data: { n: 3 } })).status, 400);
  assert.equal((await a.call("htmlSave", { itemId: free.id, data: { q: "1" } })).status, 400);
  await a.call("htmlSave", { itemId, data: {} });
  assert.equal((await a.call("htmlLoad", { itemId })).body.data, null);
  await admin.call("itemDelete", { id: itemId }); await admin.call("mediaDelete", { id: s.body.assetId });
});
