/** اختبارات القبول عبر HTTP ضد خادم شغال ببيئة تجربة (npm run db:demo قبلها). */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  closeDb,
  courses,
  db,
  enrollments,
  items,
  notifications,
  contactMessages,
  waitlist,
  orders,
  otpCodes,
  passwords,
  pastExams,
  pendingReviews,
  progress,
  questions,
  rateLimits,
  users,
  mediaAssets,
  sections,
  attempts,
  replayEvents,
  javaFiles,
  studyPlans,
  itemFiles,
  folders,
  examDates,
  groups,
  lessonQuestions,
  notes,
  devices,
  announcements,
  timestamps,
  surveyQuestions,
  terms,
  coupons,
  settings,
  testimonials,
  bankExams,
  bankRuns,
  bankStats,
  mistakes,
  answers,
  mediaFolders,
} from "../src/db";
import { hmac } from "../src/lib/crypto";
import { hashPassword } from "../src/lib/password";
import { addDays, today } from "../src/lib/fmt";
import { BULK_COLS } from "../src/actions/content";
import { writeXlsx } from "../src/lib/xlsx";

const URL_ = process.env.SITE_URL ?? "http://localhost:3000";
if (process.env.APP_ENV === "production") throw new Error("لا تشغل الاختبارات على الإنتاج");
const PASS = "Frost-77-java",
  PASS_HASH = await hashPassword(PASS);
class Client {
  jar = new Map<string, string>();
  constructor(
    public ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1",
    public city = "",
  ) {}
  async fetch(path: string, init: RequestInit = {}) {
    const r = await fetch(URL_ + path, {
      redirect: "manual",
      ...init,
      headers: {
        "user-agent": this.ua,
        ...(this.city && { "x-vercel-ip-city": this.city }),
        cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "),
        ...init.headers,
      },
    });
    for (const c of r.headers.getSetCookie()) {
      const [k, v] = c.split(";")[0].split("=");
      if (v) this.jar.set(k, v);
      else this.jar.delete(k);
    }
    return r;
  }
  async call(name: string, input: unknown = {}, headers: Record<string, string> = { origin: URL_ }) {
    const r = await this.fetch(`/api/a/${name}`, {
      method: "POST",
      body: JSON.stringify(input),
      headers: { "content-type": "application/json", ...headers },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: r.status, body: (await r.json()) as any };
  }
  async text(path: string) {
    return (await this.fetch(path)).text();
  }
  /** الصفحة غير موجودة (الرد يتدفق بحالة 200 مع noindex، فنفحص المحتوى) */
  async gone(path: string) {
    const r = await this.fetch(path);
    return r.status === 404 || (await r.text()).includes("ما لقينا هذه الصفحة");
  }
  async code(purpose: string, value: string, code = "4321") {
    await db.insert(otpCodes).values({
      target: value,
      codeHash: hmac(`${purpose}:${value}:${code}`, "otp"),
      expiresAt: new Date(Date.now() + 60e3),
    });
    return code;
  }
  /** دخول جاهز للاختبارات: ينشئ الحساب إذا ما كان موجود، ويمر بكل خطوات الجهاز الجديد */
  async login(phone: string) {
    let [u] = await db.select().from(users).where(eq(users.phone, phone));
    u ??= (await db.insert(users).values({ phone }).returning())[0];
    await db
      .insert(passwords)
      .values({ userId: u.id, hash: PASS_HASH })
      .onConflictDoUpdate({ target: passwords.userId, set: { hash: PASS_HASH } });
    const r = await this.call("login", { id: phone, password: PASS });
    if (!r.body.code) return r;
    return this.call("loginCode", {
      ticket: r.body.code.ticket,
      via: r.body.code.via,
      code: await this.code("login", phone),
    });
  }
}
const rnd = () => "05" + String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
const [c2] = await db.select().from(courses).where(eq(courses.slug, "java-2"));
const item = async (t: string) =>
  (
    await db
      .select()
      .from(items)
      .where(and(eq(items.courseId, c2.id), eq(items.title, t)))
  )[0];
const free = await item("Chapter 1 (Part 1) | Defining Classes"),
  paid = await item("Chapter 1 (Part 2) | Constructors"),
  quiz = await item("اختبار قصير | Chapter 6 Generics"),
  soon = await item("Chapter 7 (Part 1) | JFrame Basics"),
  draft = await item("Chapter 7 (Part 2) | Layout Managers");
const admin = new Client(),
  student = new Client(),
  visitor = new Client();
const phone = rnd();
after(async () => {
  await db.delete(rateLimits);
  await closeDb();
});

async function buy(c: Client, code = "", method = "مدى") {
  const price = c2.price,
    k = code ? (await c.call("coupon", { courseId: c2.id, code })).body : null;
  const r = await c.call("checkout", { courseId: c2.id, code, expected: k?.total ?? price });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const id = r.body.url.split("order=")[1],
    [o] = await db.select().from(orders).where(eq(orders.id, id));
  const raw = JSON.stringify({ id: crypto.randomUUID(), orderId: id, amount: o.total, paid: true, method });
  return { id, raw, sig: hmac(raw, "mock-webhook"), total: o.total };
}
const hook = (raw: string, sig: string) =>
  fetch(`${URL_}/api/payments/mock`, { method: "POST", body: raw, headers: { "x-signature": sig } });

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
  assert.equal(
    (
      await visitor.fetch(
        v.body.url.replace(/stream\/(.)/, (_: string, x: string) => `stream/${x === "a" ? "b" : "a"}`),
      )
    ).status,
    403,
  );
  assert.equal(
    (await visitor.fetch(v.body.url.replace("playlist.m3u8", "..%2F..%2Fpdf%2Fx.pdf"))).status,
    404,
  );
  const html = await visitor.text(`/courses/java-2`);
  assert.ok(
    !html.includes("نسبة الإنجاز") && !html.includes("Chapter 7 (Part 2)") && html.includes("JFrame Basics"),
  );
  assert.ok(await visitor.gone(`/lesson/${draft.id}`));
});
test("ما نعرض مدة المادة ولا عدد المقاطع في الرئيسية وصفحة المادة", async () => {
  for (const u of ["/", "/courses/java-2", "/courses/java-1"])
    assert.ok(
      !/\d+ (قسمًا|أقسام|عنصرًا|عناصر|مجلدات|قريبًا)/.test((await visitor.text(u)).replace(/<!-- -->/g, "")),
      u,
    );
});
test("CSRF والتحويل لموقع خارجي", async () => {
  assert.equal((await visitor.call("logout", {}, {})).status, 403);
  assert.equal((await visitor.call("logout", {}, { origin: "https://evil.example" })).status, 403);
  assert.equal(
    (await visitor.call("logout", {}, { origin: URL_, "sec-fetch-site": "cross-site" })).status,
    403,
  );
  assert.equal((await visitor.call("constructor")).status, 404);
});
const reg = (p: string, x = {}) => ({
  name: "طالب جديد",
  phone: p,
  email: `t${p}@example.com`,
  password: PASS,
  ...x,
});
test("إنشاء حساب: رمز واحد للجوال، ثلاث محاولات ثم قفل", async () => {
  const c = new Client(),
    p = rnd();
  for (const [x, m] of [
    [{ password: "12345678" }, /حرف/],
    [{ password: "short" }, /8 خانات/],
    [{ password: p }, /حرف/],
    [{ email: "x" }, /بريد/],
    [{ phone: "0512" }, /جوال/],
  ] as const) {
    const r = await c.call("registerSend", reg(p, x));
    assert.equal(r.status, 400);
    assert.match(r.body.error, m);
  }
  assert.equal((await c.call("registerSend", reg(p))).status, 200);
  assert.equal((await c.call("registerSend", reg(p))).status, 429, "فاصل بين الرسائل");
  assert.equal(
    (await db.select().from(users).where(eq(users.phone, p))).length,
    0,
    "ما ينفتح حساب قبل الرمز",
  );
  await c.code("register", p);
  assert.match((await c.call("register", { ...reg(p), code: "1111" })).body.error, /محاولتان/);
  assert.match((await c.call("register", { ...reg(p), code: "1111" })).body.error, /محاولة واحدة/);
  const l = await c.call("register", { ...reg(p), code: "1111" });
  assert.ok(l.status === 429 && l.body.locked);
  assert.equal(
    (await c.call("register", { ...reg(p), code: "4321" })).status,
    429,
    "مقفل حتى مع الرمز الصحيح",
  );
  const q = rnd(),
    d = new Client();
  await d.code("register", q);
  const ok = await d.call("register", { ...reg(q), code: "4321" });
  assert.deepEqual([ok.body.ok, ok.body.role, ok.body.needsName], [true, "student", false]);
  assert.equal((await d.call("prefs", { content: true, ann: true })).status, 200);
  assert.ok((await new Client().call("registerSend", reg(q))).body.exists);
  assert.equal((await new Client().call("registerSend", reg(rnd(), { email: reg(q).email }))).status, 409);
  const [u] = await db.select().from(users).where(eq(users.phone, q)),
    [h] = await db.select().from(passwords).where(eq(passwords.userId, u.id));
  assert.ok(h.hash.startsWith("scrypt$") && !h.hash.includes(PASS) && !u.emailVerifiedAt);
  const page = await d.text("/account");
  assert.ok(page.includes("كلمة المرور") && !page.includes("scrypt$"));
});
test("الرمز مربوط بغرضه ومرة وحدة، والمنتهي مرفوض", async () => {
  const c = new Client(),
    p = rnd();
  await c.code("login", p);
  assert.equal(
    (await c.call("register", { ...reg(p), code: "4321" })).status,
    400,
    "رمز الدخول ما ينفع للتسجيل",
  );
  await db.insert(otpCodes).values({
    target: p,
    codeHash: hmac(`register:${p}:4321`, "otp"),
    createdAt: new Date(Date.now() + 1000),
    expiresAt: new Date(Date.now() - 1000),
  });
  await db
    .update(otpCodes)
    .set({ consumedAt: new Date() })
    .where(eq(otpCodes.codeHash, hmac(`login:${p}:4321`, "otp")));
  assert.ok((await c.call("register", { ...reg(p), code: "4321" })).body.expired);
  await c.code("reset", p);
  assert.equal((await c.call("forgotCheck", { id: p, code: "4321" })).status, 400);
  assert.equal((await db.select().from(users).where(eq(users.phone, p))).length, 0, "الاستعادة ما تنشئ حساب");
});
test("الدخول: الجهاز المعروف بكلمة المرور فقط، والجديد يحتاج رمز، وخمس محاولات ثم قفل", async () => {
  const p = rnd(),
    mail = reg(p).email,
    a = new Client();
  await a.code("register", p);
  await a.call("register", { ...reg(p), code: "4321" });
  await a.call("logout");
  assert.equal((await a.call("prefs", {})).status, 401);
  assert.equal(
    (await a.call("login", { id: mail, password: PASS })).body.ok,
    true,
    "نفس الجهاز بدون رمز، بالبريد",
  );
  const b = new Client(),
    r = await b.call("login", { id: p, password: PASS });
  assert.ok(r.body.code && !r.body.ok && r.body.code.other === null && !JSON.stringify(r.body).includes(p));
  assert.equal((await b.call("prefs", {})).status, 401, "كلمة المرور لوحدها ما تدخله");
  await b.code("login", p);
  assert.equal(
    (await b.call("loginCode", { ticket: "x." + r.body.code.ticket, via: "phone", code: "4321" })).status,
    400,
  );
  assert.equal(
    (await b.call("loginCode", { ticket: r.body.code.ticket, via: "phone", code: "4321" })).body.ok,
    true,
  );
  const bad = await a.call("login", { id: p, password: "wrong-pass-1" }),
    none = await a.call("login", { id: rnd(), password: "wrong-pass-1" });
  assert.deepEqual(
    [bad.status, bad.body.error],
    [none.status, none.body.error],
    "نفس الرسالة سواء موجود أو لا",
  );
  for (let i = 0; i < 4; i++) await a.call("login", { id: p, password: "wrong-pass-1" });
  assert.ok((await a.call("login", { id: p, password: PASS })).body.locked);
});
test("نسيت كلمة المرور: تطلّع الأجهزة الثانية، وتغييرها من الحساب", async () => {
  const p = rnd(),
    a = new Client(),
    b = new Client();
  await a.login(p);
  const [s1, s2] = [await b.call("forgotSend", { id: p }), await b.call("forgotSend", { id: rnd() })];
  assert.deepEqual([s1.status, s1.body], [s2.status, s2.body], "ما نكشف وجود الحساب");
  await b.code("reset", p);
  const { ticket } = (await b.call("forgotCheck", { id: p, code: "4321" })).body;
  assert.match((await b.call("forgotSave", { ticket, password: "abcdefgh" })).body.error, /رقم/);
  assert.equal((await b.call("forgotSave", { ticket: ticket + "x", password: "New-pass-2026" })).status, 400);
  assert.equal(
    (await b.call("forgotSave", { ticket, password: "New-pass-2026" })).body.role,
    "student",
    "كلمة مرفوضة ما تضيّع الرمز",
  );
  assert.ok(
    (await b.call("forgotSave", { ticket, password: "Other-pass-2026" })).body.restart,
    "التذكرة مرة وحدة",
  );
  assert.equal((await a.call("prefs", {})).status, 401, "القديم طلع");
  assert.equal((await a.call("login", { id: p, password: PASS })).status, 400);
  assert.ok(
    (await a.call("login", { id: p, password: "New-pass-2026" })).body.code,
    "الجهاز المطرود يحتاج رمز",
  );
  assert.equal((await b.call("passwordSave", { current: "nope", password: "Third-pass-1" })).status, 400);
  assert.equal(
    (await b.call("passwordSave", { current: "New-pass-2026", password: "Third-pass-1" })).status,
    200,
  );
  assert.equal((await b.call("prefs", { content: true, ann: true })).status, 200, "الجهاز الحالي يبقى");
});
test("الجلسة تتجدد مع الاستخدام", async () => {
  const p = rnd(),
    a = new Client();
  await a.login(p);
  const [u] = await db.select().from(users).where(eq(users.phone, p));
  await db.execute(sql`update sessions set expires_at = now() + interval '1 day' where user_id = ${u.id}`);
  await db.execute(sql`update devices set last_seen_at = now() - interval '1 hour' where user_id = ${u.id}`);
  await a.text("/my");
  const [s] = await db.execute<{ d: number }>(
    sql`select extract(day from expires_at - now())::int as d from sessions where user_id = ${u.id}`,
  );
  assert.ok(s.d >= 59);
});
test("شراء: كوبون خاطئ برسالة عامة، والدفع يفتح المادة من الإشعار فقط", async () => {
  assert.equal((await student.login(phone)).body.needsName, true);
  assert.equal((await student.call("profile", { name: "طالب اختبار" })).status, 200);
  const bad = await student.call("coupon", { courseId: c2.id, code: "NOPE" }),
    old = await student.call("coupon", { courseId: c2.id, code: "OLD10" });
  assert.ok(
    bad.status === 400 && bad.body.error === old.body.error && !/TEST20/.test(JSON.stringify(bad.body)),
  );
  const { total } = (await student.call("coupon", { courseId: c2.id, code: "test20" })).body;
  assert.equal(total, Math.round(c2.price * 0.8));
  assert.equal(
    (await student.call("checkout", { courseId: c2.id, code: "TEST20", expected: 100 })).status,
    409,
    "ما نقبل سعرًا من المتصفح",
  );
  const o = await buy(student, "TEST20");
  assert.equal(o.total, Math.round(c2.price * 0.8));
  await student.fetch(`/checkout/result?order=${o.id}`);
  assert.equal((await student.call("video", { itemId: paid.id })).status, 403, "رجوع المتصفح ما يفتح المادة");
  assert.equal((await hook(o.raw, "forged")).status, 401);
  assert.equal(
    (
      await hook(
        o.raw.replace(String(o.total), "1"),
        hmac(o.raw.replace(String(o.total), "1"), "mock-webhook"),
      )
    ).status,
    400,
  );
  assert.equal((await student.call("video", { itemId: paid.id })).status, 403);
  assert.equal((await hook(o.raw, o.sig)).status, 200);
  assert.equal((await hook(o.raw, o.sig)).status, 200, "تكرار الإشعار آمن");
  assert.equal((await student.call("video", { itemId: paid.id })).status, 200);
  assert.ok((await student.text(`/checkout/result?order=${o.id}`)).includes("تم الدفع بنجاح"));
  assert.ok(!(await student.text(`/invoice/${o.id}`)).includes("ضريب"));
  assert.equal(
    (await student.call("checkout", { courseId: c2.id, expected: c2.price })).status,
    400,
    "ما يشتري مرتين",
  );
  const other = new Client();
  await other.login(rnd());
  assert.ok(await other.gone(`/invoice/${o.id}`));
  assert.ok(await other.gone(`/checkout/result?order=${o.id}`));
});
test("المشغّل: يحفظ المكان بين الأجهزة، والإعادات مجهولة", async () => {
  assert.equal(
    (await student.call("beat", { itemId: paid.id, pos: 42, watched: 10, replayed: [1, 2] })).status,
    200,
  );
  const [me] = await db.select().from(users).where(eq(users.phone, phone));
  assert.equal(
    (
      await db
        .select()
        .from(progress)
        .where(and(eq(progress.userId, me.id), eq(progress.itemId, paid.id)))
    )[0].positionSec,
    42,
  );
  assert.ok((await db.select().from(replayEvents).where(eq(replayEvents.itemId, paid.id))).length >= 2);
  assert.equal((await visitor.call("beat", { itemId: paid.id, pos: 1, watched: 1 })).status, 401);
  const n = await student.call("noteAdd", { itemId: paid.id, sec: 42, text: "ملاحظة خاصة" });
  const other = new Client();
  await other.login(rnd());
  assert.equal((await other.call("noteEdit", { id: n.body.id, text: "x" })).status, 404);
  await other.call("noteDelete", { id: n.body.id });
  assert.ok((await student.text("/notes")).includes("ملاحظة خاصة"));
});
test("الاختبار القصير: بدون تسريب إجابات، الدرجة والنجاح والمراجعة", async () => {
  assert.equal((await student.call("done", { itemId: quiz.id, done: true })).status, 400, "ما يكتمل يدويًا");
  await student.call("quizStart", { itemId: quiz.id });
  const html = await student.text(`/lesson/${quiz.id}`);
  assert.ok(
    html.includes("تسليم الإجابات") &&
      !html.includes("7banana") &&
      !html.includes("correctIndex") &&
      !html.includes("Wrapper Class"),
  );
  const [me] = await db.select().from(users).where(eq(users.phone, phone)),
    qs = await db
      .select()
      .from(questions)
      .where(and(eq(questions.itemId, quiz.id), isNull(questions.deletedAt)))
      .orderBy(questions.position);
  const [a] = await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.userId, me.id), isNull(attempts.submittedAt)));
  const ends = a.endsAt.getTime();
  await student.call("quizStart", { itemId: quiz.id });
  assert.equal(
    (await db.select().from(attempts).where(eq(attempts.id, a.id)))[0].endsAt.getTime(),
    ends,
    "التحديث ما يرجع الوقت",
  );
  const ans = {
    [qs[0].id]: qs[0].correctIndex,
    [qs[1].id]: (qs[1].correctIndex + 1) % 4,
    [qs[2].id]: "7 banana",
    [qs[3].id]: " Hi5 \n10",
  };
  assert.equal((await student.call("quizSubmit", { attemptId: a.id, answers: ans })).body.blank, 1);
  assert.equal(
    (await student.call("quizSubmit", { attemptId: a.id, answers: ans, force: true })).status,
    200,
  );
  let [r] = await db.select().from(attempts).where(eq(attempts.id, a.id));
  assert.deepEqual([r.score, r.total], [2, 5]);
  const done = async () =>
    (
      await db
        .select()
        .from(progress)
        .where(and(eq(progress.userId, me.id), eq(progress.itemId, quiz.id)))
    )[0]?.completedAt;
  assert.ok(await done(), "يكتمل بالحل مهما كانت الدرجة");
  {
    const h = (await student.text(`/lesson/${quiz.id}?r=${a.id}`)).replace(/<!--.*?-->/g, "");
    assert.ok(h.includes("درجتك 2 من 5") && !/ناجح|نسبة النجاح|لم تجتز/.test(h));
  }
  const [p] = await db
    .select()
    .from(pendingReviews)
    .where(and(eq(pendingReviews.userId, me.id), eq(pendingReviews.status, "pending")));
  assert.equal(p.value, "7 banana");
  {
    const r = await admin.login("0500000001");
    if (r.body.confirm) await admin.call("confirmDevice", { ticket: r.body.confirm.ticket });
  }
  assert.equal((await admin.call("answerAccept", { id: p.id })).status, 200);
  [r] = await db.select().from(attempts).where(eq(attempts.id, a.id));
  assert.equal(r.score, 3);
  assert.ok(
    (await db.select().from(notifications).where(eq(notifications.userId, me.id))).some((n) =>
      n.text.includes("اعتمد المدرّس"),
    ),
  );
  assert.equal(
    (await student.call("mistakeCheck", { questionId: qs[1].id, value: qs[1].correctIndex })).body.correct,
    true,
  );
  await db.update(questions).set({ accepted: qs[2].accepted }).where(eq(questions.id, qs[2].id));
});
test("انتهاء الوقت: التسليم تلقائي والإجابات المتأخرة ما تنحسب", async () => {
  const [me] = await db.select().from(users).where(eq(users.phone, phone));
  await student.call("quizStart", { itemId: quiz.id });
  const [a] = await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.userId, me.id), isNull(attempts.submittedAt)));
  await db
    .update(attempts)
    .set({ endsAt: new Date(Date.now() - 10_000) })
    .where(eq(attempts.id, a.id));
  const [q] = await db
    .select()
    .from(questions)
    .where(eq(questions.itemId, quiz.id))
    .orderBy(questions.position);
  assert.equal(
    (await student.call("quizSave", { attemptId: a.id, answers: { [q.id]: q.correctIndex } })).body.saved,
    false,
  );
  await student.text(`/lesson/${quiz.id}`);
  const [r] = await db.select().from(attempts).where(eq(attempts.id, a.id));
  assert.ok(r.submittedAt && r.auto && r.score === 0);
});
test("الجهاز الثالث: تنبيه ثم خروج الأقدم", async () => {
  const p = rnd(),
    a = new Client(),
    b = new Client("Mozilla/5.0 (Windows NT 10.0) Chrome/130"),
    c = new Client("Mozilla/5.0 (Linux; Android 15) Chrome/130");
  await a.login(p);
  await b.login(p);
  await db.execute(
    sql`update devices set last_seen_at = now() - interval '1 day' where user_id = (select id from users where phone = ${p}) and name like 'iPhone%'`,
  );
  const r = await c.login(p);
  assert.ok(r.body.confirm.device.startsWith("iPhone") && !r.body.ok);
  assert.equal((await c.call("prefs", { content: true, ann: true })).status, 401, "ما يدخل قبل التأكيد");
  assert.equal((await c.call("confirmDevice", { ticket: r.body.confirm.ticket })).status, 200);
  assert.equal(
    (await new Client().call("confirmDevice", { ticket: r.body.confirm.ticket })).status,
    429,
    "التذكرة مرة وحدة",
  );
  const pref = { content: true, ann: true };
  assert.deepEqual(
    [
      (await a.call("prefs", pref)).status,
      (await b.call("prefs", pref)).status,
      (await c.call("prefs", pref)).status,
    ],
    [401, 200, 200],
  );
});
test("النمط المشبوه: 3 مدن خلال 48 ساعة", async () => {
  const p = rnd();
  for (const city of ["Riyadh", "Jeddah", "Dammam"])
    await new Client(undefined, city).login(p).then(async (r) => r);
  const c = new Client("x", "Abha"),
    r = await c.login(p);
  await c.call("confirmDevice", { ticket: r.body.confirm.ticket });
  const [u] = await db.select().from(users).where(eq(users.phone, p));
  assert.match(u.flagReason ?? "", /3 مدن/);
});
test("المساعد: يشتغل على المحتوى، والمالية مرفوضة بـ 403 حتى عبر API", async () => {
  const p = rnd(),
    asst = new Client();
  assert.equal(
    (await admin.call("assistantAdd", { name: "مساعد اختبار", contact: p, perms: ["content", "media"] }))
      .status,
    200,
  );
  assert.equal(
    (await admin.call("assistantAdd", { name: "x", contact: rnd(), perms: ["sales"] })).status,
    400,
  );
  assert.equal((await asst.login(p)).body.role, "assistant");
  assert.equal((await asst.call("itemSave", { id: free.id, title: free.title })).status, 200);
  for (const [n, i] of [
    ["refund", { orderId: free.id, reason: "x" }],
    ["couponAdd", {}],
    ["courseSave", {}],
    ["assistantAdd", {}],
    ["grant", {}],
    ["annAdd", {}],
  ] as const)
    assert.equal((await asst.call(n, i)).status, 403, n);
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
  const c = new Client(),
    p = rnd();
  await c.login(p);
  const o = await buy(c, "", "Apple Pay");
  await hook(o.raw, o.sig);
  assert.equal((await c.call("video", { itemId: paid.id })).status, 200);
  assert.equal((await admin.call("refund", { orderId: o.id, reason: "اختبار" })).status, 200);
  assert.equal((await c.call("video", { itemId: paid.id })).status, 403);
  assert.equal((await admin.call("refund", { orderId: o.id, reason: "اختبار" })).status, 400);
  // نفتحها له بعد الاسترداد: منحة، وما تنحسب مدفوعة
  const [u] = await db.select().from(users).where(eq(users.phone, p));
  assert.equal(
    (await admin.call("grant", { userId: u.id, courseId: c2.id, until: addDays(today(), 3) })).status,
    200,
  );
  const [e] = await db.select().from(enrollments).where(eq(enrollments.userId, u.id));
  assert.deepEqual([e.source, e.orderId, e.revokedAt], ["grant", null, null]);
  await assert.rejects(db.execute(sql`delete from audit_log`));
  await assert.rejects(db.execute(sql`update audit_log set action = 'x'`));
  const z = unzipSync(new Uint8Array(await (await admin.fetch("/api/export/sales")).arrayBuffer())),
    x = strFromU8(z["xl/worksheets/sheet2.xml"]);
  assert.ok(x.includes("رقم الفاتورة") && x.includes(">مسترد<") && x.includes("TEST20"));
});
test("الطلاب: إيقاف، منح، سحب، تمديد", async () => {
  const c = new Client(),
    p = rnd();
  await c.login(p);
  const [u] = await db.select().from(users).where(eq(users.phone, p));
  await admin.call("grant", { userId: u.id, courseId: c2.id, until: addDays(today(), 3) });
  assert.equal((await c.call("video", { itemId: paid.id })).status, 200);
  assert.ok((await c.text("/my")).includes("انتهاء صلاحية"), "تنبيه قبل أسبوع");
  await admin.call("extendAll", { courseId: c2.id, until: addDays(today(), 100) });
  assert.equal(
    (await db.select().from(enrollments).where(eq(enrollments.userId, u.id)))[0].expiresOn,
    addDays(today(), 100),
  );
  await db
    .update(enrollments)
    .set({ expiresOn: addDays(today(), -1) })
    .where(eq(enrollments.userId, u.id));
  assert.equal((await c.call("video", { itemId: paid.id })).status, 403, "انتهت الصلاحية");
  await admin.call("suspend", { userId: u.id, on: true });
  assert.equal((await c.call("prefs", {})).status, 401);
  assert.equal((await c.login(p)).status, 403);
});
test("المحتوى: Chapter من القالب، نقل، نشر، ملفات Java من ZIP", async () => {
  const [c3] = await db.select().from(courses).where(eq(courses.slug, "java-3"));
  const ch = await admin.call("chapterAdd", { courseId: c3.id, title: "Recursion" });
  assert.ok(/^Chapter \d+ \| Recursion$/.test(ch.body.title) && ch.body.folders === 3);
  const it = await admin.call("itemAdd", { sectionId: ch.body.id, type: "code", title: "Lab 1 | ملفات" });
  const src = "public class A {\r\n\t// تعليق عربي\r\n\tint x;\r\n}\r\n",
    zip = zipSync({
      "src/A.java": strToU8(src),
      "src/readme.txt": strToU8("x"),
      "__MACOSX/A.java": strToU8("y"),
    });
  const up = await admin.call("javaUpload", {
    itemId: it.body.id,
    files: [{ name: "lab.zip", b64: Buffer.from(zip).toString("base64") }],
  });
  assert.deepEqual([up.body.added, up.body.replaced], [1, 0]);
  assert.equal(
    (await db.select().from(javaFiles).where(eq(javaFiles.itemId, it.body.id)))[0].code,
    src.replace(/\r\n/g, "\n"),
    "نفس المسافات والتعليق العربي",
  );
  const v = await admin.call("itemAdd", { sectionId: ch.body.id, type: "video", title: "بدون ملف" });
  assert.equal((await admin.call("itemSave", { id: v.body.id, status: "published" })).status, 400);
  assert.equal(
    (await admin.call("itemMove", { id: v.body.id, sectionId: free.sectionId, folderId: null, order: [] }))
      .status,
    400,
    "ما ينتقل بين المواد",
  );
  assert.equal((await admin.call("sectionDelete", { id: ch.body.id })).status, 400);
  await admin.call("itemDelete", { id: v.body.id });
  await admin.call("itemDelete", { id: it.body.id });
  assert.equal((await admin.call("sectionDelete", { id: ch.body.id })).status, 200);
  const cl = await admin.call("cloneCourse", { courseId: c2.id, label: "اختبار" });
  assert.ok(cl.body.items > 5 && !(await visitor.text("/")).includes("Java 2 — اختبار"));
  assert.ok(await visitor.gone(`/courses/${cl.body.slug}`));
  const [nc] = await db.select().from(courses).where(eq(courses.slug, cl.body.slug));
  assert.equal((await admin.call("cloneDelete", { courseId: nc.id })).status, 200);
});
test("الرفع الجماعي: معاينة بالمشاكل ثم استيراد كمسودات", async () => {
  const f = Buffer.from(
    writeXlsx(
      "x",
      [...BULK_COLS],
      [
        [
          "Java 2",
          "Chapter 2",
          "شرح التشابتر",
          1,
          "Chapter 2 (Part 1) | extends",
          "CH1_P1.mp4",
          "00:00 مقدمة; 00:30 مثال",
          "مجاني",
        ],
        ["Java 2", "Chapter 2", "", 2, "", "nofile.mp4", "", "مدفوع"],
        ["Python", "Chapter 1", "", 1, "x", "CH1_P1.mp4", "", ""],
      ],
    ),
  ).toString("base64");
  const p = await admin.call("bulkPreview", { b64: f });
  assert.deepEqual(
    p.body.rows.map((r: { problems: string[] }) => r.problems.length),
    [0, 2, 1],
  );
  const r = await admin.call("bulkImport", { rows: p.body.rows.map((x: { cells: string[] }) => x.cells) });
  assert.deepEqual([r.body.imported, r.body.partial, r.body.skipped], [2, 1, 1]);
  const l = await db
    .select({ i: items })
    .from(items)
    .innerJoin(sections, eq(sections.id, items.sectionId))
    .where(and(eq(sections.courseId, c2.id), eq(sections.number, 2)));
  const fresh = l.filter((x) => x.i.status === "draft");
  assert.equal(fresh.length, 2);
  // عنوان موجود من الهيكل بدون ملف: يتركّب عليه الملف وما يتكرر
  const name = "Chapter 2 ( Part 2 ) | The static Keyword";
  await admin.call("bulkImport", {
    rows: [
      [
        "Java 2",
        "Chapter 2",
        "شرح التشابتر",
        "",
        "chapter 2 (part 2) the static keyword",
        "CH1_P1.mp4",
        "",
        "مجاني",
      ],
    ],
  });
  const st = await db
    .select()
    .from(items)
    .where(and(eq(items.courseId, c2.id), eq(items.title, name)));
  assert.ok(st.length === 1 && st[0].mediaId);
  assert.equal(
    (await db.select().from(items).where(eq(items.title, "chapter 2 (part 2) the static keyword"))).length,
    0,
  );
  await db.update(items).set({ mediaId: null }).where(eq(items.id, st[0].id));
  for (const x of fresh) await admin.call("itemDelete", { id: x.i.id });
});
test("رفع PDF: نتحقق من المحتوى مو الامتداد", async () => {
  const put = async (body: string) => {
    const s = await admin.call("uploadStart", { kind: "pdf", name: "ملف.pdf", size: body.length });
    assert.equal(
      (await visitor.fetch(s.body.url.split("?")[0], { method: "PUT", body, headers: { origin: URL_ } }))
        .status,
      403,
    );
    assert.equal(
      (await admin.fetch(s.body.url, { method: "PUT", body, headers: { origin: URL_ } })).status,
      200,
    );
    return { id: s.body.assetId, r: await admin.call("uploadFinish", { assetId: s.body.assetId }) };
  };
  assert.equal((await put("<html><script>alert(1)</script>")).r.status, 400);
  assert.match((await put("%PDF-1.4 test")).r.body.error, /ما نقدر نكتب/);
  const ok = await put(
    "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>endobj\ntrailer<</Root 1 0 R>>",
  );
  assert.equal(ok.r.status, 200);
  assert.equal((await admin.call("uploadStart", { kind: "pdf", name: "x.exe", size: 10 })).status, 400);
  assert.equal((await admin.call("mediaDelete", { id: ok.id })).status, 200);
  assert.equal(
    (await admin.call("mediaDelete", { id: free.mediaId })).status,
    400,
    "الملف المستخدم ما ينحذف",
  );
  await db.delete(mediaAssets).where(eq(mediaAssets.status, "failed"));
});
test("المهام الدورية: نشر المجدول وإشعار واحد مجمّع", async () => {
  assert.equal((await fetch(`${URL_}/api/cron`)).status, 401);
  const run = () =>
    fetch(`${URL_}/api/cron`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }).then((r) =>
      r.json(),
    );
  await run();
  const t = await admin.call("itemAdd", { sectionId: free.sectionId, type: "text", title: "درس مجدول" });
  await admin.call("itemSave", { id: t.body.id, status: "scheduled", publishOn: today() });
  assert.equal((await run()).published, 1);
  assert.equal((await run()).published, 0);
  const [me] = await db.select().from(users).where(eq(users.phone, phone));
  assert.equal(
    (
      await db
        .select()
        .from(notifications)
        .where(and(eq(notifications.userId, me.id), sql`text like '%درس مجدول%'`))
    ).length,
    1,
  );
  await admin.call("itemDelete", { id: t.body.id });
});
test("حذف الحساب يمسح البيانات الشخصية ويبقي الفاتورة", async () => {
  const [me] = await db.select().from(users).where(eq(users.phone, phone));
  await db.execute(
    sql`insert into bank_saves(user_id, question_id) select ${me.id}, id from questions limit 1`,
  );
  await db.execute(
    sql`insert into plan_ticks(user_id, plan_id, step) select ${me.id}, id, 'x' from study_plans limit 1`,
  );
  assert.equal((await student.call("deleteAccount", { confirm: "لا" })).status, 400);
  assert.equal((await student.call("deleteAccount", { confirm: "حذف" })).status, 200);
  const [u] = await db.select().from(users).where(eq(users.id, me.id));
  assert.ok(!u.name && !u.phone && !u.email && u.deletedAt);
  assert.equal((await db.select().from(orders).where(eq(orders.userId, me.id))).length, 1);
  // كل جدول فيه user_id ما يبقى فيه شيء يخصه، غير اللي نحتاجه للحسابات
  const left = await db.execute<{ t: string }>(
    sql`select c.table_name as t from information_schema.columns c join information_schema.tables b using (table_schema, table_name) where c.table_schema = 'public' and c.column_name = 'user_id' and b.table_type = 'BASE TABLE'`,
  );
  for (const { t } of left.filter((x) => !["orders", "enrollments", "lesson_questions"].includes(x.t))) {
    const [{ n }] = await db.execute<{ n: number }>(
      sql`select count(*)::int as n from ${sql.identifier(t)} where user_id = ${me.id}`,
    );
    assert.equal(n, 0, t);
  }
  assert.equal((await student.call("video", { itemId: paid.id })).status, 403);
});
test("ترويسات الأمان", async () => {
  const r = await visitor.fetch("/");
  const csp = r.headers.get("content-security-policy") ?? "";
  assert.ok(
    /script-src 'self' 'nonce-/.test(csp) &&
      csp.includes("frame-ancestors 'none'") &&
      !/script-src[^;]*unsafe-inline/.test(csp),
  );
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.equal(r.headers.get("x-powered-by"), null);
  assert.match((await visitor.fetch("/login")).headers.get("x-robots-tag") ?? "", /noindex/);
});

test("ملف HTML: رفع، ونشر، وعرض معزول، وقفل المدفوع والتحميل", async () => {
  const up = async (name: string, body: string) => {
    const s = await admin.call("uploadStart", { kind: "html", name, size: Buffer.byteLength(body) });
    assert.equal(s.status, 200);
    assert.equal(
      (await admin.fetch(s.body.url, { method: "PUT", body, headers: { origin: URL_ } })).status,
      200,
    );
    return { id: s.body.assetId as string, r: await admin.call("uploadFinish", { assetId: s.body.assetId }) };
  };
  assert.equal((await admin.call("uploadStart", { kind: "html", name: "x.php", size: 10 })).status, 400);
  assert.equal((await up("فاضي.html", "نص بدون وسوم")).r.status, 400);
  const a = await up(
    "مراجعة.html",
    "<!DOCTYPE html><html><head><title>م</title></head><body><h1>مراجعة</h1></body></html>",
  );
  assert.equal(a.r.status, 200);
  const [src] = await db.select().from(items).where(eq(items.id, paid.id));
  const add = await admin.call("itemAdd", {
    sectionId: src.sectionId,
    type: "html",
    title: "مراجعة تفاعلية",
    mediaId: a.id,
  });
  assert.equal(add.status, 200, JSON.stringify(add.body));
  const iid = add.body.id as string;
  assert.equal((await visitor.call("file", { itemId: iid, mediaId: a.id })).status, 404);
  assert.equal((await admin.call("itemSave", { id: iid, status: "published" })).status, 200);
  assert.equal((await visitor.call("file", { itemId: iid, mediaId: a.id })).status, 403);
  assert.equal((await admin.call("itemSave", { id: iid, isFree: true })).status, 200);
  const f = await visitor.call("file", { itemId: iid, mediaId: a.id });
  assert.equal(f.status, 200);
  const h = await visitor.fetch(f.body.url),
    csp = h.headers.get("content-security-policy")!;
  assert.ok(
    h.status === 200 &&
      (await h.text()).includes("<h1>مراجعة</h1>") &&
      csp.startsWith("sandbox ") &&
      !csp.includes("allow-same-origin") &&
      csp.includes("frame-ancestors 'self'") &&
      !h.headers.get("x-frame-options"),
  );
  assert.equal((await visitor.fetch("/courses/java-2")).headers.get("x-frame-options"), "DENY");
  assert.equal((await visitor.fetch("/api/html/" + "x".repeat(40))).status, 403);
  assert.equal((await visitor.call("file", { itemId: iid, mediaId: a.id, download: true })).status, 403);
  await admin.call("itemSave", { id: iid, allowDownload: true });
  const d = await visitor.call("file", { itemId: iid, mediaId: a.id, download: true });
  assert.match((await visitor.fetch(d.body.url)).headers.get("content-disposition")!, /^attachment/);
  assert.equal((await admin.call("itemDelete", { id: iid })).status, 200);
  assert.equal((await admin.call("mediaDelete", { id: a.id })).status, 200);
});

test("تقدم صفحة HTML ينحفظ لكل طالب لوحده", async () => {
  const body = "<!DOCTYPE html><html><body><p>x</p></body></html>",
    s = await admin.call("uploadStart", { kind: "html", name: "تقدم.html", size: body.length });
  await admin.fetch(s.body.url, { method: "PUT", body, headers: { origin: URL_ } });
  await admin.call("uploadFinish", { assetId: s.body.assetId });
  const [src] = await db.select().from(items).where(eq(items.id, paid.id));
  const itemId = (
    await admin.call("itemAdd", {
      sectionId: src.sectionId,
      type: "html",
      title: "تقدم",
      mediaId: s.body.assetId,
    })
  ).body.id as string;
  await admin.call("itemSave", { id: itemId, status: "published" });
  const a = new Client(),
    b = new Client();
  await a.login(rnd());
  await b.login(rnd());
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
  await admin.call("itemDelete", { id: itemId });
  await admin.call("mediaDelete", { id: s.body.assetId });
});
test("أسلوب القناة: خطة القسم للمشتركين، والعلامات، والاختبار التجريبي، ورقم الطالب على الملف", async () => {
  const exams = await db
      .select()
      .from(sections)
      .where(and(eq(sections.courseId, c2.id), eq(sections.kind, "exams"))),
    mid = exams.find((s) => s.title === "Midterm")!;
  assert.ok(exams.length >= 5 && mid);
  const [old] = await db.select().from(studyPlans).where(eq(studyPlans.sectionId, mid.id));
  const word = "زرافة-الخطة",
    c = new Client(),
    p = rnd();
  await c.login(p);
  assert.equal((await c.call("planSave", { courseId: c2.id, title: "x" })).status, 403);
  const was = old,
    plan = await admin.call("planSave", {
      id: old?.id,
      courseId: c2.id,
      sectionId: mid.id,
      title: "خطة الفحص",
      body: "مقدمة",
      steps: [
        { title: "Chapter 1", text: word, itemIds: [paid.id] },
        { title: "", text: "", itemIds: [] },
      ],
    }),
    planId = plan.body.id as string;
  assert.equal(plan.status, 200, JSON.stringify(plan.body));
  assert.equal(
    (await db.select().from(studyPlans).where(eq(studyPlans.id, planId)))[0].steps.length,
    1,
    "الخطوة الفاضية ما تنحفظ",
  );
  assert.ok(
    !(await visitor.text(`/plan/${planId}`)).includes(word) &&
      !(await c.text(`/plan/${planId}`)).includes(word),
    "الخطة ما تنكشف لغير المشترك",
  );
  assert.equal((await c.call("planTick", { planId, step: "Chapter 1", on: true })).status, 404);
  const [u] = await db.select().from(users).where(eq(users.phone, p));
  await admin.call("grant", { userId: u.id, courseId: c2.id, until: addDays(today(), 3) });
  {
    const h = await c.text(`/plan/${planId}`);
    assert.ok(h.includes(word) && h.includes(`/lesson/${paid.id}`) && !h.includes("pstep dn"));
    assert.ok((await c.text("/courses/java-2")).includes(`/plan/${planId}`), "رابطها داخل القسم");
  }
  assert.equal((await c.call("planTick", { planId, step: "مو موجودة", on: true })).status, 400);
  assert.equal((await c.call("planTick", { planId, step: "Chapter 1", on: true })).status, 200);
  assert.ok((await c.text(`/plan/${planId}`)).includes("pstep dn"));
  assert.equal(
    (await admin.call("itemSave", { id: paid.id, badge: "must", note: "ملاحظة-فحص" })).status,
    200,
  );
  assert.equal((await admin.call("itemSave", { id: paid.id, badge: "xx" })).status, 400);
  {
    const h = await c.text(`/lesson/${paid.id}`);
    assert.ok(h.includes("مهم جدًا") && h.includes("ملاحظة-فحص"));
  }
  // رقم الطالب على ملفه، والمجاني نظيف
  const [att] = await db.select().from(itemFiles).where(eq(itemFiles.itemId, free.id));
  const lab = await item("Lab 6 | أسئلة اللاب"),
    mine = await c.call("file", { itemId: lab.id, mediaId: lab.mediaId, download: true });
  assert.equal(mine.body.marked, true);
  const bytes = new Uint8Array(await (await c.fetch(mine.body.url)).arrayBuffer()),
    orig = await admin.call("file", { itemId: lab.id, mediaId: lab.mediaId });
  assert.ok(Buffer.from(bytes.slice(0, 5)).toString() === "%PDF-" && orig.body.marked);
  assert.equal(
    (await c.call("file", { itemId: free.id, mediaId: att.mediaId })).body.marked,
    true,
    "المجاني كذلك",
  );
  // اختبار تجريبي بمؤقت، والأقسام
  const m = await admin.call("itemAdd", { sectionId: mid.id, type: "exam", title: "تجريبي فحص" });
  assert.equal(
    (
      await admin.call("examSave", {
        itemId: m.body.id,
        kind: "Midterm",
        minutes: 60,
        termLabel: "",
        doctor: "د. فلان",
        chapters: [1],
        questionsMediaId: lab.mediaId,
        answersMediaId: lab.mediaId,
        videos: [],
      })
    ).status,
    200,
  );
  assert.equal(
    (await db.select().from(pastExams).where(eq(pastExams.itemId, m.body.id)))[0].doctor,
    "",
    "الدكتور للكويز بس",
  );
  await admin.call("itemSave", { id: m.body.id, status: "published" });
  const bankPage = await c.text("/exams/java-2?t=mock"),
    paper = bankPage.indexOf("حلها على ورق بمؤقت");
  assert.ok(paper > 0);
  assert.ok(
    bankPage.slice(bankPage.lastIndexOf('id="xg-', paper)).startsWith('id="xg-mock-'),
    "التجريبي في تبويبه",
  );
  assert.equal(
    (await visitor.call("file", { itemId: free.id, mediaId: att.mediaId, download: true })).body.marked,
    false,
    "الزائر ما نقول له النسخة باسمك",
  );
  assert.ok(!(await c.text("/exams/java-2")).includes("الشعبة"));
  assert.equal(
    (await admin.call("itemAdd", { sectionId: mid.id, type: "text", title: "ورقة تجميعات" })).status,
    200,
  );
  const s = await admin.call("sectionAdd", { courseId: c2.id, kind: "exams", title: "Midterm 2" });
  assert.equal((await db.select().from(folders).where(eq(folders.sectionId, s.body.id))).length, 3);
  assert.equal((await admin.call("sectionDelete", { id: s.body.id })).status, 200);
  // موعد مربوط بخطة القسم: حذف الموعد ما يحذف الخطة
  assert.equal(
    (
      await admin.call("examDateSave", {
        courseId: c2.id,
        name: "Midterm",
        day: addDays(today(), 1),
        time: "25:00",
        planId,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await admin.call("examDateSave", {
        courseId: c2.id,
        name: "Midterm",
        day: addDays(today(), 1),
        time: "10:30",
        planId,
      })
    ).status,
    200,
  );
  const [d] = await db
    .select()
    .from(examDates)
    .where(
      and(eq(examDates.courseId, c2.id), eq(examDates.day, addDays(today(), 1)), eq(examDates.time, "10:30")),
    );
  assert.ok(d.planId === planId && d.time === "10:30");
  {
    const h = await visitor.text("/courses/java-2");
    assert.ok(!h.includes(word) && h.includes("10:30"));
  }
  await admin.call("examDateDelete", { id: d.id });
  assert.ok((await db.select().from(studyPlans).where(eq(studyPlans.sectionId, mid.id)))[0]);
  if (was)
    await db
      .update(studyPlans)
      .set({ title: was.title, body: was.body, itemIds: was.itemIds, steps: was.steps })
      .where(eq(studyPlans.id, was.id));
  else await admin.call("planDelete", { id: planId });
  for (const t of ["تجريبي فحص", "ورقة تجميعات"]) await db.delete(items).where(eq(items.title, t));
  await db.update(items).set({ badge: null, note: "" }).where(eq(items.id, paid.id));
});

test("المجموعة: كل واحد يدفع السعر المخفض، وتنفتح للكل لما يكتمل العدد أو يفعّلها المدير", async () => {
  const buyG = async (c: Client, group: string) => {
    const r = await c.call("checkout", { courseId: c2.id, group, expected: g.price });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const id = r.body.url.split("order=")[1],
      raw = JSON.stringify({
        id: crypto.randomUUID(),
        orderId: id,
        amount: g.price,
        paid: true,
        method: "مدى",
      });
    assert.equal((await hook(raw, hmac(raw, "mock-webhook"))).status, 200);
    return id as string;
  };
  const mk = async () => {
    const c = new Client(),
      p = rnd();
    await c.login(p);
    return { c, p, id: (await db.select().from(users).where(eq(users.phone, p)))[0].id };
  };
  const has = async (id: string) =>
    (
      await db
        .select()
        .from(enrollments)
        .where(
          and(eq(enrollments.userId, id), eq(enrollments.courseId, c2.id), isNull(enrollments.revokedAt)),
        )
    ).length;
  const [a, b] = [await mk(), await mk()];
  assert.equal((await visitor.call("groupCreate", { courseId: c2.id })).status, 401);
  const { code } = (await a.c.call("groupCreate", { courseId: c2.id })).body;
  assert.equal((await a.c.call("groupCreate", { courseId: c2.id })).body.code, code, "رابط واحد مفتوح");
  let [g] = await db.select().from(groups).where(eq(groups.code, code));
  assert.ok(g.price === c2.groupPrice && g.min === 5);
  assert.equal(
    (await a.c.call("checkout", { courseId: c2.id, group: "aaaaaaaa", expected: g.price })).status,
    400,
  );
  assert.equal(
    (await a.c.call("checkout", { courseId: c2.id, expected: g.price })).status,
    409,
    "السعر المخفض بدون مجموعة مرفوض",
  );
  await buyG(a.c, code);
  assert.equal(await has(a.id), 0, "دفع واحد ما يفتح المادة");
  assert.equal((await a.c.call("video", { itemId: paid.id })).status, 403);
  assert.equal(
    (await a.c.call("checkout", { courseId: c2.id, expected: c2.price })).status,
    400,
    "ما يدفع مرتين",
  );
  assert.ok((await a.c.text(`/group/${code}`)).replace(/<!-- -->/g, "").includes("دفع 1 من 5"));
  assert.ok(!(await visitor.text(`/group/${code}`)).includes(a.p), "ما نكشف بيانات الأعضاء");
  await buyG(b.c, code);
  const late: (typeof a)[] = [];
  for (let i = 0; i < 3; i++) late.push(await mk());
  await buyG(late[0].c, code);
  await buyG(late[1].c, code);
  assert.equal(await has(b.id), 0);
  await buyG(late[2].c, code);
  for (const x of [a, b, ...late]) assert.equal(await has(x.id), 1, "اكتملت وانفتحت للكل");
  assert.equal((await a.c.call("video", { itemId: paid.id })).status, 200);
  // متأخر يدخل بعد التفعيل: تنفتح له على طول، وبعد القفل ما يدخل أحد
  const l6 = await mk();
  await buyG(l6.c, code);
  assert.equal(await has(l6.id), 1);
  assert.equal((await admin.call("groupOpen", { id: g.id, open: false })).status, 200);
  const l7 = await mk();
  assert.equal(
    (await l7.c.call("checkout", { courseId: c2.id, group: code, expected: g.price })).status,
    400,
  );
  // مجموعة ثانية: استرداد يرجّع العدد، والمدير يفعّلها ناقصة
  const [m, n] = [await mk(), await mk()],
    code2 = (await m.c.call("groupCreate", { courseId: c2.id })).body.code;
  [g] = await db.select().from(groups).where(eq(groups.code, code2));
  assert.equal((await admin.call("groupActivate", { id: g.id })).status, 400, "ما دفع أحد");
  await buyG(m.c, code2);
  const o = await buyG(n.c, code2);
  assert.equal((await admin.call("refund", { orderId: o, reason: "اختبار" })).status, 200);
  assert.equal((await m.c.call("groupActivate", { id: g.id })).status, 403);
  assert.equal((await admin.call("groupActivate", { id: g.id })).body.count, 1);
  assert.deepEqual([await has(m.id), await has(n.id)], [1, 0]);
  assert.equal((await admin.call("groupActivate", { id: g.id })).status, 400);
  const pg = await admin.text("/admin/groups");
  assert.ok(pg.includes(m.p) && pg.includes("متفعلة"));
});
test("سؤال الدرس: يوصل بدون اسم، وما يظهر إلا بعد النشر", async () => {
  const c = new Client(),
    p = rnd(),
    q = "سؤال-فريد-" + crypto.randomUUID().slice(0, 8);
  await c.login(p);
  await c.call("profile", { name: "اسم السائل السري" });
  assert.equal((await visitor.call("ask", { itemId: free.id, sec: 5, body: q })).status, 401);
  assert.equal((await c.call("ask", { itemId: paid.id, sec: 5, body: q })).status, 403, "الدرس المقفل");
  assert.equal((await c.call("ask", { itemId: free.id, sec: 65, body: q })).status, 200);
  const [r] = await db.select().from(lessonQuestions).where(eq(lessonQuestions.body, q));
  const adm = await admin.text("/admin/questions");
  assert.ok(adm.includes(q) && !adm.includes("السائل السري") && !adm.includes(p));
  assert.ok(!(await c.text(`/lesson/${free.id}`)).includes(q));
  assert.equal(
    (await c.call("askSave", { id: r.id, body: q, answer: "x", status: "published" })).status,
    403,
  );
  assert.equal(
    (await admin.call("askSave", { id: r.id, body: q, answer: "", status: "published" })).status,
    400,
  );
  assert.equal(
    (await admin.call("askSave", { id: r.id, body: q + " معدّل", answer: "جواب-فريد", status: "published" }))
      .status,
    200,
  );
  const h = await visitor.text(`/lesson/${free.id}`);
  assert.ok(h.includes(q + " معدّل") && h.includes("جواب-فريد") && !h.includes("السائل السري"));
  assert.equal((await admin.call("askDelete", { id: r.id })).status, 200);
});
test("أكمل الكود: فراغات بإجابات متعددة، وبدون تسريب", async () => {
  const Q = "أكمل-فحص-" + crypto.randomUUID().slice(0, 8);
  const add = (x: object) =>
    admin.call("questionSave", { itemId: quiz.id, type: "complete", prompt: Q, ...x });
  assert.equal((await add({ code: "int x = 1;", accepted: ["1"] })).status, 400);
  assert.equal((await add({ code: "class Dog ____ Animal { ____ }", accepted: ["extends"] })).status, 400);
  assert.equal(
    (
      await add({
        code: "class Dog ____ Animal {\n  i ____;\n}",
        accepted: ["extends", "+= 1\n= i + 1"],
        explanation: "",
      })
    ).status,
    200,
  );
  const [q] = await db.select().from(questions).where(eq(questions.prompt, Q));
  const c = new Client(),
    p = rnd();
  await c.login(p);
  const [u] = await db.select().from(users).where(eq(users.phone, p));
  await admin.call("grant", { userId: u.id, courseId: c2.id, until: addDays(today(), 3) });
  const a = (await c.call("quizStart", { itemId: quiz.id })).body,
    h = await c.text(`/lesson/${quiz.id}`);
  assert.ok(h.includes(Q) && !h.includes("= i + 1"), "الإجابة ما تطلع للمتصفح");
  const at = (
    await db
      .select()
      .from(attempts)
      .where(and(eq(attempts.userId, u.id), isNull(attempts.submittedAt)))
  )[0];
  void a;
  assert.equal(
    (
      await c.call("quizSubmit", {
        attemptId: at.id,
        answers: { [q.id]: { blanks: ["extends", "=i+1"] } },
        force: true,
      })
    ).status,
    200,
  );
  const [d] = await db.select().from(attempts).where(eq(attempts.id, at.id));
  assert.equal(d.score, 1);
  assert.ok((await c.text(`/lesson/${quiz.id}?r=${at.id}`)).includes("صحيحة"));
  await admin.call("questionDelete", { id: q.id });
});

test("رقم التجربة: رمزه يطلع على الشاشة للطالب فقط، ومو للأرقام الحقيقية ولا للإدارة", async () => {
  const c = new Client(),
    p = "0500000" + String(100 + Math.floor(Math.random() * 900)),
    acct = { name: "طالب تجربة", email: `t${crypto.randomUUID().slice(0, 8)}@example.com`, password: PASS };
  await db.delete(users).where(eq(users.phone, p));
  await db.delete(rateLimits);
  const s = await c.call("registerSend", { ...acct, phone: p });
  assert.match(s.body.demo, /^\d{4}$/);
  assert.equal((await c.call("register", { ...acct, phone: p, code: s.body.demo })).status, 200);
  assert.equal(
    (await new Client().call("registerSend", { ...acct, email: "x" + acct.email, phone: rnd() })).body.demo,
    undefined,
  );
  assert.equal(
    (await new Client().call("forgotSend", { id: "0500000001" })).body.demo,
    undefined,
    "حساب المدير",
  );
  // المشترك ما يشوف المواد الثانية
  const [u] = await db.select().from(users).where(eq(users.phone, p));
  assert.ok((await c.text("/")).includes("/courses/java-1"));
  await admin.call("grant", { userId: u.id, courseId: c2.id, until: addDays(today(), 3) });
  {
    const h = await c.text("/");
    assert.ok(
      h.indexOf("/courses/java-1") > h.indexOf("مواد ثانية") && h.indexOf("مواد ثانية") > 0,
      "المواد الثانية تحت",
    );
  }
  for (const x of ["/my", "/courses/java-2", "/exams/java-2", "/announcements", "/about"]) {
    const h = await c.text(x);
    assert.ok(!h.includes("/courses/java-1") && !h.includes("/exams/java-3"), x);
  }
  const h = await c.text("/courses/java-2");
  assert.ok(!/<details[^>]*class="(sec|fold)"[^>]* open/.test(h), "ما ينفتح شيء تلقائيًا");
});

test("التراجع: كل عملية ترجع مثل ما كانت، وما يتراجع عن شيء تعدّل بعده", async () => {
  const s = (
    await db
      .select()
      .from(sections)
      .where(and(eq(sections.courseId, c2.id), eq(sections.kind, "chapter")))
  )[0];
  const last = async () => {
    const [o] = await db.execute<{ id: string; label: string }>(
      sql`select id, label from undo_ops where undone_at is null order by created_at desc limit 1`,
    );
    return o;
  };
  const undo = async () => {
    const o = await last(),
      r = await admin.call("undo", { id: o.id });
    return { ...r, label: o.label };
  };
  await admin.call("sectionRename", { id: s.id, title: "اسم مؤقت" });
  let r = await undo();
  assert.equal(r.status, 200);
  assert.match(r.label, /اسم مؤقت/);
  assert.equal((await db.select().from(sections).where(eq(sections.id, s.id)))[0].title, s.title);
  // حذف عنصر عليه تقدّم طالب: يرجع هو وتقدّم الطالب
  const add = (await admin.call("itemAdd", { sectionId: s.id, type: "text", title: "درس للتراجع" })).body
      .id as string,
    st = new Client(),
    ph = rnd();
  await st.login(ph);
  const [u] = await db.select().from(users).where(eq(users.phone, ph));
  await db.insert(progress).values({ userId: u.id, itemId: add, completedAt: new Date() });
  const before = (await db.select().from(items).where(eq(items.id, add)))[0];
  assert.equal((await admin.call("itemDelete", { id: add })).status, 200);
  r = await undo();
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual((await db.select().from(items).where(eq(items.id, add)))[0], before);
  assert.ok((await db.select().from(progress).where(eq(progress.itemId, add)))[0].completedAt);
  // حذف مجلد يفصل عناصره، والتراجع يرجّعها له
  const f = (
    await db
      .select()
      .from(items)
      .where(and(eq(items.courseId, c2.id), sql`folder_id is not null`))
  )[0];
  await admin.call("folderDelete", { id: f.folderId });
  assert.equal((await db.select().from(items).where(eq(items.id, f.id)))[0].folderId, null);
  assert.equal((await undo()).status, 200);
  assert.equal((await db.select().from(items).where(eq(items.id, f.id)))[0].folderId, f.folderId);
  // تعدّل بعدها من طريق ثاني
  await admin.call("sectionRename", { id: s.id, title: "س" });
  await db.update(sections).set({ title: "ص" }).where(eq(sections.id, s.id));
  r = await undo();
  assert.equal(r.status, 400);
  assert.match(r.body.error, /تعدّل بعدها/);
  await db.update(sections).set({ title: "س" }).where(eq(sections.id, s.id));
  assert.equal((await undo()).status, 200);
  assert.equal((await st.call("undo", { id: s.id })).status, 403);
  // عملية فشلت ما تترك أثر
  const o = await last();
  assert.equal((await admin.call("sectionDelete", { id: s.id })).status, 400);
  assert.equal((await last()).id, o.id);
  await db.delete(items).where(eq(items.id, add));
});
test("سؤال كود: ينتظر المدرس، والدرجة توصل، والتراجع يرجّعه للانتظار", async () => {
  const [quiz] = await db
    .select()
    .from(items)
    .where(and(eq(items.courseId, c2.id), eq(items.type, "quiz"), eq(items.status, "published")));
  const Q = "اكتب-كود-" + crypto.randomUUID().slice(0, 8);
  assert.equal(
    (
      await admin.call("questionSave", {
        itemId: quiz.id,
        type: "code",
        prompt: Q,
        points: 5,
        accepted: ["class Cat extends Animal { }"],
      })
    ).status,
    200,
  );
  const [q] = await db.select().from(questions).where(eq(questions.prompt, Q)),
    st = new Client(),
    ph = rnd();
  await st.login(ph);
  const [u] = await db.select().from(users).where(eq(users.phone, ph));
  await admin.call("grant", { userId: u.id, courseId: c2.id, until: addDays(today(), 3) });
  await st.call("quizStart", { itemId: quiz.id });
  let page = await st.text(`/lesson/${quiz.id}`);
  assert.ok(page.includes(Q) && !page.includes("class Cat extends Animal"), "الحل النموذجي ما يتسرب");
  const [a] = await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.userId, u.id), isNull(attempts.submittedAt)));
  assert.equal(
    (
      await st.call("quizSubmit", {
        attemptId: a.id,
        force: true,
        answers: { [q.id]: { src: "class Cat { }", files: [{ name: "Main.java", code: "class Main { }" }] } },
      })
    ).status,
    200,
  );
  const at = async () => (await db.select().from(attempts).where(eq(attempts.id, a.id)))[0];
  let x = await at();
  assert.deepEqual([x.score, x.pending], [0, 1]);
  assert.ok(x.total >= 6);
  page = (await st.text(`/lesson/${quiz.id}?r=${a.id}`)).replace(/<!--.*?-->/g, "");
  assert.ok(page.includes("ينتظر التصحيح") && !page.includes("class Cat extends Animal"));
  const adm = await admin.text("/admin/answers");
  assert.ok(adm.includes(Q) && adm.includes("Main.java"));
  const [p] = await db.select().from(pendingReviews).where(eq(pendingReviews.questionId, q.id));
  assert.equal(
    (await admin.call("codeGrade", { id: p.id, points: 3, feedback: "ناقص extends" })).status,
    200,
  );
  x = await at();
  assert.deepEqual([x.score, x.pending], [3, 0]);
  assert.equal((await admin.call("codeGrade", { id: p.id, points: 5 })).status, 404);
  page = await st.text(`/lesson/${quiz.id}?r=${a.id}`);
  assert.ok(page.includes("ناقص extends") && page.includes("الحل النموذجي"));
  assert.ok(
    (await db.select().from(notifications).where(eq(notifications.userId, u.id))).some((n) =>
      n.text.includes("3 من 5"),
    ),
  );
  const [o] = await db.execute<{ id: string }>(
    sql`select id from undo_ops where undone_at is null order by created_at desc limit 1`,
  );
  assert.equal((await admin.call("undo", { id: o.id })).status, 200);
  x = await at();
  assert.deepEqual([x.score, x.pending], [0, 1]);
  await db.delete(questions).where(eq(questions.id, q.id));
});

test("الاختبار من صفحة الاختبارات: مكانه ونشره، وسؤال كود بملف مرفق", async () => {
  const mark = crypto.randomUUID().slice(0, 8),
    T = `كويز-${mark}`,
    secs = await db
      .select()
      .from(sections)
      .where(and(eq(sections.courseId, c2.id), eq(sections.kind, "chapter"))),
    [A, B] = secs;
  const st = new Client(),
    ph = rnd();
  await st.login(ph);
  const [u] = await db.select().from(users).where(eq(users.phone, ph));
  assert.equal((await st.call("quizAdd", { sectionId: A.id, folderId: null, title: T })).status, 403);
  const add = await admin.call("quizAdd", { sectionId: A.id, folderId: null, title: T });
  assert.equal(add.status, 200);
  const id = add.body.id as string;
  const put = (o: object) =>
    admin.call("quizPlace", { itemId: id, sectionId: A.id, folderId: null, title: T, status: "draft", ...o });
  assert.match((await put({ status: "published" })).body.error, /أسئلة/, "بدون أسئلة ما ينشر");
  const [src] = await db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.kind, "pdf"), eq(mediaAssets.status, "ready"))),
    clone = async (n: string) =>
      (
        await db
          .insert(mediaAssets)
          .values({
            kind: "pdf",
            name: `${n}-${mark}.pdf`,
            provider: src.provider,
            ref: src.ref,
            status: "ready",
          })
          .returning()
      )[0],
    m = await clone("سؤال"),
    m2 = await clone("ثاني");
  assert.match(
    (await admin.call("questionSave", { itemId: id, type: "code", prompt: "", points: 5 })).body.error,
    /ارفع ملفه/,
  );
  assert.equal(
    (await admin.call("questionSave", { itemId: id, type: "code", prompt: "", points: 5, fileMediaId: m.id }))
      .status,
    200,
  );
  assert.equal((await put({ status: "published", sectionId: B.id })).status, 200);
  const [i] = await db.select().from(items).where(eq(items.id, id));
  assert.deepEqual([i.status, i.sectionId], ["published", B.id]);
  assert.ok((await see(admin, "/admin/quizzes?course=java-2")).includes(T));
  const get = (c: Client, mediaId = m.id) => c.call("file", { itemId: id, mediaId }).then((r) => r.status);
  assert.equal(await get(st), 403, "بدون اشتراك");
  assert.equal(await get(visitor), 403);
  await admin.call("grant", { userId: u.id, courseId: c2.id, until: addDays(today(), 3) });
  assert.equal(await get(st), 404, "قبل ما يبدأ");
  await st.call("quizStart", { itemId: id });
  assert.equal(await get(st), 200);
  assert.equal(await get(st, m2.id), 404, "ملف ثاني من المكتبة");
  assert.ok((await st.text(`/lesson/${id}`)).includes("ورقة السؤال"));
  assert.notEqual((await admin.call("mediaDelete", { id: m.id })).status, 200, "مستخدم في سؤال");
  await db.delete(items).where(eq(items.id, id));
  await db.delete(mediaAssets).where(eq(mediaAssets.name, m.name));
  await db.delete(mediaAssets).where(eq(mediaAssets.name, m2.name));
});

test("التدريب التفاعلي: تلميح بدون كشف الجواب، والحل بعد محاولتين، والملخص في النهاية", async () => {
  const mark = crypto.randomUUID().slice(0, 8),
    [sec] = await db
      .select()
      .from(sections)
      .where(and(eq(sections.courseId, c2.id), eq(sections.kind, "chapter")));
  const id = (
    await admin.call("quizAdd", {
      sectionId: sec.id,
      folderId: null,
      title: `كويز-${mark}`,
      interactive: true,
      timed: false,
      oneByOne: true,
    })
  ).body.id as string;
  const add = (o: object) =>
    admin
      .call("questionSave", { itemId: id, lessonIds: [free.id, paid.id], ...o })
      .then((r) => assert.equal(r.status, 200, JSON.stringify(r.body)));
  await add({
    type: "mcq",
    prompt: `أول-${mark}`,
    options: ["أ", "ب", "ج", "د"],
    correctIndex: 2,
    hint: `تلميح-${mark}`,
    explanation: `شرح-${mark}`,
  });
  await add({ type: "output", prompt: "وش يطبع؟", code: "System.out.println(5);", accepted: ["5"] });
  await add({ type: "code", prompt: "اكتب كلاس", accepted: ["class A { }"] });
  await admin.call("quizPlace", {
    itemId: id,
    sectionId: sec.id,
    folderId: null,
    title: `كويز-${mark}`,
    status: "published",
    isFree: false,
  });
  const qs = await db.select().from(questions).where(eq(questions.itemId, id)).orderBy(questions.position),
    [a, b, c] = qs;
  const st = new Client(),
    ph = rnd();
  await st.login(ph);
  const [u] = await db.select().from(users).where(eq(users.phone, ph));
  const check = (questionId: string, value: unknown) =>
      st.call("drillCheck", { itemId: id, questionId, value }),
    show = (questionId: string) => st.call("drillShow", { itemId: id, questionId });
  assert.equal((await check(a.id, 2)).status, 403, "للمشتركين");
  await admin.call("grant", { userId: u.id, courseId: c2.id, until: addDays(today(), 3) });
  let page = await st.text(`/lesson/${id}`);
  assert.ok(
    page.includes(`أول-${mark}`) &&
      page.includes("تدريب تفاعلي") &&
      !page.includes(`تلميح-${mark}`) &&
      !page.includes(`شرح-${mark}`),
    "ما يتسرب شيء",
  );
  let r = await check(a.id, 0);
  assert.deepEqual(
    [r.body.correct, r.body.tries, r.body.hint, r.body.lessons.map((l: { id: string }) => l.id)],
    [false, 1, `تلميح-${mark}`, [free.id, paid.id]],
  );
  assert.ok(!("correctIndex" in r.body));
  assert.equal((await show(a.id)).status, 400, "الحل بعد محاولتين");
  await check(a.id, 1);
  assert.equal((await show(a.id)).body.correctIndex, 2);
  r = await check(b.id, "23");
  assert.equal(r.body.near, "");
  r = await check(b.id, "5");
  assert.equal(r.body.correct, true);
  // صفحة قديمة ترسل سؤال محلول: الصح يبقى صح، والغلط ما ينحسب عليه
  assert.equal((await check(b.id, "5")).body.correct, true, "الجواب الصح ما يطلع غلط");
  r = await check(b.id, "9");
  assert.deepEqual([r.body.correct, r.body.tries], [false, 1]);
  assert.equal((await show(b.id)).body.accepted[0], "5", "المحلول يرجع له ويشوف جوابه");
  assert.equal((await check(c.id, "x")).status, 404);
  assert.equal((await show(c.id)).body.accepted[0], "class A { }");
  page = (await st.text(`/lesson/${id}`)).replace(/<!--.*?-->/g, "");
  assert.ok(
    page.includes("خلصت الأسئلة") &&
      page.includes("حليت 0 من 2 من أول محاولة") &&
      page.includes(`شرح-${mark}`),
  );
  const [p] = await db
    .select()
    .from(progress)
    .where(and(eq(progress.userId, u.id), eq(progress.itemId, id)));
  assert.ok(p?.completedAt);
  assert.ok((await st.text("/mistakes")).includes(`أول-${mark}`), "الغلط ينضاف لأخطائي");
  assert.equal((await st.call("drillReset", { itemId: id })).status, 200);
  assert.ok(!(await st.text(`/lesson/${id}`)).includes("خلصت الأسئلة"));
  assert.equal(
    (await st.call("drillCheck", { itemId: quiz.id, questionId: a.id, value: 1 })).status,
    404,
    "الاختبار العادي ما ينكشف",
  );
  assert.equal(
    (await admin.call("drillCheck", { itemId: id, questionId: b.id, value: "4" })).body.correct,
    false,
    "المدير يجربه",
  );
  await db.delete(items).where(eq(items.id, id));
});
test("«ابدأ هنا»: كل درس فيه مجاني أو للمشتركين حسب اختيار المدرس", async () => {
  const [sec] = await db
    .select()
    .from(sections)
    .where(and(eq(sections.courseId, c2.id), eq(sections.kind, "start")));
  const [i] = await db
    .insert(items)
    .values({
      courseId: c2.id,
      sectionId: sec.id,
      type: "text",
      title: "ابدأ-تجربة",
      body: "نص",
      status: "published",
    })
    .returning();
  assert.ok((await visitor.text(`/lesson/${i.id}`)).includes("للمشتركين"));
  await admin.call("itemSave", { id: i.id, isFree: true });
  assert.ok(!(await visitor.text(`/lesson/${i.id}`)).includes("للمشتركين"));
  await db.delete(items).where(eq(items.id, i.id));
});

test("السعر المخفض: ينشطب الأساسي، والدفع والكوبون على المخفض، ويوقف بعد آخر يوم", async () => {
  const [c1] = await db.select().from(courses).where(eq(courses.slug, "java-2")),
    st = new Client();
  await st.login(rnd());
  const save = (o: object) =>
    admin.call("courseSave", {
      id: c1.id,
      description: c1.description,
      price: c1.price / 100,
      groupUrl: c1.groupUrl,
      introMediaId: c1.introMediaId,
      groupPrice: c1.groupPrice && c1.groupPrice / 100,
      groupMin: c1.groupMin,
      ...o,
    });
  try {
    assert.equal((await save({ salePrice: c1.price / 100 })).status, 400, "لازم أقل من الأساسي");
    assert.equal((await save({ salePrice: 160, saleUntil: today() })).status, 200);
    const page = (await visitor.text("/courses/java-2")).replace(/<!--.*?-->/g, "");
    assert.ok(
      page.includes("\u20C1\u00a0160") &&
        new RegExp(`<s [^>]*>\u2066\u20C1\u00a0${c1.price / 100}\u2069</s>`).test(page),
    );
    assert.equal((await st.call("checkout", { courseId: c1.id, expected: c1.price })).status, 409);
    const r = await st.call("checkout", { courseId: c1.id, expected: 16000 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const [o] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, r.body.url.split("order=")[1]));
    assert.deepEqual([o.price, o.discount, o.total], [16000, 0, 16000]);
    await db
      .update(courses)
      .set({ saleUntil: addDays(today(), -1) })
      .where(eq(courses.id, c1.id));
    assert.ok(!(await visitor.text("/courses/java-2")).includes("\u20C1\u00a0160"), "انتهى التخفيض");
    assert.equal((await st.call("checkout", { courseId: c1.id, expected: c1.price })).status, 200);
  } finally {
    await db.update(courses).set({ salePrice: null, saleUntil: null }).where(eq(courses.id, c1.id));
  }
});
test("أقسام المادة: المدرس يضيف العناوين ويعدلها ويرتبها ويحذفها", async () => {
  const mark = crypto.randomUUID().slice(0, 6),
    secs = () => db.select().from(sections).where(eq(sections.courseId, c2.id)).orderBy(sections.position),
    was = await secs(),
    ch = was.find((s) => s.kind === "chapter" && s.number === 3)!;
  const h = await admin.call("sectionAdd", {
    courseId: c2.id,
    kind: "head",
    title: `عنوان-${mark}`,
    before: ch.id,
  });
  assert.equal(h.status, 200);
  let l = await secs();
  assert.equal(l[l.findIndex((s) => s.id === ch.id) - 1].id, h.body.id);
  assert.ok((await visitor.text("/courses/java-2")).includes(`عنوان-${mark}`));
  assert.equal((await admin.call("sectionRename", { id: h.body.id, title: `معدل-${mark}` })).status, 200);
  assert.ok((await visitor.text("/courses/java-2")).includes(`معدل-${mark}`));
  assert.equal(
    (await admin.call("itemAdd", { sectionId: h.body.id, type: "text", title: "x" })).status,
    400,
    "العنوان ما ينضاف داخله",
  );
  assert.equal((await admin.call("sectionDelete", { id: h.body.id })).status, 200);
  const s = await admin.call("sectionAdd", { courseId: c2.id, kind: "tutorials", title: `قسم-${mark}` });
  l = await secs();
  assert.equal(l.at(-1)!.id, s.body.id);
  assert.equal((await admin.call("sectionDelete", { id: s.body.id })).status, 200);
  assert.deepEqual(
    (await secs()).map((x) => x.id),
    was.map((x) => x.id),
  );
});

/* ---------- فحص شامل ---------- */
/** النص اللي يشوفه الشخص بدون وسوم */
const see = async (c: Client, u: string) =>
  (await c.text(u)).replace(/<script[^]*?<\/script>/g, "").replace(/<[^>]+>/g, "");
const NEEDS = await (async () => {
  const { readFile } = await import("node:fs/promises"),
    out: { name: string; need: string }[] = [];
  for (const f of ["admin", "auth", "content", "student", "bank", "bank-admin"])
    for (const m of (await readFile(`src/actions/${f}.ts`, "utf8")).matchAll(
      /export const (\w+) = action\(\s*(?:"(\w+)"|([\w(]+))/g,
    ))
      out.push({ name: m[1], need: m[2] ?? "staff" });
  return out;
})();
test("كل عملية بالموقع: الزائر والطالب والمساعد بدون صلاحية ما يوصلون لشيء مو لهم", async () => {
  assert.equal(NEEDS.length, 193);
  const st = new Client(),
    helper = new Client(),
    ph = rnd();
  await st.login(rnd());
  await helper.login(ph);
  await db.update(users).set({ role: "assistant" }).where(eq(users.phone, ph));
  for (const { name, need } of NEEDS) {
    if (need !== "any") assert.equal((await visitor.call(name)).status, 401, `زائر ${name}`);
    if (need === "staff") assert.equal((await st.call(name)).status, 403, `طالب ${name}`);
    if (need === "staff" && !["seen", "undo", "redo", "preview"].includes(name))
      assert.equal((await helper.call(name)).status, 403, `مساعد ${name}`);
    if (need === "student") assert.equal((await admin.call(name)).status, 403, `مدير ${name}`);
    // بيانات غلط ما تطيّح السيرفر
    if (!["logout", "notifsRead"].includes(name))
      for (const x of [null, [], "x", { id: "x", itemId: 5, ids: {} }]) {
        const r = await (need === "student" ? st : admin).call(name, x);
        assert.ok(r.status < 500, `${name} ${r.status}`);
      }
  }
});
test("طالب ما يوصل لشيء يخص طالب ثاني", async () => {
  const a = new Client(),
    b = new Client(),
    pa = rnd();
  await a.login(pa);
  await b.login(rnd());
  const n = (await a.call("noteAdd", { itemId: free.id, sec: 3, text: "ملاحظتي" })).body.id;
  assert.equal((await b.call("noteEdit", { id: n, text: "x" })).status, 404);
  await b.call("noteDelete", { id: n });
  const [row] = await db.select().from(notes).where(eq(notes.id, n));
  assert.equal(row.text, "ملاحظتي");
  assert.equal((await a.call("noteEdit", { id: n, text: "معدلة" })).status, 200);
  assert.ok((await see(a, "/notes")).includes("معدلة"));
  assert.ok(!(await see(b, "/notes")).includes("معدلة"));
  const o = await buy(a);
  assert.equal((await b.call("orderStatus", { orderId: o.id })).status, 404);
  assert.equal((await a.call("orderStatus", { orderId: o.id })).body.status, "pending");
  await hook(o.raw, o.sig);
  assert.equal((await a.call("orderStatus", { orderId: o.id })).body.status, "paid");
  const [{ number }] = await db.select().from(orders).where(eq(orders.id, o.id));
  assert.ok(!(await see(b, `/invoice/${o.id}`)).includes(String(number)));
  assert.ok((await see(a, `/invoice/${o.id}`)).includes(String(number)));
  assert.equal((await a.call("quizStart", { itemId: quiz.id })).status, 200);
  const [ua] = await db.select().from(users).where(eq(users.phone, pa)),
    [t] = await db.select().from(attempts).where(eq(attempts.userId, ua.id));
  assert.equal((await b.call("quizSave", { attemptId: t.id, answers: {} })).status, 404);
  assert.equal((await b.call("quizSubmit", { attemptId: t.id, answers: {}, force: true })).status, 404);
  const [d] = await db.select().from(devices).where(eq(devices.userId, ua.id));
  assert.equal((await b.call("deviceRemove", { id: d.id })).status, 404);
  assert.equal((await a.call("deviceRemove", { id: d.id })).status, 400, "جهازي الحالي");
});
test("المادة المخفية ما تنشرى", async () => {
  const st = new Client();
  await st.login(rnd());
  const cl = await admin.call("cloneCourse", { courseId: c2.id, label: "تجربة" }),
    [n] = await db.select().from(courses).where(eq(courses.slug, cl.body.slug));
  assert.equal((await st.call("checkout", { courseId: n.id, code: "", expected: n.price })).status, 404);
  assert.equal((await st.call("coupon", { courseId: n.id, code: "X" })).status, 400);
  assert.equal((await admin.call("cloneDelete", { courseId: n.id })).status, 200);
});
test("رسائل الرمز لها حد يومي", async () => {
  const p = rnd();
  await db
    .insert(rateLimits)
    .values({ key: `otp-day:${p}`, count: 10, resetAt: new Date(Date.now() + 864e5) });
  assert.equal((await new Client().call("forgotSend", { id: p })).status, 429);
});
test("لوحة التحكم: كل الأزرار الباقية تشتغل وأثرها يوصل", async () => {
  const m = crypto.randomUUID().slice(0, 8),
    ok = async (n: string, x: unknown) => {
      const r = await admin.call(n, x);
      assert.equal(r.status, 200, `${n}: ${JSON.stringify(r.body)}`);
      return r.body;
    };
  const st = new Client(),
    ph = rnd();
  await st.login(ph);
  const [u] = await db.select().from(users).where(eq(users.phone, ph));
  await ok("grant", { userId: u.id, courseId: c2.id, until: addDays(today(), 9) });
  // إعلان
  await ok("annAdd", {
    courseId: c2.id,
    title: `إعلان-${m}`,
    body: `تفاصيل-${m}`,
    pinned: false,
    membersOnly: true,
    notify: true,
  });
  const [an] = await db
    .select()
    .from(announcements)
    .where(eq(announcements.title, `إعلان-${m}`));
  assert.ok((await see(st, "/announcements")).includes(`تفاصيل-${m}`));
  assert.ok(!(await visitor.text("/announcements")).includes(`تفاصيل-${m}`), "للمشتركين فقط");
  assert.ok((await see(st, "/notifications")).includes(`إعلان-${m}`));
  await ok("annSave", { id: an.id, pinned: true });
  await ok("annDelete", { id: an.id });
  assert.ok(!(await see(st, "/announcements")).includes(`إعلان-${m}`));
  assert.equal((await st.call("notifsRead", {})).status, 200);
  assert.equal(
    (
      await db
        .select()
        .from(notifications)
        .where(and(eq(notifications.userId, u.id), isNull(notifications.readAt)))
    ).length,
    0,
  );
  // أقسام ومجلدات
  const s = await ok("sectionAdd", { courseId: c2.id, kind: "tutorials", title: `ق-${m}` });
  await ok("folderAdd", { sectionId: s.id, names: ["أ"] });
  await ok("folderAdd", { sectionId: s.id, names: ["ب"] });
  let fs = await db.select().from(folders).where(eq(folders.sectionId, s.id));
  await ok("folderSave", { id: fs[0].id, name: "ج", parentId: null });
  await ok("folderOrder", { sectionId: s.id, ids: fs.map((f) => f.id).reverse() });
  fs = await db.select().from(folders).where(eq(folders.sectionId, s.id)).orderBy(folders.position);
  assert.deepEqual(
    fs.map((f) => f.name),
    ["ب", "ج"],
  );
  const order = (
    await db.select().from(sections).where(eq(sections.courseId, c2.id)).orderBy(sections.position)
  ).map((x) => x.id);
  await ok("sectionOrder", { courseId: c2.id, ids: [...order].reverse() });
  assert.deepEqual(
    (await db.select().from(sections).where(eq(sections.courseId, c2.id)).orderBy(sections.position)).map(
      (x) => x.id,
    ),
    [...order].reverse(),
  );
  await ok("sectionOrder", { courseId: c2.id, ids: order });
  // نص، وكود، وملفاته، ونشر جماعي
  const tx = await ok("itemAdd", { sectionId: s.id, folderId: fs[0].id, type: "text", title: `نص-${m}` }),
    cd = await ok("itemAdd", { sectionId: s.id, type: "code", title: `كود-${m}` });
  await ok("itemSave", { id: tx.id, body: "شرح" });
  await ok("javaUpload", {
    itemId: cd.id,
    files: ["A", "B"].map((n) => ({
      name: `${n}.java`,
      b64: Buffer.from(`class ${n} {}`).toString("base64"),
    })),
  });
  let js = await db.select().from(javaFiles).where(eq(javaFiles.itemId, cd.id)).orderBy(javaFiles.position);
  await ok("javaSave", { id: js[0].id, exercises: ["Ex9"] });
  await ok("javaOrder", { itemId: cd.id, ids: js.map((j) => j.id).reverse() });
  await ok("javaDelete", { id: js[1].id });
  js = await db.select().from(javaFiles).where(eq(javaFiles.itemId, cd.id));
  assert.deepEqual(
    js.map((j) => [j.name, j.exercises]),
    [["A.java", ["Ex9"]]],
  );
  assert.deepEqual(await ok("publishMany", { ids: [tx.id, cd.id, draft.id] }), { published: 2, skipped: 1 });
  assert.ok((await see(st, "/courses/java-2")).includes(`كود-${m}`));
  assert.ok((await see(st, `/lesson/${cd.id}`)).includes("A.java"));
  await ok("itemSave", { id: tx.id, solutionItemId: cd.id });
  await st.call("favorite", { itemId: tx.id, on: true });
  await st.call("opened", { itemId: tx.id });
  assert.ok((await see(st, "/my")).includes(`نص-${m}`), "المفضلة وآخر درس");
  await st.call("favorite", { itemId: tx.id, on: false });
  // فواصل وملفات مرفقة
  const [sv] = await db.select().from(timestamps).where(eq(timestamps.itemId, free.id)).limit(1),
    oldStamps = await db
      .select()
      .from(timestamps)
      .where(eq(timestamps.itemId, free.id))
      .orderBy(timestamps.sec);
  assert.deepEqual(await ok("stampsSave", { itemId: free.id, text: "00:01 أول\n00:03 ثاني" }), { count: 2 });
  assert.ok((await see(visitor, `/lesson/${free.id}`)).includes("ثاني"));
  assert.equal((await admin.call("stampsSave", { itemId: free.id, text: "غلط" })).status, 400);
  await ok("undo", {
    id: (
      await db.execute<{ id: string }>(
        sql`select id from undo_ops where undone_at is null order by created_at desc limit 1`,
      )
    )[0].id,
  });
  assert.deepEqual(
    (await db.select().from(timestamps).where(eq(timestamps.itemId, free.id)).orderBy(timestamps.sec)).map(
      (x) => x.label,
    ),
    oldStamps.map((x) => x.label),
  );
  void sv;
  const [pdf] = await db
    .select()
    .from(mediaAssets)
    .where(and(eq(mediaAssets.kind, "pdf"), eq(mediaAssets.status, "ready")))
    .limit(1);
  await ok("filesSave", { itemId: tx.id, files: [{ mediaId: pdf.id, label: `مرفق-${m}` }] });
  assert.ok((await see(st, `/lesson/${tx.id}`)).includes(`مرفق-${m}`));
  assert.equal((await st.call("file", { itemId: tx.id, mediaId: pdf.id })).status, 200);
  assert.equal((await visitor.call("file", { itemId: tx.id, mediaId: pdf.id })).status, 403);
  await ok("mediaRename", { id: pdf.id, name: `${m}.pdf` });
  await ok("mediaRename", { id: pdf.id, name: pdf.name });
  assert.ok(Array.isArray(await ok("assetStatus", { ids: [pdf.id] })));
  // استبيان
  await ok("surveyAdd", { courseId: c2.id, type: "text", prompt: `س-${m}`, options: [] });
  const [sq] = await db
    .select()
    .from(surveyQuestions)
    .where(eq(surveyQuestions.prompt, `س-${m}`));
  await ok("surveyEdit", { id: sq.id, prompt: `ص-${m}` });
  const [sit] = await db
    .select()
    .from(items)
    .where(and(eq(items.courseId, c2.id), eq(items.type, "survey")));
  assert.ok((await see(st, `/lesson/${sit.id}`)).includes(`ص-${m}`));
  const all = await db
      .select()
      .from(surveyQuestions)
      .where(and(eq(surveyQuestions.courseId, c2.id), isNull(surveyQuestions.deletedAt))),
    ans = Object.fromEntries(
      all.map((x) => [x.id, x.type === "rating" ? "5" : x.type === "choice" ? x.options[0] : `رد-${m}`]),
    );
  assert.equal((await st.call("survey", { itemId: sit.id, answers: ans })).status, 200);
  assert.equal((await st.call("survey", { itemId: sit.id, answers: ans })).status, 400, "مرة وحدة");
  assert.ok((await see(admin, "/admin/surveys?course=java-2")).includes(`رد-${m}`));
  assert.ok((await admin.text("/api/export/survey?course=java-2")).includes(`رد-${m}`));
  await ok("surveyDelete", { id: sq.id });
  // موعد وخطة
  await ok("examDateSave", { courseId: c2.id, name: `خ-${m}`, day: addDays(today(), 40) });
  const [e] = await db
    .select()
    .from(examDates)
    .where(eq(examDates.name, `خ-${m}`));
  await ok("examDateSave", {
    id: e.id,
    courseId: c2.id,
    name: `خ-${m}`,
    day: addDays(today(), 41),
    time: "09:00",
  });
  assert.ok((await see(admin, "/admin/plans?course=java-2")).includes(`خ-${m}`));
  await ok("examDateDelete", { id: e.id });
  // الفصول والتمديد
  await ok("termAdd", { name: `ف-${m}`, startsOn: addDays(today(), 300), endsOn: addDays(today(), 400) });
  const [t] = await db
    .select()
    .from(terms)
    .where(eq(terms.name, `ف-${m}`));
  await ok("termSave", { id: t.id, name: `ف2-${m}`, startsOn: t.startsOn, endsOn: addDays(today(), 401) });
  await db.delete(terms).where(eq(terms.id, t.id));
  await ok("extendOne", { contact: ph, courseId: c2.id, until: addDays(today(), 20) });
  assert.equal(
    (await db.select().from(enrollments).where(eq(enrollments.userId, u.id)))[0].expiresOn,
    addDays(today(), 20),
  );
  // كوبون
  await ok("couponAdd", {
    code: `Z${m}`,
    type: "amt",
    value: 10,
    expiresOn: addDays(today(), 3),
    maxUses: 1,
    marketerId: null,
  });
  const [cp] = await db
      .select()
      .from(coupons)
      .where(eq(coupons.code, `Z${m}`.toUpperCase())),
    b = new Client();
  await b.login(rnd());
  assert.equal((await b.call("coupon", { courseId: c2.id, code: `z${m}` })).body.discount, 1000);
  await ok("couponToggle", { id: cp.id, active: false });
  assert.equal((await b.call("coupon", { courseId: c2.id, code: `z${m}` })).status, 400);
  await db.delete(coupons).where(eq(coupons.id, cp.id));
  // مساعد وصلاحياته
  const hp = rnd(),
    h = new Client();
  await ok("assistantAdd", { name: "مساعد", contact: hp, perms: ["announcements"] });
  await h.login(hp);
  const [hu] = await db.select().from(users).where(eq(users.phone, hp));
  assert.ok(!(await see(h, "/admin/announcements")).includes("ما عندك صلاحية"));
  assert.equal((await h.call("surveyEdit", { id: sq.id, prompt: "x" })).status, 403);
  await ok("assistantPerms", { userId: hu.id, perms: ["surveys"] });
  assert.equal((await h.call("surveyEdit", { id: sq.id, prompt: "x" })).status, 200);
  assert.equal((await h.call("annDelete", { id: an.id })).status, 403);
  await ok("assistantRemove", { userId: hu.id });
  assert.equal((await h.call("surveyEdit", { id: sq.id, prompt: "x" })).status, 401);
  // الطالب: تنبيه وخروج وسحب
  await db.update(users).set({ flagReason: "تجربة" }).where(eq(users.id, u.id));
  await ok("clearFlag", { userId: u.id });
  assert.equal((await db.select().from(users).where(eq(users.id, u.id)))[0].flagReason, null);
  await ok("revoke", { userId: u.id, courseId: c2.id });
  assert.equal((await st.call("video", { itemId: paid.id })).status, 403);
  await ok("logoutAll", { userId: u.id });
  assert.equal((await st.call("notifsRead", {})).status, 401);
  await db.delete(items).where(eq(items.sectionId, s.id));
  await ok("sectionDelete", { id: s.id });
});
test("إعدادات الموقع: كل خانة تنحفظ وتظهر للزائر، وترجع مثل ما كانت", async () => {
  const m = crypto.randomUUID().slice(0, 8),
    was = await db.select().from(settings),
    v = (k: string) => was.find((x) => x.key === k)?.value as never;
  const ok = async (n: string, x: unknown) => {
    const r = await admin.call(n, x);
    assert.equal(r.status, 200, `${n}: ${JSON.stringify(r.body)}`);
  };
  const site = {
    heroTitle: `عنوان-${m}`,
    heroText: `نص-${m}`,
    showPath: false,
    teacher: `اسم-${m}`,
    bio: `سيرة-${m}`,
    aboutShort: `نبذة-${m}`,
    introMediaId: null,
    introAt: "own",
    whatsapp: "0512345678",
    askWhatsapp: "0512345679",
    email: `${m}@example.com`,
    telegram: "https://t.me/x",
    x: "",
  };
  try {
    await ok("siteSave", site);
    const home = await see(visitor, "/");
    assert.ok(home.includes(`عنوان-${m}`) && home.includes(`نص-${m}`) && !home.includes("وش تلقى في المواد"));
    assert.ok((await see(visitor, "/about")).includes(`سيرة-${m}`));
    const ct = await visitor.text("/contact");
    assert.ok(ct.includes("966512345678") && ct.includes(`${m}@example.com`));
    assert.equal((await admin.call("siteSave", { ...site, telegram: "javascript:alert(1)" })).status, 400);
    await ok("faqSave", { faq: [{ q: `سؤال-${m}`, a: "جواب" }] });
    assert.ok((await see(visitor, "/")).includes(`سؤال-${m}`));
    await ok("legalSave", { terms: `شرط-${m}`, privacy: "خ", refund: "س", approved: true });
    assert.ok((await see(visitor, "/legal/terms")).includes(`شرط-${m}`));
    await ok("testimonialAdd", { text: `رأي-${m}` });
    assert.ok((await see(visitor, "/")).includes(`رأي-${m}`));
    const [t] = await db
      .select()
      .from(testimonials)
      .where(eq(testimonials.text, `رأي-${m}`));
    await ok("testimonialDelete", { id: t.id });
    assert.ok(!(await see(visitor, "/")).includes(`رأي-${m}`));
  } finally {
    for (const k of ["site", "faq", "legal", "folderTemplate"])
      if (v(k) === undefined) await db.delete(settings).where(eq(settings.key, k));
      else
        await db
          .update(settings)
          .set({ value: v(k) })
          .where(eq(settings.key, k));
  }
});

test("اختبار بدون وقت وسؤال مقالي: يصححه المدرس، والمؤقت خيار لحاله", async () => {
  const mark = crypto.randomUUID().slice(0, 8),
    [sec] = await db
      .select()
      .from(sections)
      .where(and(eq(sections.courseId, c2.id), eq(sections.kind, "chapter")));
  const id = (
    await admin.call("quizAdd", {
      sectionId: sec.id,
      folderId: null,
      title: `مقالي-${mark}`,
      timed: false,
      oneByOne: true,
    })
  ).body.id as string;
  assert.equal(
    (
      await admin.call("questionSave", {
        itemId: id,
        type: "essay",
        prompt: `اشرح-${mark}`,
        points: 5,
        accepted: [`نموذجي-${mark}`],
      })
    ).status,
    200,
  );
  assert.equal((await admin.call("questionSave", { itemId: id, type: "essay", prompt: "" })).status, 400);
  await admin.call("quizPlace", {
    itemId: id,
    sectionId: sec.id,
    folderId: null,
    title: `مقالي-${mark}`,
    status: "published",
    isFree: true,
  });
  const st = new Client(),
    ph = rnd();
  await st.login(ph);
  const [u] = await db.select().from(users).where(eq(users.phone, ph)),
    [q] = await db.select().from(questions).where(eq(questions.itemId, id));
  assert.ok((await st.text(`/lesson/${id}`)).includes("بدون وقت"));
  assert.equal((await st.call("quizStart", { itemId: id })).status, 200);
  let h = await st.text(`/lesson/${id}`);
  assert.ok(h.includes(`اشرح-${mark}`) && !h.includes("الوقت المتبقي") && !h.includes(`نموذجي-${mark}`));
  const [a] = await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.userId, u.id), eq(attempts.itemId, id)));
  assert.ok(a.endsAt.getTime() - Date.now() > 300 * 864e5);
  assert.deepEqual((await st.call("quizSubmit", { attemptId: a.id, answers: {} })).body, { blank: 1 });
  assert.equal(
    (await st.call("quizSubmit", { attemptId: a.id, answers: { [q.id]: `جواب-${mark}` } })).status,
    200,
  );
  h = await admin.text("/admin/answers?k=marks");
  assert.ok(h.includes(`جواب-${mark}`) && h.includes(`نموذجي-${mark}`));
  const [p] = await db.select().from(pendingReviews).where(eq(pendingReviews.questionId, q.id));
  assert.equal((await admin.call("codeGrade", { id: p.id, points: 4, feedback: "حلو" })).status, 200);
  const [b] = await db.select().from(attempts).where(eq(attempts.id, a.id));
  assert.deepEqual([b.score, b.total, b.pending], [4, 5, 0]);
  assert.ok((await st.text(`/lesson/${id}?r=${a.id}`)).includes(`نموذجي-${mark}`));
  // بمؤقت
  assert.equal(
    (
      await admin.call("quizSettings", {
        itemId: id,
        timed: true,
        minutes: 7,
        oneByOne: false,
        interactive: false,
      })
    ).status,
    200,
  );
  await st.call("quizStart", { itemId: id });
  h = await st.text(`/lesson/${id}`);
  assert.ok(h.includes("الوقت المتبقي"));
  await db.delete(items).where(eq(items.id, id));
});
test("رفع أسئلة من Excel: النموذج نفسه ينقرأ، والصفوف الغلط تنشرح وما تنضاف", async () => {
  const mark = crypto.randomUUID().slice(0, 8),
    [sec] = await db
      .select()
      .from(sections)
      .where(and(eq(sections.courseId, c2.id), eq(sections.kind, "chapter")));
  const id = (await admin.call("quizAdd", { sectionId: sec.id, folderId: null, title: `رفع-${mark}` })).body
      .id as string,
    st = new Client();
  await st.login(rnd());
  assert.equal((await st.fetch("/api/export/quiz-template")).status, 403);
  const tpl = Buffer.from(await (await admin.fetch("/api/export/quiz-template")).arrayBuffer()).toString(
    "base64",
  );
  assert.equal((await st.call("questionsImport", { itemId: id, b64: tpl, save: true })).status, 403);
  let r = await admin.call("questionsImport", { itemId: id, b64: tpl, save: false });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([r.body.good, r.body.added, r.body.rows.length], [8, 0, 8], JSON.stringify(r.body.rows));
  assert.equal(
    (await db.select().from(questions).where(eq(questions.itemId, id))).length,
    0,
    "المعاينة ما تضيف",
  );
  r = await admin.call("questionsImport", { itemId: id, b64: tpl, save: true });
  assert.equal(r.body.added, 8);
  const qs = await db.select().from(questions).where(eq(questions.itemId, id)).orderBy(questions.position);
  assert.deepEqual(
    qs.map((q) => q.type),
    ["mcq", "multi", "mcq", "output", "error", "complete", "code", "essay"],
  );
  assert.deepEqual(
    [qs[0].correctIndex, qs[2].options, qs[2].correctIndex, qs[4].errorLine, qs[5].accepted, qs[3].points],
    [0, ["صح", "خطأ"], 1, 1, ["extends", "super"], 2],
  );
  assert.deepEqual(qs[1].x.right, [0, 2]);
  assert.ok(qs[3].code.includes("\n"));
  const bad = Buffer.from(
    writeXlsx(
      "x",
      ["النوع", "السؤال", "الخيار 1", "الخيار 2", "الإجابة", "الدروس"],
      [
        ["اختيار", "سؤال", "أ", "ب", "ج", ""],
        ["شي", "سؤال", "", "", "", ""],
        ["اختيار من متعدد", "سليم", "أ", "ب", "ب", "درس مو موجود"],
        ["اختيار", "", "أ", "ب", 1, ""],
      ],
    ),
  ).toString("base64");
  r = await admin.call("questionsImport", { itemId: id, b64: bad, save: true });
  assert.deepEqual(
    [r.body.added, r.body.rows.map((x: { problem: string }) => !!x.problem), !!r.body.rows[2].note],
    [1, [true, true, false, true], true],
  );
  assert.equal(
    (
      await admin.call("questionsImport", {
        itemId: id,
        b64: Buffer.from("x").toString("base64"),
        save: false,
      })
    ).status,
    400,
  );
  await db.delete(items).where(eq(items.id, id));
});
test("معاينة كطالب: للإدارة بس، وما تشتري ولا تدخل في التقارير، والخروج يرجعه", async () => {
  const st = new Client();
  await st.login(rnd());
  assert.equal((await st.call("preview", { mode: "member" })).status, 403);
  assert.equal((await admin.call("preview", { mode: "member" })).status, 200);
  try {
    const h = await admin.text("/courses/java-2");
    assert.ok(h.includes("نسبة الإنجاز") && h.includes("معاينة كطالب"));
    assert.ok((await admin.text(`/lesson/${paid.id}`)).includes("ملاحظاتي على الدرس"));
    assert.ok((await admin.text("/my")).includes("Java 2"));
    assert.ok(
      (await admin.text(`/lesson/${quiz.id}`)).includes("ابدأ الاختبار") ||
        (await admin.text(`/lesson/${quiz.id}`)).includes("إعادة الاختبار"),
    );
    assert.equal((await admin.call("coupon", { courseId: c2.id, code: "TEST20" })).status, 400);
    assert.equal((await admin.call("ask", { itemId: free.id, sec: null, body: "سؤال تجربة" })).status, 400);
    assert.ok(
      (await admin.text("/admin/sales?t=sum")).includes("إجمالي المبيعات"),
      "لوحة التحكم تبقى مفتوحة له",
    );
    assert.equal((await admin.call("preview", { mode: "visitor" })).status, 200);
    assert.ok((await admin.text(`/lesson/${paid.id}`)).includes("للمشتركين"));
  } finally {
    await admin.call("preview", { mode: "off" });
  }
  assert.ok((await admin.text("/courses/java-2")).includes("عرض الإدارة"));
  // كوكي يحطه طالب بنفسه ما يفتح له شيء
  st.jar?.set?.("details_preview", "member");
  assert.equal((await st.call("video", { itemId: paid.id })).status, 403);
});
test("التراجع والإعادة: تعديل وإضافة وحذف، والعملية الجديدة تلغي الإعادة", async () => {
  const m = crypto.randomUUID().slice(0, 8),
    ops = async () =>
      (
        await db.execute<{ id: string; u: string | null }>(
          sql`select o.id, o.undone_at as u from undo_ops o join users u on u.id = o.user_id and u.role = 'admin' order by o.created_at desc limit 1`,
        )
      )[0];
  const s = await admin.call("sectionAdd", {
      courseId: c2.id,
      kind: "tutorials",
      title: `عيد-${m}`,
      folders: ["أول", "ثاني"],
    }),
    id = s.body.id as string,
    have = async () => [
      (await db.select().from(sections).where(eq(sections.id, id)))[0]?.title,
      (await db.select().from(folders).where(eq(folders.sectionId, id))).length,
    ];
  assert.deepEqual(await have(), [`عيد-${m}`, 2]);
  const add = await ops();
  assert.equal((await admin.call("undo", { id: add.id })).status, 200);
  assert.deepEqual(await have(), [undefined, 0]);
  assert.equal((await admin.call("redo", { id: add.id })).status, 200);
  assert.deepEqual(await have(), [`عيد-${m}`, 2]);
  assert.equal((await admin.call("redo", { id: add.id })).status, 400, "مرة وحدة");
  await admin.call("sectionRename", { id, title: "جديد" });
  const ren = await ops();
  await admin.call("undo", { id: ren.id });
  assert.equal((await have())[0], `عيد-${m}`);
  await admin.call("redo", { id: ren.id });
  assert.equal((await have())[0], "جديد");
  await admin.call("sectionDelete", { id });
  const del = await ops();
  assert.deepEqual(await have(), [undefined, 0]);
  await admin.call("undo", { id: del.id });
  assert.deepEqual(await have(), ["جديد", 2]);
  await admin.call("redo", { id: del.id });
  assert.deepEqual(await have(), [undefined, 0]);
  await admin.call("undo", { id: del.id });
  await admin.call("sectionRename", { id, title: "أحدث" });
  assert.equal((await admin.call("redo", { id: del.id })).status, 400, "راحت بعد عملية جديدة");
  assert.equal((await have())[0], "أحدث");
  await admin.call("sectionDelete", { id });
});
test("المسوّقون والتقارير: بيعة بالكوبون تنحسب، والملفات فيها كل الأوراق", async () => {
  const m = crypto.randomUUID().slice(0, 6).toUpperCase(),
    mk = await admin.call("marketerSave", { name: `مسوق-${m}`, contact: "0555", rate: 10 }),
    id = mk.body.id as string;
  assert.equal(mk.status, 200);
  assert.equal(
    (
      await admin.call("couponAdd", {
        code: `MK${m}`,
        type: "pct",
        value: 50,
        expiresOn: addDays(today(), 5),
        maxUses: 5,
        marketerId: id,
      })
    ).status,
    200,
  );
  const st = new Client(),
    ph = rnd();
  await st.login(ph);
  const total = c2.price / 2,
    r = await st.call("checkout", { courseId: c2.id, code: `MK${m}`, expected: total });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const oid = r.body.url.split("order=")[1];
  await db
    .update(orders)
    .set({ status: "paid", paidAt: new Date(), method: "مدى" })
    .where(eq(orders.id, oid));
  const page = (await admin.text("/admin/marketers")).replace(/<!--.*?-->/g, "");
  assert.ok(page.includes(`مسوق-${m}`) && page.includes(`\u20C1\u00a0${total / 1000}`), "العمولة 10%");
  assert.equal((await admin.call("marketerDelete", { id })).status, 400);
  assert.ok((await admin.text(`/admin/sales?marketer=${id}`)).includes(`/admin/invoices/${oid}`));
  assert.ok(!(await admin.text(`/admin/sales?marketer=${id}&kind=group`)).includes(`/admin/invoices/${oid}`));
  for (const t of ["students", "content", "quizzes", "sales"])
    assert.equal((await admin.fetch(`/admin/reports?t=${t}`)).status, 200, t);
  assert.equal((await st.fetch("/api/export/students")).status, 403);
  const names = async (u: string) => {
    const z = unzipSync(new Uint8Array(await (await admin.fetch(u)).arrayBuffer()));
    return {
      sheets: [...strFromU8(z["xl/workbook.xml"]).matchAll(/<sheet name="([^"]+)"/g)].map((x) => x[1]),
      all: Object.keys(z)
        .filter((k) => k.includes("sheets/"))
        .map((k) => strFromU8(z[k]))
        .join(""),
    };
  };
  const a = await names("/api/export/sales");
  assert.deepEqual(a.sheets, ["الملخص", "كل المبيعات", "حسب المادة", "حسب الفصل", "المجموعات", "المسوّقون"]);
  assert.ok(a.all.includes("فردي") && a.all.includes(`مسوق-${m}`) && a.all.includes("إجمالي المبيعات"));
  const b = await names("/api/export/students");
  assert.deepEqual(b.sheets, ["الملخص", "الطلاب"]);
  await db.delete(orders).where(eq(orders.id, oid));
  await db.delete(coupons).where(eq(coupons.marketerId, id));
  assert.equal((await admin.call("marketerDelete", { id })).status, 200);
});
test("مادة جديدة: مخفية، ثم تظهر، وتنحذف إذا ما عليها أحد", async () => {
  const m = crypto.randomUUID().slice(0, 6),
    r = await admin.call("courseAdd", {
      name: `Kotlin ${m}`,
      nameAr: "كوتلن",
      code: "K1",
      price: 50,
      chapters: ["Intro", "Loops"],
    });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const slug = r.body.slug as string;
  const [c] = await db.select().from(courses).where(eq(courses.slug, slug));
  assert.ok(c.hidden);
  assert.ok(await visitor.gone(`/courses/${slug}`));
  assert.ok(!(await visitor.text("/")).includes(`Kotlin ${m}`));
  assert.deepEqual(
    (await db.select().from(sections).where(eq(sections.courseId, c.id)).orderBy(sections.position)).map(
      (s) => s.title,
    ),
    ["ابدأ هنا", "التشابترز", "Chapter 1 | Intro", "Chapter 2 | Loops", "الاختبارات", "Midterm", "Final"],
  );
  assert.equal((await admin.call("courseShow", { id: c.id, hidden: false })).status, 200);
  assert.ok((await visitor.text(`/courses/${slug}`)).includes("Loops"));
  assert.equal((await admin.call("courseDelete", { id: c.id })).status, 400, "ظاهرة");
  await admin.call("courseShow", { id: c.id, hidden: true });
  assert.equal((await admin.call("courseDelete", { id: c.id })).status, 200);
  assert.equal((await db.select().from(courses).where(eq(courses.id, c.id))).length, 0);
});
test("كوبون لمواد محددة: ينقبل في مادته بس، ويتعدل", async () => {
  const [c1] = await db.select().from(courses).where(eq(courses.slug, "java-1")),
    m = crypto.randomUUID().slice(0, 6).toUpperCase(),
    base = { type: "pct" as const, value: 10, expiresOn: addDays(today(), 5), maxUses: 5, marketerId: null },
    st = new Client();
  await st.login(rnd());
  assert.equal((await admin.call("couponAdd", { ...base, code: `C${m}`, courseIds: [c1.id] })).status, 200);
  const [cp] = await db
    .select()
    .from(coupons)
    .where(eq(coupons.code, `C${m}`));
  assert.deepEqual(cp.courseIds, [c1.id]);
  const no = await st.call("coupon", { courseId: c2.id, code: `C${m}` });
  assert.equal(no.status, 400);
  assert.ok(JSON.stringify(no.body).includes(c1.name));
  assert.equal(
    (await st.call("checkout", { courseId: c2.id, coupon: `C${m}` })).status,
    400,
    "ولا وقت الدفع",
  );
  assert.equal((await st.call("coupon", { courseId: c1.id, code: `C${m}` })).status, 200);
  const edit = await admin.call("couponSave", {
    id: cp.id,
    expiresOn: base.expiresOn,
    maxUses: 5,
    marketerId: null,
    courseIds: [c1.id, c2.id],
  });
  assert.equal(edit.status, 200, JSON.stringify(edit.body));
  assert.equal((await st.call("coupon", { courseId: c2.id, code: `C${m}` })).status, 200);
  assert.notEqual(
    (
      await admin.call("couponSave", {
        id: cp.id,
        expiresOn: base.expiresOn,
        maxUses: 5,
        marketerId: null,
        courseIds: [crypto.randomUUID()],
      })
    ).status,
    200,
    "مادة مو موجودة",
  );
  await db.delete(coupons).where(eq(coupons.id, cp.id));
});
test("ملف واحد لأكثر من مادة، وقسم جديد في تبويب جديد", async () => {
  const [c1] = await db.select().from(courses).where(eq(courses.slug, "java-1")),
    m = crypto.randomUUID().slice(0, 6),
    [f] = await db.select().from(mediaAssets).limit(1),
    was = f.courseIds;
  const s = await admin.call("sectionAdd", {
    courseId: c2.id,
    kind: "tutorials",
    title: `ق-${m}`,
    tab: `ت-${m}`,
  });
  assert.equal(s.status, 200);
  const l = await db.select().from(sections).where(eq(sections.courseId, c2.id)).orderBy(sections.position);
  assert.deepEqual(
    l.slice(-2).map((x) => x.title),
    [`ت-${m}`, `ق-${m}`],
  );
  assert.equal(l.at(-2)!.kind, "head");
  const r = await admin.call("mediaPlace", {
    files: [{ id: f.id, title: `درس-${m}` }],
    courseIds: [c1.id, c2.id],
    spots: [{ sectionId: s.body.id }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.added, 1);
  const [it] = await db
    .select()
    .from(items)
    .where(eq(items.title, `درس-${m}`));
  assert.equal(it.status, "draft");
  assert.equal(it.mediaId, f.id);
  assert.deepEqual(
    [...(await db.select().from(mediaAssets).where(eq(mediaAssets.id, f.id)))[0].courseIds].sort(),
    [c1.id, c2.id].sort(),
  );
  await db.delete(items).where(eq(items.id, it.id));
  await db.delete(sections).where(
    inArray(
      sections.id,
      l.slice(-2).map((x) => x.id),
    ),
  );
  await db.update(mediaAssets).set({ courseIds: was }).where(eq(mediaAssets.id, f.id));
});
test("قروب المناقشة وقروب التنبيهات يطلعون للمشترك بس", async () => {
  const [c1] = await db.select().from(courses).where(eq(courses.slug, "java-1")),
    m = crypto.randomUUID().slice(0, 6),
    st = new Client(),
    no = new Client(),
    ph = rnd();
  await st.login(ph);
  await no.login(rnd());
  const save = (o: object) =>
    admin.call("courseSave", {
      id: c1.id,
      description: c1.description,
      price: c1.price / 100,
      groupUrl: c1.groupUrl,
      introMediaId: c1.introMediaId,
      groupPrice: c1.groupPrice && c1.groupPrice / 100,
      groupMin: c1.groupMin,
      ...o,
    });
  try {
    assert.equal((await save({ alertsUrl: "javascript:alert(1)" })).status, 400);
    assert.equal(
      (await save({ groupUrl: `https://t.me/d${m}`, alertsUrl: `https://t.me/a${m}` })).status,
      200,
    );
    const [u] = await db.select().from(users).where(eq(users.phone, ph));
    await db
      .insert(enrollments)
      .values({ userId: u.id, courseId: c1.id, source: "grant", expiresOn: addDays(today(), 3) });
    const mine = await st.text("/courses/java-1");
    assert.ok(mine.includes(`/d${m}`) && mine.includes(`/a${m}`) && mine.includes("قروب التنبيهات"));
    for (const x of [visitor, no])
      for (const p of ["/courses/java-1", "/checkout/java-1", "/"]) {
        const t = await x.text(p);
        assert.ok(!t.includes(`/d${m}`) && !t.includes(`/a${m}`), p);
      }
    await db
      .update(enrollments)
      .set({ expiresOn: addDays(today(), -1) })
      .where(eq(enrollments.userId, u.id));
    assert.ok(!(await st.text("/courses/java-1")).includes(`/a${m}`), "انتهى اشتراكه");
  } finally {
    await db
      .update(courses)
      .set({ groupUrl: c1.groupUrl, alertsUrl: c1.alertsUrl })
      .where(eq(courses.id, c1.id));
  }
});
test("الإشعارات: إشعار درس انحذف أو رجع مسودة ما يطلع، والباقي يطلع", async () => {
  const st = new Client(),
    ph = rnd(),
    m = crypto.randomUUID().slice(0, 8);
  await st.login(ph);
  const [u] = await db.select().from(users).where(eq(users.phone, ph));
  await db.insert(notifications).values([
    { userId: u.id, type: "content", text: `راح-${m}`, link: `/lesson/${crypto.randomUUID()}` },
    { userId: u.id, type: "content", text: `باقي-${m}`, link: "/courses/java-2" },
  ]);
  const h = await st.text("/notifications");
  assert.ok(h.includes(`باقي-${m}`));
  assert.ok(!h.includes(`راح-${m}`));
});
test("ملفات الحل: كل اكسرسايز لحاله بمجموعته، أو كلها مع بعض", async () => {
  const [sec] = await db
      .select()
      .from(sections)
      .where(and(eq(sections.courseId, c2.id), eq(sections.kind, "chapter")))
      .limit(1),
    it = (await admin.call("itemAdd", { sectionId: sec.id, type: "code", title: "حل-فحص" })).body
      .id as string;
  const f = (name: string, code: string) => ({ name, b64: Buffer.from(code).toString("base64") }),
    up = (exercise: string | undefined, ...files: object[]) =>
      admin.call("javaUpload", { itemId: it, exercise, files }),
    all = () => db.select().from(javaFiles).where(eq(javaFiles.itemId, it)).orderBy(javaFiles.position);
  const grp = (groups: string[] | null, rename?: object) =>
    admin.call("codeGroupsSave", { itemId: it, groups, rename });
  assert.equal((await up("Ex1", f("Main.java", "1"))).status, 400, "ما فيه تقسيم للحين");
  assert.equal((await grp(["Ex1", "Ex1"])).status, 400);
  assert.equal((await grp(["Ex1", "Ex2"])).status, 200);
  assert.equal((await up("Ex1", f("Main.java", "1"), f("Pair.java", "p"))).body.added, 2);
  assert.equal((await up("Ex2", f("Main.java", "2"))).body.added, 1, "نفس الاسم في اكسرسايز ثاني ملف مستقل");
  assert.equal((await up("Ex1", f("Main.java", "1b"))).body.replaced, 1);
  let l = await all();
  assert.deepEqual(
    l.map((x) => [x.name, x.code, x.exercises.join()]),
    [
      ["Main.java", "1b", "Ex1"],
      ["Pair.java", "p", "Ex1"],
      ["Main.java", "2", "Ex2"],
    ],
  );
  assert.equal(
    (await admin.call("javaSave", { id: l[0].id, exercises: ["Ex1", "Ex2"] })).status,
    400,
    "اسم مكرر",
  );
  assert.equal((await admin.call("javaSave", { id: l[1].id, exercises: ["Ex1", "Ex2"] })).status, 200);
  assert.equal(
    (await up("Ex2", f("Pair.java", "p2"))).body.added,
    1,
    "المشترك ما يتغير في الاكسرسايز الثاني",
  );
  l = await all();
  assert.deepEqual(
    l.filter((x) => x.name === "Pair.java").map((x) => [x.code, x.exercises.join()]),
    [
      ["p", "Ex1"],
      ["p2", "Ex2"],
    ],
  );
  assert.equal((await grp(["Ex1", "Lab"], { from: "Ex2", to: "Lab" })).status, 200);
  assert.equal((await all()).filter((x) => x.exercises.includes("Lab")).length, 2);
  await admin.call("itemSave", { id: it, status: "published" });
  const page = await admin.text(`/lesson/${it}`);
  assert.ok(page.includes('aria-label="الاكسرسايزات"') && page.includes("<bdi>Lab</bdi>"));
  assert.equal((await grp(["Ex1"])).status, 200);
  assert.deepEqual(
    (await all()).map((x) => x.name),
    ["Main.java", "Pair.java"],
  );
  assert.equal((await grp(null)).status, 200);
  assert.ok(!(await admin.text(`/lesson/${it}`)).includes('aria-label="الاكسرسايزات"'));
  await db.delete(items).where(eq(items.id, it));
});
test("مجلد داخل مجلد: إضافة ونقل وترتيب وحذف وتراجع، ويطلع للطالب مرتب", async () => {
  const m = crypto.randomUUID().slice(0, 6),
    sec = (await admin.call("sectionAdd", { courseId: c2.id, kind: "tutorials", title: `ق-${m}` })).body
      .id as string,
    other = (
      await db
        .select()
        .from(sections)
        .where(and(eq(sections.courseId, c2.id), eq(sections.kind, "chapter")))
        .limit(1)
    )[0];
  const all = () => db.select().from(folders).where(eq(folders.sectionId, sec)).orderBy(folders.position),
    by = async (n: string, p?: string) =>
      (await all()).find((f) => f.name === n && (p === undefined || f.parentId === p))!;
  const add = await admin.call("folderAdd", {
    sectionId: sec,
    names: [`P1-${m}`, `P2-${m}`],
    subs: ["شرح", "لابات"],
  });
  assert.equal(add.status, 200, JSON.stringify(add.body));
  assert.equal(add.body.added, 6);
  const p1 = await by(`P1-${m}`),
    p2 = await by(`P2-${m}`),
    s1 = await by("شرح", p1.id),
    s2 = await by("شرح", p2.id);
  assert.equal(
    (await admin.call("folderAdd", { sectionId: sec, names: ["عمق"], parentId: s1.id })).status,
    400,
    "مستويين بس",
  );
  assert.equal(
    (await admin.call("folderAdd", { sectionId: other.id, names: ["غلط"], parentId: p1.id })).status,
    404,
    "قسم ثاني",
  );
  assert.equal(
    (await admin.call("folderSave", { id: p1.id, name: "x", parentId: p2.id })).status,
    400,
    "داخله مجلدات",
  );
  assert.equal((await admin.call("folderSave", { id: s1.id, name: "x", parentId: s1.id })).status, 400);
  assert.equal(
    (await admin.call("folderAdd", { sectionId: sec, names: [`حر-${m}`], parentId: null })).status,
    200,
  );
  const free = await by(`حر-${m}`);
  assert.equal(
    (await admin.call("folderSave", { id: free.id, name: `حر-${m}`, parentId: p1.id })).status,
    200,
  );
  assert.equal((await by(`حر-${m}`)).parentId, p1.id);
  for (const [t, f] of [
    ["La", s2.id],
    ["Lb", s1.id],
    ["Lc", p1.id],
  ]) {
    const r = await admin.call("itemAdd", { sectionId: sec, folderId: f, type: "text", title: `${t}${m}` });
    await admin.call("itemSave", { id: r.body.id, status: "published" });
  }
  const page = await visitor.text("/courses/java-2"),
    at = [`P1-${m}`, `Lc${m}`, `Lb${m}`, `P2-${m}`, `La${m}`].map((x) => page.indexOf(x));
  assert.ok(
    at.every((x, i) => x > 0 && (!i || x > at[i - 1])),
    at.join(),
  );
  const l = await all(),
    ids = [p2, ...l.filter((f) => f.parentId === p2.id), p1, ...l.filter((f) => f.parentId === p1.id)].map(
      (f) => f.id,
    );
  assert.equal((await admin.call("folderOrder", { sectionId: sec, ids })).status, 200);
  const flip = await visitor.text("/courses/java-2");
  assert.ok(flip.indexOf(`P2-${m}`) < flip.indexOf(`P1-${m}`));
  const back = async () => {
    const [o] = await db.execute<{ id: string }>(
      sql`select o.id from undo_ops o join users u on u.id = o.user_id where o.undone_at is null and u.role = 'admin' order by o.created_at desc limit 1`,
    );
    return admin.call("undo", { id: o.id });
  };
  assert.equal((await admin.call("folderDelete", { id: p1.id })).status, 200);
  assert.equal((await by("شرح", undefined)) !== undefined, true);
  assert.equal((await all()).filter((f) => f.parentId === p1.id).length, 0);
  assert.equal((await all()).length, 6, "اللي داخله باقي");
  const u = await back();
  assert.equal(u.status, 200, JSON.stringify(u.body));
  assert.equal((await all()).filter((f) => f.parentId === p1.id).length, 3);
  const its = await db.select().from(items).where(eq(items.sectionId, sec)).orderBy(items.title),
    mv = await admin.call("itemsMove", { ids: its.map((i) => i.id), sectionId: sec, folderId: s2.id });
  assert.equal(mv.body.moved, 3, JSON.stringify(mv.body));
  assert.deepEqual(
    (await db.select().from(items).where(eq(items.folderId, s2.id)).orderBy(items.position)).map((i) => i.id),
    its.map((i) => i.id),
  );
  assert.equal(
    (await admin.call("itemsMove", { ids: [its[0].id], sectionId: other.id, folderId: s2.id })).status,
    404,
  );
  assert.equal((await back()).status, 200);
  assert.equal((await db.select().from(items).where(eq(items.folderId, s2.id))).length, 1);
  assert.equal((await admin.call("cloneCourse", { courseId: c2.id, label: `ن-${m}` })).status, 200);
  const [nc] = await db
    .select()
    .from(courses)
    .where(eq(courses.clonedFrom, c2.id))
    .orderBy(sql`created_at desc nulls last`)
    .limit(1)
    .catch(() => db.select().from(courses).where(eq(courses.clonedFrom, c2.id)));
  const nf = await db
    .select({ f: folders })
    .from(folders)
    .innerJoin(sections, eq(sections.id, folders.sectionId))
    .where(and(eq(sections.courseId, nc.id), eq(sections.title, `ق-${m}`)));
  assert.equal(nf.length, 7);
  assert.equal(
    nf.filter((x) => x.f.parentId && nf.some((y) => y.f.id === x.f.parentId)).length,
    5,
    "النسخة بنفس الترتيب",
  );
  await admin.call("cloneDelete", { courseId: nc.id });
  await db.delete(items).where(eq(items.sectionId, sec));
  assert.equal((await admin.call("sectionDelete", { id: sec })).status, 200);
  const v = await back();
  assert.equal(v.status, 200, JSON.stringify(v.body));
  assert.equal((await all()).filter((f) => f.parentId).length, 5);
  await db.delete(sections).where(eq(sections.id, sec));
});
test("أول Chapter في مادة بدون تشابترز: يطلع في تبويب التشابترز قبل باقي التبويبات", async () => {
  const [c3] = await db.select().from(courses).where(eq(courses.slug, "java-3")),
    list = () => db.select().from(sections).where(eq(sections.courseId, c3.id)).orderBy(sections.position),
    was = await list();
  if (was.some((s) => s.kind === "chapter")) return;
  for (const t of ["A1", "B2"])
    assert.equal((await admin.call("chapterAdd", { courseId: c3.id, title: t })).status, 200);
  const now = await list(),
    i = now.findIndex((s) => s.title === "التشابترز");
  assert.deepEqual(
    now.slice(i, i + 3).map((s) => s.title),
    ["التشابترز", "Chapter 1 | A1", "Chapter 2 | B2"],
  );
  assert.equal(
    now.findIndex((s) => s.kind === "head"),
    i,
  );
  assert.deepEqual(
    now.filter((s) => was.some((w) => w.id === s.id)).map((s) => s.id),
    was.map((s) => s.id),
  );
  assert.equal(new Set(now.map((s) => s.position)).size, now.length);
  await db.delete(sections).where(
    inArray(
      sections.id,
      now.filter((s) => !was.some((w) => w.id === s.id)).map((s) => s.id),
    ),
  );
  for (const [position, s] of was.entries())
    await db.update(sections).set({ position }).where(eq(sections.id, s.id));
});

/* ---------- بنك الأسئلة ---------- */
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
test("البنك: كل نوع سؤال ينضاف وينحل ويتصحح في الخادم، والجواب ما يطلع قبل الحل", async () => {
  const mark = crypto.randomUUID().slice(0, 8),
    st = new Client(),
    ph = rnd(),
    CH = 90;
  await st.login(ph);
  const [u] = await db.select().from(users).where(eq(users.phone, ph));
  const pic = (await admin.call("picUp", { b64: PNG })).body.id as string;
  assert.equal((await st.call("picUp", { b64: PNG })).status, 403);
  assert.equal(
    (await admin.call("picUp", { b64: Buffer.from("<svg onload=alert(1)>").toString("base64") })).status,
    400,
  );
  const img = await visitor.fetch(`/api/pic/${pic}`);
  assert.deepEqual([img.status, img.headers.get("content-type")], [200, "image/png"]);
  const add = (o: object) =>
    admin.call("bankQSave", {
      courseId: c2.id,
      chapter: CH,
      prompt: `س ${mark}`,
      explanation: `شرح-${mark}`,
      ...o,
    });
  assert.equal(
    (await st.call("bankQSave", { courseId: c2.id, chapter: CH, type: "mcq", prompt: "x" })).status,
    403,
  );
  assert.match((await add({ type: "mcq", prompt: "", options: ["1", "2"] })).body.error, /صورته/);
  const made = [
    [
      {
        type: "mcq",
        prompt: "",
        options: ["", "ب"],
        correctIndex: 1,
        x: { img: { q: [pic], o: [pic, null] } },
      },
      1,
      0,
    ],
    [{ type: "mcq", look: "tf", options: ["صح", "خطأ"], correctIndex: 0 }, 0, 1],
    [{ type: "multi", options: ["a", "b", "c"], x: { right: [0, 2] } }, { picks: [2, 0] }, { picks: [0] }],
    [{ type: "output", code: "System.out.println(3 * 2);", accepted: ["6"] }, "6", "7"],
    [
      {
        type: "error",
        code: "class A {\n  int x = 5\n  String s = 3;\n}",
        x: {
          errs: [
            { l: [2], f: "int x = 5;" },
            { l: [3], f: 'String s = "3";' },
          ],
        },
      },
      { lines: [2, 3], fixes: { 2: "  int x = 5 ;", 3: 'String s="3";' } },
      { lines: [2], fixes: {} },
    ],
    [
      { type: "complete", code: "class D ____ B { }\nclass B { }", accepted: ["extends"] },
      { blanks: ["extends"] },
      { blanks: ["implements"] },
    ],
  ] as const;
  const ids: string[] = [];
  for (const [o] of made) {
    const r = await add(o);
    assert.equal(r.status, 200, JSON.stringify([o, r.body]));
    ids.push(r.body.id);
  }
  // مقفل على غير المشترك، والمجاني يفتح
  const start = (c: Client, o: object = {}) =>
    c.call("bankStart", {
      courseId: c2.id,
      mode: "ch",
      chs: [CH],
      kinds: ["mcq", "tf", "multi", "output", "error", "complete"],
      n: 50,
      ...o,
    });
  assert.equal((await start(visitor)).status, 401);
  assert.equal((await start(st)).status, 403);
  await admin.call("grant", { userId: u.id, courseId: c2.id, until: addDays(today(), 3) });
  for (const good of [true, false]) {
    const r = await start(st);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const [run] = await db.select().from(bankRuns).where(eq(bankRuns.id, r.body.id));
    assert.equal(run.qs.length, 6);
    const page = await st.text(`/exams/java-2/run/${run.id}`);
    assert.ok(page.includes(mark) && !page.includes(`شرح-${mark}`), "الشرح ما يطلع قبل الحل");
    for (const [i, [q]] of run.qs.entries()) {
      const m = made[ids.indexOf(q)],
        x = await st.call("bankCheck", { id: run.id, i, value: good ? m[1] : m[2] });
      assert.equal(x.status, 200, JSON.stringify(x.body));
      assert.equal(x.body.r.g.s > 0.99, good, `${m[0].type}: ${JSON.stringify(x.body.r.g)}`);
      assert.equal(x.body.r.ex, `شرح-${mark}`);
    }
    assert.equal((await visitor.call("bankCheck", { id: run.id, i: 0, value: 1 })).status, 401);
    const thief = new Client();
    await thief.login(rnd());
    assert.equal((await thief.call("bankCheck", { id: run.id, i: 0, value: 1 })).status, 404);
    assert.equal((await st.call("bankFinish", { id: run.id })).status, 200);
    const [end] = await db.select().from(bankRuns).where(eq(bankRuns.id, run.id));
    assert.ok(end.doneAt && (good ? end.score === 6 : end.score < 2), String(end.score));
    assert.ok((await st.text(`/exams/java-2/run/${run.id}`)).includes("مراجعة الأسئلة"));
  }
  const bad = await db
    .select()
    .from(bankStats)
    .where(and(eq(bankStats.userId, u.id), eq(bankStats.ok, false)));
  assert.equal(bad.length, 6, "كلها صارت في أخطائي");
  assert.equal((await start(st, { mode: "bad" })).status, 200);

  // يحفظ سؤال ويتدرب عليه، ويشيله
  assert.equal((await start(st, { mode: "saved" })).status, 400, "ما حفظ شي");
  assert.equal((await st.call("bankKeep", { id: ids[0], on: true })).status, 200);
  assert.equal((await st.call("bankKeep", { id: ids[0], on: true })).status, 200, "ضغطتين ما تضر");
  const kept = await start(st, { mode: "saved" });
  assert.deepEqual(
    (await db.select().from(bankRuns).where(eq(bankRuns.id, kept.body.id)))[0].qs.map((q) => q[0]),
    [ids[0]],
  );
  await st.call("bankKeep", { id: ids[0], on: false });
  assert.equal((await start(st, { mode: "saved" })).status, 400);
  // الصعوبة: تتعدل جماعيًا، ويتفلتر عليها
  assert.equal(
    (await admin.call("bankQBulk", { courseId: c2.id, ids: ids.slice(0, 2), diff: "hard" })).body.n,
    2,
  );
  const hard = await start(st, { diffs: ["hard"] });
  assert.equal((await db.select().from(bankRuns).where(eq(bankRuns.id, hard.body.id)))[0].qs.length, 2);
  assert.equal((await start(st, { diffs: ["easy"] })).status, 400);

  // تعديل جماعي، ثم الفلتر والمخفي
  assert.equal(
    (await admin.call("bankQBulk", { courseId: c2.id, ids: ids.slice(0, 2), level: "top" })).body.n,
    2,
  );
  const top = await start(st, { from: "top" });
  assert.equal((await db.select().from(bankRuns).where(eq(bankRuns.id, top.body.id)))[0].qs.length, 2);
  await admin.call("bankQBulk", { courseId: c2.id, ids, live: false });
  assert.equal((await start(st)).status, 400, "المخفي ما يطلع");
  await admin.call("bankQBulk", { courseId: c2.id, ids, live: true });

  // للكويز: نسخة مربوطة، وتعديل الأصل يعدلها
  const [sec] = await db
    .select()
    .from(sections)
    .where(and(eq(sections.courseId, c2.id), eq(sections.kind, "chapter")));
  const qz = (
    await admin.call("quizAdd", { sectionId: sec.id, folderId: null, title: `بنك-${mark}`, timed: false })
  ).body.id as string;
  assert.deepEqual((await admin.call("bankToQuiz", { courseId: c2.id, itemId: qz, ids })).body, {
    added: 6,
    had: 0,
  });
  assert.equal((await admin.call("bankToQuiz", { courseId: c2.id, itemId: qz, ids })).status, 400);
  assert.ok(
    (
      await admin.call("bankQSave", {
        ...made[1][0],
        id: ids[1],
        courseId: c2.id,
        chapter: CH,
        prompt: `معدّل ${mark}`,
      })
    ).body.copies === 1,
  );
  const copy = await db.select().from(questions).where(eq(questions.itemId, qz));
  assert.ok(copy.some((q) => q.bankId === ids[1] && q.prompt === `معدّل ${mark}`));
  await admin.call("quizPlace", {
    itemId: qz,
    sectionId: sec.id,
    folderId: null,
    title: `بنك-${mark}`,
    status: "published",
  });
  await st.call("quizStart", { itemId: qz });
  const [at] = await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.itemId, qz), eq(attempts.userId, u.id)));
  assert.ok((await st.text(`/lesson/${qz}`)).includes(`/api/pic/${pic}`), "الصورة تطلع في الكويز");
  const sub = await st.call("quizSubmit", {
    attemptId: at.id,
    force: true,
    answers: Object.fromEntries(copy.map((q) => [q.id, made[ids.indexOf(q.bankId!)][1]])),
  });
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  const [done] = await db.select().from(attempts).where(eq(attempts.id, at.id));
  assert.deepEqual([done.score, done.total, done.pending], [6, 6, 0]);
  assert.ok((await st.text(`/lesson/${qz}?r=${at.id}`)).includes("إجابتك صح"));

  // اختبار كامل: مسودة ما تنفتح، ومنشور ينفتح للمشترك بس
  const ex = (
    await admin.call("bankExamSave", {
      courseId: c2.id,
      title: `كامل-${mark}`,
      kind: "mock",
      minutes: 60,
      live: false,
      isFree: false,
    })
  ).body.id as string;
  await admin.call("bankToExam", { courseId: c2.id, examId: ex, sec: 0, ids: ids.slice(0, 3) });
  assert.equal((await st.call("bankExamStart", { examId: ex })).status, 404);
  const [e] = await db.select().from(bankExams).where(eq(bankExams.id, ex));
  assert.equal(e.secs[0].qs.length, 3);
  const save = (o: object) =>
    admin.call("bankExamSave", {
      id: ex,
      courseId: c2.id,
      title: e.title,
      kind: "mock",
      minutes: 60,
      live: true,
      isFree: false,
      ...o,
    });
  assert.equal((await save({})).status, 200);
  const other = new Client();
  await other.login(rnd());
  assert.equal((await other.call("bankExamStart", { examId: ex })).status, 403);
  assert.equal((await st.call("bankExamStart", { examId: ex, minutes: 30 })).status, 200);
  await save({ isFree: true });
  assert.equal((await other.call("bankExamStart", { examId: ex })).status, 200);
  // الوقت من الخادم
  const late = (await st.call("bankExamStart", { examId: ex, minutes: 1 })).body.id as string;
  await db
    .update(bankRuns)
    .set({ startedAt: new Date(Date.now() - 300e3) })
    .where(eq(bankRuns.id, late));
  assert.match((await st.call("bankCheck", { id: late, i: 0, value: 1 })).body.error, /انتهى الوقت/);
  assert.ok((await db.select().from(bankRuns).where(eq(bankRuns.id, late)))[0].doneAt);

  await admin.call("bankQDelete", { courseId: c2.id, ids });
  assert.equal((await db.select().from(bankExams).where(eq(bankExams.id, ex)))[0].secs[0].qs.length, 0);
  assert.equal(
    (await db.select().from(questions).where(eq(questions.itemId, qz))).length,
    6,
    "نسخ الكويز تبقى",
  );
  await db.delete(bankExams).where(eq(bankExams.id, ex));
  await db.delete(items).where(eq(items.id, qz));
  await db.delete(questions).where(inArray(questions.id, ids));
});
test("البنك: ملف Excel، والكود يتصحح على Java والمدرس يعدل درجته", async () => {
  const x = new Uint8Array(await (await admin.fetch("/api/export/bank-template")).arrayBuffer()),
    b64 = Buffer.from(x).toString("base64");
  const look = await admin.call("bankImport", { courseId: c2.id, b64, save: false });
  assert.equal(look.status, 200, JSON.stringify(look.body));
  assert.ok(
    look.body.good >= 8 && look.body.rows.every((r: { problem: string }) => !r.problem),
    JSON.stringify(look.body),
  );
  assert.equal((await visitor.fetch("/api/export/bank-template")).status, 401);
  if (!process.env.JAVA_URL) return;
  const mark = crypto.randomUUID().slice(0, 8),
    [sec] = await db
      .select()
      .from(sections)
      .where(and(eq(sections.courseId, c2.id), eq(sections.kind, "chapter")));
  const t = await admin.call("codeTry", {
    type: "output",
    code: "for (int i = 0; i < 3; i++) System.out.print(i);",
  });
  assert.equal(t.body.ro, "012", JSON.stringify(t.body));
  const qz = (
    await admin.call("quizAdd", { sectionId: sec.id, folderId: null, title: `كود-${mark}`, timed: false })
  ).body.id as string;
  const s = await admin.call("questionSave", {
    itemId: qz,
    type: "code",
    points: 10,
    prompt: "اكتب كلاس Sq فيه area",
    accepted: ["class Sq { int s; Sq(int s) { this.s = s; } int area() { return s * s; } }"],
    x: {
      test: "class Test { public static void main(String[] a) { System.out.println(new Sq(4).area()); } }",
    },
  });
  assert.ok(s.body.ok, JSON.stringify(s.body));
  await admin.call("quizPlace", {
    itemId: qz,
    sectionId: sec.id,
    folderId: null,
    title: `كود-${mark}`,
    status: "published",
    isFree: true,
  });
  const st = new Client(),
    ph = rnd();
  await st.login(ph);
  const [q] = await db.select().from(questions).where(eq(questions.itemId, qz));
  const go = async (src: string) => {
    await st.call("quizStart", { itemId: qz });
    const l = await db
      .select()
      .from(attempts)
      .where(and(eq(attempts.itemId, qz), isNull(attempts.submittedAt)));
    await st.call("quizSubmit", { attemptId: l[0].id, force: true, answers: { [q.id]: { src, files: [] } } });
    return (await db.select().from(attempts).where(eq(attempts.id, l[0].id)))[0];
  };
  const ok = await go(
    "class Sq { private int side; Sq(int x) { side = x; } public int area() { return side * side; } }",
  );
  assert.deepEqual([ok.score, ok.pending], [10, 0]);
  const off = await go("class Sq { Sq(int x) { } int area() { return 1; } }");
  assert.deepEqual([off.score, off.pending], [5, 0]);
  const [p] = await db.select().from(pendingReviews).where(eq(pendingReviews.attemptId, off.id));
  assert.ok((await admin.text("/admin/answers?k=marks")).includes("صححه Java"));
  await admin.call("codeGrade", { id: p.id, points: 7 });
  assert.equal(
    (await db.select().from(attempts).where(eq(attempts.id, off.id)))[0].score,
    7,
    "الفرق بس ينضاف",
  );
  assert.equal((await db.select().from(answers).where(eq(answers.attemptId, off.id)))[0].points, 7);
  await db.delete(items).where(eq(items.id, qz));
});

test("العناوين الفاصلة: مكانها بين الدروس، والتحريك، والتراجع، والصلاحية", async () => {
  const { dividers } = await import("../src/db");
  const [c1] = await db.select().from(courses).where(eq(courses.slug, "java-1")),
    title = `فواصل-${Date.now()}`,
    { id: sec } = (await admin.call("sectionAdd", { courseId: c1.id, kind: "tutorials", title, tab: title }))
      .body as { id: string };
  const s = (await db.select().from(sections).where(eq(sections.title, title))).find(
    (x) => x.kind !== "head",
  )!;
  assert.ok(sec);
  const it: string[] = [];
  for (const t of ["أول", "ثاني", "ثالث"])
    it.push(
      (await admin.call("itemAdd", { sectionId: s.id, folderId: null, type: "text", title: `${t} ${title}` }))
        .body.id as string,
    );
  const d = (await admin.call("dividerAdd", { sectionId: s.id, title: "ADT", before: it[1] })).body
    .id as string;
  const order = async () =>
    [
      ...(await db.select().from(dividers).where(eq(dividers.sectionId, s.id))).map((x) => [
        x.id,
        x.position - 0.5,
      ]),
      ...(await db.select().from(items).where(eq(items.sectionId, s.id))).map((x) => [x.id, x.position]),
    ]
      .sort((a, b) => +a[1] - +b[1])
      .map((x) => x[0]);
  assert.deepEqual(await order(), [it[0], d, it[1], it[2]]);
  const to = [it[0], it[1], d, it[2]];
  assert.equal(
    (await admin.call("itemMove", { id: d, sectionId: s.id, folderId: null, order: to })).status,
    200,
  );
  assert.deepEqual(await order(), to);
  assert.equal((await admin.call("dividerSave", { id: d, title: "  " })).status, 400);
  assert.equal((await admin.call("dividerDelete", { id: d })).status, 200);
  const [last] = await db.execute<{ id: string }>(
    sql`select id from undo_ops where undone_at is null order by created_at desc limit 1`,
  );
  assert.equal((await admin.call("undo", { id: last.id })).status, 200, "التراجع يرجّع العنوان");
  assert.deepEqual(await order(), to);
  assert.notEqual((await new Client().call("dividerAdd", { sectionId: s.id, title: "x" })).status, 200);
  await db.delete(sections).where(inArray(sections.title, [title]));
});

test("التحميل داخل الموقع: لصاحب الاشتراك، وبتاريخ ينتهي، وفيديو الحل تابع لاختباره، والإدارة توقفه", async () => {
  try {
    const c = new Client(),
      ph = rnd();
    await c.login(ph);
    const [u] = await db.select().from(users).where(eq(users.phone, ph));
    assert.equal((await visitor.call("offlineGet", { key: free.id })).status, 401, "لازم حساب");
    assert.equal((await c.call("offlineGet", { key: paid.id })).status, 403, "المدفوع لغير المشترك");
    assert.equal((await c.call("offlineGet", { key: "../x" })).status, 400);
    const f = await c.call("offlineGet", { key: free.id });
    assert.equal(f.status, 200);
    assert.equal(f.body.uid, u.id);
    assert.equal(f.body.place.course, c2.name);
    assert.equal(f.body.place.number, 1, "يترتب تحت تشابتره في صفحة المحمّلة");
    assert.ok((await (await c.fetch(f.body.url)).text()).includes("#EXTM3U"));
    const paidKey = `${free.id}_${paid.mediaId}`;
    assert.equal(
      (await c.call("offlineGet", { key: paidKey })).status,
      404,
      "ما يوصل لفيديو ثاني من درس مجاني",
    );
    assert.ok(!(await c.text("/courses/java-2")).includes("حمّل المقاطع"), "الزر للمشترك بس");
    const end = addDays(today(), 3);
    await db.insert(enrollments).values({ userId: u.id, courseId: c2.id, source: "grant", expiresOn: end });
    assert.ok((await c.text("/courses/java-2")).includes("حمّل المقاطع"));
    const p = await c.call("offlineGet", { key: paid.id });
    assert.equal(p.body.until, new Date(`${end}T23:59:59+03:00`).getTime(), "ما يتعدى آخر يوم في اشتراكه");
    const keys = [free.id, paid.id];
    assert.ok((await c.call("offlineSizes", { keys })).body[paid.id] > 0);
    assert.deepEqual(
      Object.keys((await c.call("offlineCheck", { keys })).body.until).sort(),
      [...keys].sort(),
    );
    await db.update(enrollments).set({ revokedAt: new Date() }).where(eq(enrollments.userId, u.id));
    assert.deepEqual(Object.keys((await c.call("offlineCheck", { keys })).body.until), [free.id]);
    assert.equal((await c.call("offlineSet", { on: false })).status, 403);
    assert.equal((await admin.call("offlineSet", { on: false })).status, 200);
    assert.equal((await c.call("offlineGet", { key: free.id })).status, 403, "الإدارة وقفته");
    assert.deepEqual((await c.call("offlineCheck", { keys })).body.until, {});
    assert.ok((await (await fetch(`${URL_}/sw.js`)).text()).includes("/downloads"));
  } finally {
    await admin.call("offlineSet", { on: true });
  }
});
test("مادة ما نزلت: ما تنباع حتى بطلب مباشر، و«نبّهني» ينحفظ مرة وحدة ويطلع للمدير بس", async () => {
  const [c3] = await db.select().from(courses).where(eq(courses.slug, "java-3")),
    st = new Client(),
    ph = rnd(),
    mail = `w${crypto.randomUUID().slice(0, 8)}@example.com`;
  await db.execute(sql`delete from rate_limits`); // الاختبارات قبلنا وصلت حد رموز الدخول من نفس الجهاز
  await st.login(ph);
  const buy = await st.call("checkout", { courseId: c3.id, expected: c3.price });
  assert.equal(buy.status, 400);
  assert.match(buy.body.error, /ما نزل من دروس/);
  assert.equal((await st.call("groupCreate", { courseId: c3.id })).status, 400);
  const v = new Client(),
    mine = () =>
      db
        .select()
        .from(waitlist)
        .where(inArray(waitlist.contact, [ph, mail]));
  assert.equal((await v.call("waitlistJoin", { courseId: c3.id, contact: "055" })).status, 400);
  assert.equal((await v.call("waitlistJoin", { courseId: c3.id, contact: mail.toUpperCase() })).status, 200);
  assert.equal(
    (await v.call("waitlistJoin", { courseId: c3.id, contact: ` ${mail}` })).status,
    200,
    "نفس الرد",
  );
  assert.equal(
    (await st.call("waitlistJoin", { courseId: c3.id, contact: `+966${ph.slice(1)}` })).status,
    200,
  );
  const l = await mine();
  assert.deepEqual(l.map((w) => w.contact).sort(), [mail, ph].sort());
  assert.ok(l.find((w) => w.contact === ph)!.userId && !l.find((w) => w.contact === mail)!.userId);
  assert.equal((await v.call("waitlistJoin", { courseId: c2.id, contact: mail })).status, 400, "نزلت من قبل");
  assert.ok((await admin.text("/admin/inbox?t=wait")).includes(mail));
  assert.ok(!(await st.text("/admin/inbox?t=wait")).includes(mail));
  assert.equal((await st.call("waitlistRemove", { id: l[0].id })).status, 403);
  for (const w of l) assert.equal((await admin.call("waitlistRemove", { id: w.id })).status, 200);
  assert.equal((await mine()).length, 0);
});
test("رسالة «تواصل»: تنحفظ للمدير، ولها حد، وتنحذف مع حساب صاحبها", async () => {
  await db.execute(sql`delete from rate_limits where key like 'contact:%'`);
  const st = new Client(),
    ph = rnd(),
    m = `رسالة فحص ${crypto.randomUUID().slice(0, 8)}`,
    msg = { topic: "شيء ثاني", name: "نورة", reply: ph, message: m };
  await st.login(ph);
  assert.equal((await st.call("contactSend", { ...msg, message: "قصيرة" })).status, 400);
  assert.equal((await st.call("contactSend", msg)).status, 200);
  assert.ok((await admin.text("/admin/inbox")).includes(m));
  const [x] = await db.select().from(contactMessages).where(eq(contactMessages.body, m));
  assert.equal((await st.call("contactDone", { id: x.id, done: true })).status, 403);
  assert.equal((await admin.call("contactDone", { id: x.id, done: true })).status, 200);
  for (let i = 0; i < 5; i++) await st.call("contactSend", msg);
  assert.equal((await st.call("contactSend", msg)).status, 429);
  await db.execute(sql`delete from rate_limits where key like 'contact:%'`);
  assert.equal((await st.call("deleteAccount", { confirm: "حذف" })).status, 200);
  assert.equal((await db.select().from(contactMessages).where(eq(contactMessages.body, m))).length, 0);
});
test("رابط الفيديو: يشتغل مع جلسة صاحبه بس، ويوقف إذا سجّل خروج", async () => {
  const st = new Client(),
    other = new Client();
  await st.login(rnd());
  await other.login(rnd());
  const { url } = (await st.call("video", { itemId: free.id })).body;
  assert.equal((await st.fetch(url)).status, 200);
  assert.equal((await other.fetch(url)).status, 403, "طالب ثاني");
  assert.equal((await new Client().fetch(url)).status, 403, "زائر");
  assert.equal((await st.call("logout")).status, 200);
  assert.equal((await st.fetch(url)).status, 403, "بعد الخروج");
  const guest = new Client(),
    g = (await guest.call("video", { itemId: free.id })).body.url;
  assert.equal((await guest.fetch(g)).status, 200, "المجاني للزائر");
});
test("الاختبارات: الحل التفاعلي تحت ورقته في نفس القائمة، والتجريبي مفهرس بنوعه", async () => {
  const mark = crypto.randomUUID().slice(0, 6),
    secs = await db.select().from(sections).where(eq(sections.courseId, c2.id)),
    quizSec = secs.find((s) => s.kind === "exams" && s.title === "Quiz")!,
    [q] = await db
      .select()
      .from(questions)
      .where(and(eq(questions.courseId, c2.id), isNull(questions.deletedAt)))
      .limit(1);
  const mk = async (title: string, kind: "mock" | "past", examKind: string) => {
    const id = (
      await admin.call("bankExamSave", {
        courseId: c2.id,
        title,
        kind,
        examKind,
        minutes: 30,
        live: false,
        isFree: false,
      })
    ).body.id as string;
    const r = await admin.call("bankExamSave", {
      id,
      courseId: c2.id,
      title,
      kind,
      examKind,
      minutes: 30,
      live: true,
      isFree: true,
      secs: [{ t: "Question 1", qs: [[q.id, 1]] }],
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return id;
  };
  /** سطر الاختبار بمحتواه من صفحة البنك */
  const row = async (tab: string, key: string) => {
    const h = await visitor.text(`/exams/java-2?t=${tab}`),
      i = h.indexOf(`id="x-${key}"`);
    // الأقسام كلها في نفس الصفحة: لازم يكون تحت قائمة هذا القسم
    return i < 0 || !h.slice(h.lastIndexOf('id="xg-', i)).startsWith(`id="xg-${tab}-`)
      ? null
      : { html: h.slice(i, h.indexOf("</details>", i)) };
  };
  const solo = await mk(`كويز-تجريبي-${mark}`, "mock", "Quiz");
  const pack = (
    await admin.call("itemAdd", { sectionId: quizSec.id, type: "exam", title: `Quiz | ورقة-${mark}` })
  ).body.id as string;
  const past = await mk(`كويز-سابق-${mark}`, "mock", "Final"),
    set = (o: object) =>
      admin.call("examSave", {
        itemId: pack,
        kind: "Quiz",
        minutes: null,
        termLabel: `الفصل-${mark}`,
        doctor: "",
        chapters: [],
        questionsMediaId: null,
        answersMediaId: null,
        videos: [],
        ...o,
      });
  try {
    // التجريبي في خانة Quiz بتبويب التجريبية بس
    const h = await visitor.text("/exams/java-2?t=mock"),
      at = h.indexOf(`id="x-${solo}"`),
      head = h.lastIndexOf('id="xg-mock-', at);
    assert.ok(at > 0 && h.slice(head).startsWith('id="xg-mock-Quiz"'), "في خانة نوعه");
    assert.equal(await row("past", solo), null);
    // ربط الحل بالورقة: يطلع تحتها، وما يتكرر لحاله، ونوعه يتبعها
    assert.equal((await set({ bankExamId: past })).status, 200);
    await admin.call("itemSave", { id: pack, status: "soon" });
    const r = await row("past", pack);
    assert.ok(r?.html.includes(`start?exam=${past}`) && r.html.includes("حل تفاعلي"));
    assert.equal(await row("past", past), null, "ما يتكرر");
    const [b] = await db.select().from(bankExams).where(eq(bankExams.id, past));
    assert.deepEqual([b.kind, b.examKind], ["past", "Quiz"]);
    assert.equal((await set({ bankExamId: crypto.randomUUID() })).status, 400);
    // «أرفق ورقته»: حزمة وحدة حتى لو ضغطه مرتين
    const p1 = (await admin.call("examPack", { id: solo })).body.id,
      p2 = (await admin.call("examPack", { id: solo })).body.id;
    assert.equal(p1, p2);
    const [pe] = await db.select().from(pastExams).where(eq(pastExams.itemId, p1));
    assert.deepEqual([pe.kind, pe.minutes, pe.bankExamId], ["Quiz", 30, solo]);
    assert.ok((await row("mock", p1))?.html.includes(`start?exam=${solo}`));
    assert.ok((await visitor.text(`/lesson/${p1}`)).includes(`start?exam=${solo}`), "وفي صفحة الاختبار");
    await db.delete(items).where(eq(items.id, p1));
    // حذف الحل ما يحذف الورقة
    assert.equal((await admin.call("bankExamDelete", { id: past })).status, 200);
    assert.equal((await db.select().from(pastExams).where(eq(pastExams.itemId, pack)))[0].bankExamId, null);
  } finally {
    await db.delete(items).where(eq(items.id, pack));
    await db.delete(bankExams).where(inArray(bankExams.id, [solo, past]));
  }
});

test("الإخفاء: تبويب وقسم ومجلد ودرس وخطة، ما يوصل للطالب من أي طريق، ويرجع مثل ما كان", async () => {
  // حروف عربية بس: الإنجليزي ينلف لحاله في الصفحة فما ينلقى كنص واحد
  const m = [...crypto.randomUUID().slice(0, 6)].map((x) => "ابتثجحخدذرزسشصضط"[parseInt(x, 16)]).join("");
  const add = async (kind: string, title: string) =>
    (await admin.call("sectionAdd", { courseId: c2.id, kind, title })).body.id as string;
  const head = await add("head", `تب-${m}`),
    sec = await add("tutorials", `قسم-${m}`);
  await admin.call("folderAdd", { sectionId: sec, names: [`مج-${m}`], subs: [`داخل-${m}`] });
  const fs = await db.select().from(folders).where(eq(folders.sectionId, sec)),
    top = fs.find((f) => !f.parentId)!,
    sub = fs.find((f) => f.parentId)!;
  const it = (
    await admin.call("itemAdd", { sectionId: sec, folderId: sub.id, type: "text", title: `درس-${m}` })
  ).body.id as string;
  await admin.call("itemSave", { id: it, status: "published", isFree: true });
  const [plan] = await db
    .insert(studyPlans)
    .values({ courseId: c2.id, sectionId: sec, title: `خطة-${m}`, body: "نص" })
    .returning();
  const hide = (kind: string, id: string, hidden: boolean) =>
    admin.call("contentHide", { kind, ids: [id], hidden });
  const shown = async () => {
    const [page, find, map, lesson] = await Promise.all([
      visitor.text("/courses/java-2"),
      visitor.text(`/courses/java-2?q=${encodeURIComponent(`درس-${m}`)}`),
      visitor.text("/sitemap.xml"),
      visitor.fetch(`/lesson/${it}`),
    ]);
    return [
      page.includes(`درس-${m}`),
      find.includes(`/lesson/${it}`),
      map.includes(it),
      lesson.status === 200 && (await lesson.text()).includes(`درس-${m}`),
    ];
  };
  const [ns] = await db.select().from(sections).where(eq(sections.id, sec));
  try {
    assert.deepEqual(await shown(), [true, true, true, true], "ظاهر قبل الإخفاء");
    const before = await visitor.text("/courses/java-2");
    for (const x of ["قسم", "مج", "داخل", "خطة"]) assert.ok(before.includes(`${x}-${m}`), x);
    assert.ok(ns.position > (await db.select().from(sections).where(eq(sections.id, head)))[0].position);
    for (const [kind, id] of [
      ["item", it],
      ["folder", sub.id],
      ["folder", top.id],
      ["section", sec],
      ["section", head],
    ]) {
      assert.equal((await hide(kind, id, true)).status, 200);
      assert.deepEqual(await shown(), [false, false, false, false], `${kind} مخفي`);
      const page = await visitor.text("/courses/java-2");
      if (id === sub.id) assert.ok(!page.includes(`داخل-${m}`), "اسم المجلد ما يطلع");
      if (id === top.id) assert.ok(!page.includes(`مج-${m}`) && !page.includes(`داخل-${m}`));
      if (id === sec || id === head) {
        assert.ok(!page.includes(`قسم-${m}`) && !page.includes(`خطة-${m}`), "ولا القسم ولا خطته");
        assert.equal((await visitor.fetch(`/plan/${plan.id}`)).status, 404);
      }
      // المدير يشوفه في لوحة التحكم
      assert.ok((await admin.text("/admin/content?course=java-2")).includes(`درس-${m}`));
      assert.equal((await hide(kind, id, false)).status, 200);
      assert.deepEqual(await shown(), [true, true, true, true], `${kind} رجع`);
    }
    const [i] = await db.select().from(items).where(eq(items.id, it));
    assert.deepEqual([i.status, i.isFree], ["published", true], "حالته ما تغيرت");
    // الخطة لحالها
    await hide("plan", plan.id, true);
    assert.equal((await visitor.fetch(`/plan/${plan.id}`)).status, 404);
    assert.deepEqual(await shown(), [true, true, true, true]);
    // تراجع
    await hide("item", it, true);
    const [o] = await db.execute<{ id: string; label: string }>(
      sql`select id, label from undo_ops where undone_at is null order by created_at desc limit 1`,
    );
    assert.ok(o.label.includes("أخفى"), o.label);
    assert.equal((await admin.call("undo", { id: o.id })).status, 200);
    assert.deepEqual(await shown(), [true, true, true, true], "التراجع يرجّعه");
    // معاينة المدير كطالب لدرس قسمه مخفي: تنفتح بدون خطأ
    await hide("section", sec, true);
    assert.equal((await admin.call("preview", { mode: "member" })).status, 200);
    try {
      assert.equal((await admin.fetch(`/lesson/${it}`)).status, 200);
      assert.equal((await admin.fetch(`/plan/${plan.id}`)).status, 200);
    } finally {
      await admin.call("preview", { mode: "off" });
      await hide("section", sec, false);
    }
    // الطالب والزائر ما يقدرون
    assert.ok(
      [401, 403].includes(
        (await visitor.call("contentHide", { kind: "item", ids: [it], hidden: true })).status,
      ),
    );
  } finally {
    await db.delete(studyPlans).where(eq(studyPlans.id, plan.id));
    await db.delete(items).where(eq(items.id, it));
    await db.delete(sections).where(inArray(sections.id, [sec, head]));
  }
});

/* ---------- ملاحظات 29 ديسمبر ---------- */
test("ملكية المواد: كل حساب يشوف ويفتح اللي اشترك فيه بس، والمنع من الخادم", async () => {
  const [c1] = await db.select().from(courses).where(eq(courses.slug, "java-1"));
  const a = new Client(),
    b = new Client(),
    none = new Client(),
    pa = rnd(),
    pn = rnd();
  await a.login(pa);
  await b.login(rnd());
  await none.login(pn);
  // وش يوصل للقائمة الجانبية: المواد، وهل هي مواده
  const menu = async (c: Client) => {
    const h = (await c.text("/account")).replace(/\\"/g, '"'),
      l = JSON.parse(/"courses":(\[[^\]]*\])/.exec(h)?.[1] ?? "[]") as { slug: string }[];
    return { mine: /"mine":true/.test(h), l: l.map((x) => x.slug) };
  };
  assert.ok(!(await menu(none)).mine, "ما اشترك في شي: القائمة ما تقول «موادي»");
  assert.equal((await none.call("video", { itemId: paid.id })).status, 403);
  // a يشتري Java 2 بس
  const o = await buy(a);
  assert.equal((await hook(o.raw, o.sig)).status, 200);
  const [ua] = await db.select().from(users).where(eq(users.phone, pa)),
    own = await db.select().from(enrollments).where(eq(enrollments.userId, ua.id));
  assert.deepEqual(
    own.map((x) => x.courseId),
    [c2.id],
    "صار له اشتراك واحد بس",
  );
  const m = await menu(a);
  assert.ok(m.mine, "بعد الاشتراك يطلع «موادي»");
  assert.deepEqual(m.l, ["java-2"], "وفيها مادته بس");
  const my = await see(a, "/my");
  assert.ok(my.includes(c2.name) && !/إنجاز Java 1/.test(my));
  assert.equal((await a.call("video", { itemId: paid.id })).status, 200);
  // درس مدفوع من مادة ثانية: مقفل عليه حتى لو عرف رابطه
  const [sec] = await db.select().from(sections).where(eq(sections.courseId, c1.id)).limit(1),
    [vid] = await db.select().from(items).where(eq(items.id, paid.id));
  const [other] = await db
    .insert(items)
    .values({
      ...vid,
      id: undefined,
      courseId: c1.id,
      sectionId: sec.id,
      title: "درس مدفوع في Java 1",
      isFree: false,
    })
    .returning();
  try {
    assert.equal(
      (await a.call("video", { itemId: other.id })).status,
      403,
      "اشتراكه في Java 2 ما يفتح Java 1",
    );
    assert.equal((await b.call("video", { itemId: other.id })).status, 403);
    assert.equal((await visitor.call("video", { itemId: other.id })).status, 403);
    assert.equal((await b.call("video", { itemId: paid.id })).status, 403, "حساب ثاني ما ياخذ اشتراك غيره");
    // الفاتورة لصاحبها بس
    assert.ok((await a.text(`/invoice/${o.id}`)).includes("فاتورة رقم"));
    assert.ok(await b.gone(`/invoice/${o.id}`));
    assert.ok(!(await b.text(`/admin/invoices/${o.id}`)).includes("تفاصيل العملية"));
  } finally {
    await db.delete(items).where(eq(items.id, other.id));
  }
});

test("الأجهزة: النوع والنظام والمتصفح، وتطليع جهاز واحد بدون الباقي", async () => {
  const p = rnd(),
    phoneC = new Client(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
    ),
    pc = new Client(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
    );
  await phoneC.login(p);
  await pc.login(p);
  const [u] = await db.select().from(users).where(eq(users.phone, p)),
    page = await see(admin, `/admin/students/${u.id}`);
  for (const t of ["iOS 18.5", "Safari 18.5", "Windows 10 أو 11", "Chrome 142", "أول دخول", "داخل الحين"])
    assert.ok(page.includes(t), t);
  const l = await db.select().from(devices).where(eq(devices.userId, u.id)),
    win = l.find((d) => d.name.includes("Windows"))!;
  assert.ok(win.ua?.includes("Chrome/142"));
  assert.ok(!page.includes(win.keyHash), "مفتاح الجهاز ما يطلع في الصفحة");
  assert.equal((await phoneC.call("deviceDrop", { userId: u.id, id: win.id })).status, 403, "للإدارة بس");
  const [ot] = await db.select().from(users).where(eq(users.phone, phone));
  if (ot)
    assert.equal(
      (await admin.call("deviceDrop", { userId: ot.id, id: win.id })).status,
      404,
      "جهاز طالب ثاني",
    );
  assert.equal((await admin.call("deviceDrop", { userId: u.id, id: win.id })).status, 200);
  assert.equal((await pc.call("notifsRead", {})).status, 401, "طلع من الكمبيوتر");
  assert.equal((await phoneC.call("notifsRead", {})).status, 200, "والجوال ما تأثر");
});

test("روابط المجموعات: كل رابط يطلع بصاحبه، ويتعدل، وما ينحذف إذا دفع فيه أحد", async () => {
  const p = rnd(),
    c = new Client();
  await c.login(p);
  const [u] = await db.select().from(users).where(eq(users.phone, p)),
    [t] = await db.select().from(terms).limit(1),
    mk = async (code: string) =>
      (
        await db
          .insert(groups)
          .values({ code, courseId: c2.id, termId: t.id, ownerId: u.id, price: 14900, min: 5 })
          .returning()
      )[0];
  const a = await mk(`ga${Date.now()}`),
    b = await mk(`gb${Date.now()}`);
  const page = await admin.text("/admin/groups");
  assert.ok(
    page.includes(a.code) && page.includes(b.code) && page.includes(p),
    "تطلع حتى لو ما دفع فيها أحد",
  );
  assert.equal((await c.call("groupEdit", { id: a.id, title: "x", note: "" })).status, 403);
  assert.equal((await admin.call("groupEdit", { id: a.id, title: "شعبة 372", note: "ملاحظة" })).status, 200);
  assert.ok((await see(admin, "/admin/groups?q=372")).includes("شعبة 372"));
  assert.ok(!(await c.text(`/group/${a.code}`)).includes("شعبة 372"), "الاسم لأحمد بس");
  assert.equal((await admin.call("groupDelete", { id: b.id })).status, 200);
  assert.equal((await db.select().from(groups).where(eq(groups.id, b.id))).length, 0);
  const o = await buy(c);
  await hook(o.raw, o.sig);
  await db.update(orders).set({ groupId: a.id }).where(eq(orders.id, o.id));
  assert.equal((await admin.call("groupDelete", { id: a.id })).status, 400, "دفع فيه أحد");
  assert.equal((await admin.call("groupOpen", { id: a.id, open: false })).status, 200);
  await db.update(orders).set({ groupId: null }).where(eq(orders.id, o.id));
  await db.delete(groups).where(eq(groups.id, a.id));
});

test("الفواتير: بحث وفلترة وترتيب، وصفحة لكل فاتورة، والمساعد ما يشوفها", async () => {
  const p = rnd(),
    c = new Client();
  await c.login(p);
  await db.update(users).set({ name: "سعد الفواتير" }).where(eq(users.phone, p));
  const o = await buy(c, "", "Apple Pay");
  await hook(o.raw, o.sig);
  const [row] = await db.select().from(orders).where(eq(orders.id, o.id)),
    has = async (q: string) => (await admin.text(`/admin/sales?${q}`)).includes(`/admin/invoices/${o.id}`);
  assert.ok(await has(`q=${encodeURIComponent("سعد الفواتير")}`));
  assert.ok(await has(`q=${row.number}`));
  assert.ok(await has(`q=${p}&method=${encodeURIComponent("Apple Pay")}&from=${today()}&to=${today()}`));
  assert.ok(!(await has(`q=${p}&method=${encodeURIComponent("مدى")}`)));
  assert.ok(!(await has(`q=${p}&status=refunded`)));
  assert.ok(!(await has(`q=${p}&to=${addDays(today(), -1)}`)));
  assert.ok(await has(`t=who&q=${p}`), "حسب الطالب");
  assert.equal((await admin.fetch("/admin/sales?from=xx&to=2026-99-99&page=-3&sort=zz")).status, 200);
  const page = await see(admin, `/admin/invoices/${o.id}`);
  for (const x of ["سعد الفواتير", p, "Apple Pay", "تفاصيل العملية", String(row.number)])
    assert.ok(page.includes(x), x);
  assert.ok(!(await see(c, `/admin/invoices/${o.id}`)).includes("تفاصيل العملية"));
  assert.equal((await admin.call("refund", { orderId: o.id, reason: "سبب آخر" })).status, 200);
  const after = await see(admin, `/admin/invoices/${o.id}`);
  assert.ok(after.includes("مستردة") && after.includes("سبب آخر") && after.includes("رجع للطالب"));
  assert.ok((await see(c, `/invoice/${o.id}`)).includes("مستردة"));
});

test("الصفحة الرئيسية: الترتيب والإظهار والكلام، والمعاينة لصاحبها بس، والرجوع لنسخة سابقة", async () => {
  const was = await db.select().from(settings),
    m = crypto.randomUUID().slice(0, 8);
  const { DEFAULTS, homeEdit } = await import("../src/lib/settings"),
    base = homeEdit(DEFAULTS),
    v = {
      site: { ...base.site, heroTitle: `كبير-${m}` },
      home: {
        ...base.home,
        order: ["last", "steps", "courses", "says", "stats", "path", "about", "join", "faq", "more"],
        off: ["path"],
        titles: { steps: `طريقتنا-${m}` },
        steps: [{ t: `خطوة-${m}`, d: "شرح" }],
        bar: { on: true, text: `شريط-${m}`, url: "/about", label: "", until: "" },
        hero: { ...base.home.hero, btn: `زر-${m}`, line: "" },
        foot: { text: `آخر-${m}`, social: false, links: [{ t: `رابط-${m}`, u: "https://example.com/x" }] },
        seo: { title: `اسم-${m}`, desc: `وصف-${m}` },
      },
    };
  try {
    await admin.call("homeDraft", { to: "drop" });
    // المعاينة: المدير يشوفها، والزائر لا
    assert.equal((await admin.call("homePreview", v)).status, 200);
    assert.ok((await see(admin, "/")).includes(`كبير-${m}`));
    assert.ok(!(await see(visitor, "/")).includes(`كبير-${m}`), "الزائر يشوف القديمة");
    const spy = new Client();
    spy.jar.set("home-draft", "1");
    assert.ok(!(await see(spy, "/")).includes(`كبير-${m}`), "الكوكي لحالها ما تفتح المسودة");
    assert.equal((await visitor.call("homeSave", v)).status, 401);
    const st = new Client();
    await st.login(rnd());
    assert.equal((await st.call("homeSave", v)).status, 403);
    // الحفظ من المعاينة
    assert.equal((await admin.call("homeDraft", { to: "save" })).status, 200);
    const h = await visitor.text("/"),
      t = await see(visitor, "/");
    for (const x of ["كبير", "طريقتنا", "خطوة", "شريط", "زر", "آخر", "رابط"])
      assert.ok(t.includes(`${x}-${m}`), x);
    assert.ok(h.includes(`<title>اسم-${m}</title>`) && h.includes(`وصف-${m}`));
    assert.ok(!t.includes("وش تلقى في المواد"), "القسم المخفي ما يطلع");
    assert.ok(t.indexOf("جاهز تبدأ؟") < t.indexOf(`طريقتنا-${m}`), "الترتيب الجديد");
    assert.ok(!(await see(visitor, "/about")).includes(`شريط-${m}`), "الشريط في الرئيسية بس");
    // رابط خطير أو شريط فاضي
    const bad = (x: object) => admin.call("homeSave", { ...v, home: { ...v.home, ...x } });
    assert.equal((await bad({ bar: { ...v.home.bar, url: "javascript:alert(1)" } })).status, 400);
    assert.equal((await bad({ bar: { ...v.home.bar, url: "//evil.com" } })).status, 400);
    assert.equal((await bad({ bar: { ...v.home.bar, text: "" } })).status, 400);
    // الرجوع لنسخة سابقة ثم للأساسي
    assert.equal(
      (await admin.call("homeSave", { ...v, site: { ...v.site, heroTitle: `ثاني-${m}` } })).status,
      200,
    );
    const [past] = await db.select().from(settings).where(eq(settings.key, "homePast")),
      list = past.value as { at: string; site: { heroTitle: string } }[];
    assert.equal(list[0].site.heroTitle, `كبير-${m}`);
    assert.equal((await admin.call("homeRestore", { at: list[0].at })).status, 200);
    assert.ok((await see(visitor, "/")).includes(`كبير-${m}`));
    assert.equal((await admin.call("homeRestore", { at: "" })).status, 200);
    const back = await see(visitor, "/");
    assert.ok(back.includes("وش تلقى في المواد") && !back.includes(m));
  } finally {
    for (const k of ["site", "home", "homePast", "homeDraft"]) {
      const o = was.find((x) => x.key === k);
      if (o) await db.update(settings).set({ value: o.value }).where(eq(settings.key, k));
      else await db.delete(settings).where(eq(settings.key, k));
    }
  }
});

test("مجلدات المكتبة: إضافة ونقل وحذف بدون ما يضيع ملف، والتراجع يرجعها", async () => {
  const m = crypto.randomUUID().slice(0, 6),
    ok = async (n: string, x: unknown) => {
      const r = await admin.call(n, x);
      assert.equal(r.status, 200, `${n}: ${JSON.stringify(r.body)}`);
      return r.body;
    };
  const [f] = await db
    .insert(mediaAssets)
    .values({
      kind: "pdf",
      name: `ملف-${m}.pdf`,
      size: 10,
      status: "ready",
      provider: "local",
      ref: `x/${m}`,
    })
    .returning();
  const where = async () => (await db.select().from(mediaAssets).where(eq(mediaAssets.id, f.id)))[0].folderId;
  const top = (await ok("mediaFolderAdd", { name: `أب-${m}` })).id,
    sub = (await ok("mediaFolderAdd", { name: `ابن-${m}`, parentId: top })).id;
  assert.equal((await admin.call("mediaFolderAdd", { name: `أب-${m}` })).status, 400, "الاسم ما يتكرر");
  assert.equal(
    (await admin.call("mediaFolderAdd", { name: "ثالث", parentId: sub })).status,
    400,
    "مستويين بس",
  );
  const st = new Client();
  await st.login(rnd());
  assert.equal((await st.call("mediaFolderAdd", { name: "x" })).status, 403);
  assert.equal((await st.call("mediaOpen", { id: f.id })).status, 403);
  await ok("mediaMove", { ids: [f.id], folderId: sub });
  assert.equal(await where(), sub);
  assert.ok((await admin.text(`/admin/media?f=${sub}`)).includes(`ملف-${m}`));
  await ok("mediaFolderSave", { id: sub, name: `جديد-${m}` });
  const del = await admin.fetch("/api/a/mediaFolderDelete", {
    method: "POST",
    body: JSON.stringify({ id: sub }),
    headers: { "content-type": "application/json", origin: URL_ },
  });
  assert.equal(await where(), top, "الملف طلع للمجلد اللي فوقه");
  const op = JSON.parse(decodeURIComponent(del.headers.get("x-undo")!));
  assert.ok(op.label.includes(`جديد-${m}`), "التراجع يقول وش بيرجع");
  await ok("undo", { id: op.id });
  assert.equal(await where(), sub, "رجع المجلد وملفه فيه");
  assert.equal((await ok("mediaOpen", { id: f.id })).kind, "pdf");
  await ok("mediaFolderDelete", { id: top });
  await ok("mediaFolderDelete", { id: sub });
  assert.equal(await where(), null);
  await db.delete(mediaAssets).where(eq(mediaAssets.id, f.id));
  await db.delete(mediaFolders).where(inArray(mediaFolders.id, [top, sub]));
});

test("زر التراجع: يطلع بعد عملية ترجع فعلًا بس، وحذف سؤال الطالب يرجع", async () => {
  const st = new Client(),
    p = rnd(),
    post = (n: string, x: unknown) =>
      admin.fetch(`/api/a/${n}`, {
        method: "POST",
        body: JSON.stringify(x),
        headers: { "content-type": "application/json", origin: URL_ },
      });
  await st.login(p);
  const [u] = await db.select().from(users).where(eq(users.phone, p)),
    [q] = await db
      .insert(lessonQuestions)
      .values({ itemId: free.id, userId: u.id, body: "سؤال للحذف" })
      .returning();
  assert.equal((await post("logoutAll", { userId: u.id })).headers.get("x-undo"), null, "ما ينرجع");
  const r = await post("askDelete", { id: q.id }),
    op = JSON.parse(decodeURIComponent(r.headers.get("x-undo") ?? "null"));
  assert.ok(op?.id, "الحذف ينرجع");
  assert.equal((await db.select().from(lessonQuestions).where(eq(lessonQuestions.id, q.id))).length, 0);
  assert.equal((await admin.call("undo", { id: op.id })).status, 200);
  assert.equal((await db.select().from(lessonQuestions).where(eq(lessonQuestions.id, q.id))).length, 1);
  await db.delete(lessonQuestions).where(eq(lessonQuestions.id, q.id));
});

test("بنك الأسئلة: نسخ السؤال ينزل مخفي ومستقل عن الأصل", async () => {
  const add = await admin.call("bankQSave", {
    courseId: c2.id,
    chapter: 1,
    type: "essay",
    prompt: "سؤال للنسخ",
    options: [],
    answer: "",
    points: 1,
  });
  assert.equal(add.status, 200, JSON.stringify(add.body));
  const cp = await admin.call("bankQCopy", { courseId: c2.id, id: add.body.id });
  assert.equal(cp.status, 200, JSON.stringify(cp.body));
  const [n] = await db.select().from(questions).where(eq(questions.id, cp.body.id));
  assert.ok(n.prompt === "سؤال للنسخ" && !n.live && n.courseId === c2.id && n.chapter === 1);
  const st = new Client();
  await st.login(rnd());
  assert.equal((await st.call("bankQCopy", { courseId: c2.id, id: add.body.id })).status, 403);
  assert.ok((await see(admin, "/admin/bank?course=java-2")).includes("وش في البنك"));
  await admin.call("bankQDelete", { courseId: c2.id, ids: [add.body.id, n.id] });
});

test("الخطة بالترتيب: مقاطع ولاب وبنك ومراجعة، والخطوة الجاية بس مفتوحة", async () => {
  const r = await admin.call("planSave", {
    courseId: c2.id,
    title: `خطة-${Date.now()}`,
    ordered: true,
    steps: [
      { title: "اليوم 1", text: "", itemIds: [], kind: "head", k: "a1" },
      { title: "أول مقطع", text: "", itemIds: [paid.id], kind: "lessons", k: "a2" },
      {
        title: "خمسة أسئلة",
        text: "",
        itemIds: [],
        kind: "bank",
        k: "a3",
        bank: { ch: 1, n: 5, from: "all" },
      },
      { title: "مراجعة", text: "", itemIds: [], kind: "review", k: "a4", min: 20 },
    ],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const [pl] = await db.select().from(studyPlans).where(eq(studyPlans.ordered, true)).limit(1),
    c = new Client();
  await c.login(rnd());
  const o = await buy(c);
  await hook(o.raw, o.sig);
  const h = await c.text(`/plan/${pl.id}`);
  assert.ok(h.includes("ابدأ من هنا") && h.includes("اليوم 1") && h.includes("n=5"));
  assert.equal((h.match(/class="pstep[^"]*\blk\b/g) ?? []).length, 2, "الثنتين اللي بعدها مقفلة");
  await db.delete(studyPlans).where(eq(studyPlans.id, pl.id));
});

test("الخطة: علامة لكل درس لحاله، وهي نفسها «تم» في صفحة الدرس، والدرس يعرف اللي بعده في الخطة", async () => {
  const live = (
    await db
      .select()
      .from(items)
      .where(and(eq(items.courseId, c2.id), eq(items.status, "published"), eq(items.type, "video")))
  ).slice(0, 2);
  assert.equal(live.length, 2);
  const r = await admin.call("planSave", {
    courseId: c2.id,
    title: `خطة-${Date.now()}`,
    ordered: false,
    steps: [
      { title: "Chapter 1", text: "", itemIds: [], kind: "head", k: "b1" },
      { title: "شرح التشابتر", text: "", itemIds: live.map((i) => i.id), kind: "lessons", k: "b2" },
      { title: "حل ورقة", text: "", itemIds: [], kind: "task", k: "b3" },
    ],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const pl = r.body.id as string,
    ph = rnd(),
    c = new Client();
  await c.login(ph);
  const [u] = await db.select().from(users).where(eq(users.phone, ph));
  await admin.call("grant", { userId: u.id, courseId: c2.id, until: addDays(today(), 3) });
  const t = await c.call("planTick", {
    planId: pl,
    step: "=b2",
    on: false,
    set: { [live[0].id]: true, [live[1].id]: false },
  });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  const [p] = await db
    .select()
    .from(progress)
    .where(and(eq(progress.userId, u.id), eq(progress.itemId, live[0].id)));
  assert.ok(p?.completedAt, "نفس علامة «تم»");
  // العد بالخطوات: درس من درسين ما يكمّل خطوة
  const p1 = await see(c, `/plan/${pl}`);
  assert.ok(p1.includes("خلصت 0 من 2") && p1.includes("بديت فيه") && !p1.includes("التالي:"));
  await c.call("planTick", { planId: pl, step: "=b2", on: false, set: { [live[1].id]: true } });
  assert.ok((await see(c, `/plan/${pl}`)).includes("خلصت 1 من 2"));
  const h = await c.text(`/lesson/${live[0].id}?plan=${pl}`);
  assert.ok(h.includes("pstrip") && h.includes(`/lesson/${live[1].id}?plan=${pl}`), "التالي من الخطة");
  assert.ok(!(await c.text(`/lesson/${live[0].id}`)).includes("pstrip"));
  await c.call("planTick", { planId: pl, step: "=b2", on: false, set: { [live[0].id]: false } });
  assert.ok((await see(c, `/plan/${pl}`)).includes("خلصت 0 من 2"), "شال علامة درس: الخطوة ترجع ناقصة");
  await db.delete(studyPlans).where(eq(studyPlans.id, pl));
});

test("خطط أحمد: كل خطة خطوات مربوطة بدروسها، وما تتركب مرتين", async () => {
  const [c] = await db.select().from(courses).where(eq(courses.slug, "java-1")),
    l = await db.select().from(studyPlans).where(eq(studyPlans.courseId, c.id));
  const mid = l.find((p) => p.title.includes("Midterm"))!;
  assert.ok(mid.steps.length > 25 && mid.steps[0].kind === "head");
  for (const p of l)
    for (const s of p.steps)
      if (s.kind !== "head" && s.kind !== "task") assert.ok(s.itemIds.length, `${p.title}: ${s.title}`);
  assert.equal((await db.select().from(settings).where(eq(settings.key, "plansV2"))).length, 1);
});

test("ملف الفاتورة: PDF فعلي لصاحبها وللمدير بس", async () => {
  const ph = rnd(),
    owner = new Client(),
    other = new Client(),
    out = new Client();
  await owner.login(ph);
  await other.login(rnd());
  const h = await buy(owner);
  await hook(h.raw, h.sig);
  const [{ o }] = await db
    .select({ o: orders })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.userId))
    .where(and(eq(users.phone, ph), eq(orders.status, "paid")));
  for (const x of [owner, admin]) {
    const r = await x.fetch(`/api/invoice/${o.id}`),
      b = Buffer.from(await r.arrayBuffer());
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "application/pdf");
    assert.ok(b.subarray(0, 5).toString() === "%PDF-" && b.length > 5000);
    assert.ok(r.headers.get("content-disposition")!.includes(`details-invoice-${o.number}.pdf`));
  }
  assert.equal((await other.fetch(`/api/invoice/${o.id}`)).status, 404);
  assert.equal((await out.fetch(`/api/invoice/${o.id}`)).status, 401);
});

test("أخطائي: كل تشابتر لحاله ومقفل، واختبار من أخطائه، والصح ينشال", async () => {
  const ph = rnd(),
    c = new Client();
  await c.login(ph);
  const [u] = await db.select().from(users).where(eq(users.phone, ph));
  await admin.call("grant", { userId: u.id, courseId: c2.id, until: addDays(today(), 3) });
  const bank = await db
      .select()
      .from(questions)
      .where(and(eq(questions.courseId, c2.id), eq(questions.type, "mcq"), eq(questions.live, true))),
    a = bank.find((q) => q.chapter === 5 && !q.deletedAt)!,
    b = bank.find((q) => q.chapter === 6 && !q.deletedAt)!;
  await db
    .insert(bankStats)
    .values([a, b].map((q) => ({ userId: u.id, questionId: q.id, ok: false, seen: 1 })));
  const h = await c.text("/mistakes");
  assert.equal((h.match(/class="card mkg"/g) ?? []).length, 2);
  assert.ok(!/<details class="card mkg"[^>]* open/.test(h), "كلها مقفلة");
  const s = await c.call("mistakeStart", { courseId: c2.id, key: "ch:5" });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  const [run] = await db.select().from(bankRuns).where(eq(bankRuns.id, s.body.id));
  assert.deepEqual(
    run.qs.map((q) => q[0]),
    [a.id],
    "أسئلة هذا التشابتر بس",
  );
  const k = await c.call("bankCheck", { id: run.id, i: 0, value: a.correctIndex });
  assert.equal(k.status, 200, JSON.stringify(k.body));
  const h2 = await c.text("/mistakes");
  assert.equal((h2.match(/class="card mkg"/g) ?? []).length, 1, "انشال اللي حله صح");
  assert.equal((await c.call("mistakeStart", { courseId: c2.id, key: "ch:5" })).status, 400);
  const one = await c.call("mistakeCheck", { questionId: b.id, value: b.correctIndex });
  assert.equal(one.body.correct, true, JSON.stringify(one.body));
  assert.equal((await c.call("mistakeCheck", { questionId: b.id, value: b.correctIndex })).status, 404);
});

test("سؤال كويز غلط: يدخل اختبار أخطائي، وإذا حله صح ينشال وما يدخل إحصائيات البنك", async () => {
  const [m] = await db
    .select({ q: questions, i: items })
    .from(questions)
    .innerJoin(items, eq(items.id, questions.itemId))
    .where(and(eq(items.courseId, c2.id), eq(items.status, "published"), eq(questions.type, "mcq")))
    .limit(1);
  const ph = rnd(),
    c = new Client();
  await c.login(ph);
  const [u] = await db.select().from(users).where(eq(users.phone, ph));
  await db.insert(mistakes).values({ userId: u.id, questionId: m.q.id });
  const s = await c.call("mistakeStart", { courseId: c2.id });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  assert.equal((await c.call("bankCheck", { id: s.body.id, i: 0, value: m.q.correctIndex })).status, 200);
  const [x] = await db.select().from(mistakes).where(eq(mistakes.userId, u.id));
  assert.ok(x.resolvedAt);
  assert.equal((await db.select().from(bankStats).where(eq(bankStats.userId, u.id))).length, 0);
});

test("التحكم بالبنك: إخفاء تشابتر وترتيبه واسمه وأقسام الصفحة، وترتيب الأسئلة والاختبارات", async () => {
  const st = new Client();
  await st.login(rnd());
  const [was] = await db.select().from(courses).where(eq(courses.id, c2.id)),
    set = (o: object) =>
      admin.call("bankCtl", {
        courseId: c2.id,
        hide: [],
        order: [],
        names: {},
        off: [],
        note: "",
        free: was.bankFree,
        ...o,
      });
  assert.equal((await st.call("bankCtl", { courseId: c2.id })).status, 403);
  assert.equal(
    (await set({ hide: [2], order: [5, 1], names: { "5": "اسم-تجربة" }, off: ["mix"], note: "كلام-تجربة" }))
      .status,
    200,
  );
  const h = await see(st, "/exams/java-2");
  assert.ok(h.includes("اسم-تجربة") && h.includes("كلام-تجربة") && !h.includes("اصنع اختبارك"));
  // قسم التشابترز لحاله، لأن ورق الاختبارات في الأقسام الثانية تذكر تشابتراتها
  const page = await st.text("/exams/java-2"),
    ch = page.slice(page.indexOf('id="pp0"'), page.indexOf('id="pp1"')).replace(/<[^>]+>/g, "");
  assert.ok(ch.indexOf("Chapter 5") > 0 && ch.indexOf("Chapter 5") < ch.indexOf("Chapter 1"));
  assert.ok(!ch.includes("Chapter 2"));
  assert.ok(await st.gone("/exams/java-2/start?ch=2"));
  const own = new Client(),
    ph = rnd();
  await own.login(ph);
  const [u] = await db.select().from(users).where(eq(users.phone, ph));
  await admin.call("grant", { userId: u.id, courseId: c2.id, until: addDays(today(), 3) });
  const no = await own.call("bankStart", {
    courseId: c2.id,
    mode: "ch",
    chs: [2],
    kinds: ["mcq", "tf", "out"],
  });
  assert.equal(no.status, 400, "المخفي ما ينبدأ بطلب مباشر");
  await db.update(courses).set({ bankCtl: was.bankCtl, bankFree: was.bankFree }).where(eq(courses.id, c2.id));

  const list = () =>
      db
        .select({ id: questions.id, x: questions.x })
        .from(questions)
        .where(and(eq(questions.courseId, c2.id), eq(questions.chapter, 6), isNull(questions.deletedAt)))
        .orderBy(questions.position, questions.createdAt),
    l = (await list()).filter((q) => !q.x.grp),
    last = l.at(-1)!;
  assert.equal((await admin.call("bankQMove", { courseId: c2.id, id: last.id, to: 1 })).status, 200);
  assert.equal((await list())[0].id, last.id);
  assert.equal((await st.call("bankQMove", { courseId: c2.id, id: last.id, to: 1 })).status, 403);
  await admin.call("bankQBulk", { courseId: c2.id, ids: [last.id], addSrc: "مصدر-تجربة" });
  let [q] = await db.select().from(questions).where(eq(questions.id, last.id));
  assert.ok(q.sources.includes("مصدر-تجربة"));
  await admin.call("bankQBulk", { courseId: c2.id, ids: [last.id], delSrc: "مصدر-تجربة" });
  [q] = await db.select().from(questions).where(eq(questions.id, last.id));
  assert.ok(!q.sources.includes("مصدر-تجربة"));

  const ex = await db
      .select()
      .from(bankExams)
      .where(eq(bankExams.courseId, c2.id))
      .orderBy(bankExams.position),
    cp = await admin.call("bankExamCopy", { id: ex[0].id });
  assert.equal(cp.status, 200);
  const [n] = await db.select().from(bankExams).where(eq(bankExams.id, cp.body.id));
  assert.ok(!n.live && n.secs.length === ex[0].secs.length);
  assert.equal((await admin.call("bankExamSet", { id: n.id, isFree: true })).status, 200);
  assert.equal((await st.call("bankExamSet", { id: n.id, live: true })).status, 403);
  await admin.call("bankExamOrder", { courseId: c2.id, ids: [n.id, ...ex.map((e) => e.id)] });
  const [f] = await db
    .select()
    .from(bankExams)
    .where(eq(bankExams.courseId, c2.id))
    .orderBy(bankExams.position)
    .limit(1);
  assert.equal(f.id, n.id);
  assert.equal((await admin.call("bankExamDelete", { id: n.id })).status, 200);
});
test("كوبون لمرة وحدة: طلاب بنفس اللحظة ما ياخذه إلا واحد، والطالب ما يبقى له إلا طلب واحد مفتوح", async () => {
  const cs: Client[] = [];
  for (let i = 0; i < 8; i++) {
    cs.push(new Client());
    await cs[i].login(rnd());
  }
  for (let n = 0; n < 6; n++) {
    const code = `RACE${n}${Date.now() % 1e6}`,
      [k] = await db
        .insert(coupons)
        .values({ code, type: "amt", value: 10000, expiresOn: "2090-01-01", maxUses: 1 })
        .returning();
    await db.execute(sql`delete from rate_limits`);
    const r = await Promise.all(
      cs.map((c) => c.call("checkout", { courseId: c2.id, code, expected: c2.price - 10000 })),
    );
    assert.equal(r.filter((x) => x.status === 200).length, 1, `جولة ${n}`);
    assert.equal((await db.select().from(orders).where(eq(orders.couponId, k.id))).length, 1);
  }
  const one = new Client(),
    ph = rnd();
  await one.login(ph);
  await Promise.all(
    [1, 2, 3, 4].map(() => one.call("checkout", { courseId: c2.id, code: "", expected: c2.price })),
  );
  const [u] = await db.select().from(users).where(eq(users.phone, ph));
  assert.equal(
    (
      await db
        .select()
        .from(orders)
        .where(and(eq(orders.userId, u.id), eq(orders.status, "pending")))
    ).length,
    1,
  );
});
test("حدود المحاولات: ترويسة IP مزوّرة ما تتجاوزها، وجهاز واحد ما يقفل حساب غيره", async () => {
  await db.execute(sql`delete from rate_limits`);
  const say = (h: Record<string, string>) =>
    new Client().call(
      "contactSend",
      { topic: "سؤال", reply: rnd(), message: "رسالة اختبار للحدود" },
      { origin: URL_, ...h },
    );
  const got: number[] = [];
  for (let i = 0; i < 8; i++)
    got.push(
      (await say({ "cf-connecting-ip": `9.9.9.${i}`, "x-forwarded-for": `8.8.8.${i}, 1.1.1.1` })).status,
    );
  assert.deepEqual(got.slice(6), [429, 429]);
  // 60 محاولة غلط من جهاز واحد: صاحب الحساب يدخل عادي من شبكته
  const ph = rnd(),
    owner = new Client();
  await owner.login(ph);
  for (let i = 0; i < 60; i++)
    await new Client().call("login", { id: ph, password: "غلط" }, { origin: URL_, "x-real-ip": "7.7.7.7" });
  const r = await owner.call("login", { id: ph, password: PASS }, { origin: URL_, "x-real-ip": "6.6.6.6" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  await db.execute(sql`delete from rate_limits`);
});
test("طلب بحجم كبير: مرفوض قبل ما ينقرأ كله، والحجم العادي يمشي", async () => {
  const big = "a".repeat(9e6);
  assert.equal((await visitor.call("login", { id: "0500000009", password: "x", big })).status, 413);
  assert.equal((await visitor.call("bankImport", { b64: big })).status, 401);
  // الصور وتجربة الكود: للي عنده صلاحية البنك أو الكويزات بس
  const st = new Client();
  await st.login(rnd());
  assert.equal((await st.call("picUp", { b64: "iVBORw0KGgo=" })).status, 403);
  assert.equal((await st.call("picUp", { b64: "a".repeat(5_900_000) })).status, 403, "حجم مسموح");
  const hook = await fetch(`${URL_}/api/payments/mock`, { method: "POST", body: big });
  assert.equal(hook.status, 413);
  assert.notEqual((await admin.call("bankImport", { courseId: c2.id, b64: big, save: false })).status, 413);
});
