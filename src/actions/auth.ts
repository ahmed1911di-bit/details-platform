import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, otpCodes, passwords, rateLimits, users } from "@/db";
import { ApiError, bad } from "@/lib/api";
import {
  clientInfo,
  dropOtherSessions,
  endSession,
  knownDevice,
  deviceToEvict,
  revokeAllDevices,
  startSession,
} from "@/lib/auth";
import { hmac, otpCode, safeEqual, sha, sign, verify } from "@/lib/crypto";
import { isDemoPhone } from "@/lib/env";
import { sendEmail, sendSms } from "@/lib/messaging";
import { checkPassword, hashPassword, weakPassword } from "@/lib/password";
import { hit, limit } from "@/lib/ratelimit";
import { action } from "./define";

const OTP_MIN = 5,
  LOCK_MIN = 10,
  MAX_TRIES = 3,
  GAP = 45,
  PASS_TRIES = 5;

export const phone = z
  .string()
  .transform((s) =>
    s
      .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
      .replace(/[\s-]/g, "")
      .replace(/^(\+?966|00966)/, "0")
      .replace(/^5/, "05"),
  )
  .pipe(z.string().regex(/^05\d{8}$/, "اكتب رقم جوال سعودي صحيح يبدأ بـ 05"));
export const email = z.string().trim().toLowerCase().pipe(z.email("اكتب بريدًا صحيحًا").max(200));
const target = z.discriminatedUnion("via", [
  z.object({ via: z.literal("phone"), value: phone }),
  z.object({ via: z.literal("email"), value: email }),
]);
/** جوال أو بريد في خانة واحدة */
const identity = z
  .string()
  .trim()
  .min(1, "اكتب جوالك أو بريدك")
  .max(200)
  .transform((s) => (s.includes("@") ? { via: "email", value: s } : { via: "phone", value: s }))
  .pipe(target);
const pass = z.string().min(1, "اكتب كلمة المرور").max(200, "كلمة المرور طويلة جدًا");
const codeIn = z.string().regex(/^\d{4}$/, "الرمز 4 أرقام");
type Via = "phone" | "email";
type Row = typeof users.$inferSelect;

/* ---------- الرموز ---------- */
/** كل رمز مربوط بغرضه: رمز التسجيل ما ينفع لتغيير كلمة المرور */
type Purpose = "register" | "login" | "reset" | "link";
const LABEL: Record<Purpose, string> = {
  register: "رمز إنشاء حسابك في ديتيلز",
  login: "رمز الدخول من جهاز جديد في ديتيلز",
  reset: "رمز تغيير كلمة المرور في ديتيلز",
  link: "رمز التحقق من ديتيلز",
};
const codeHash = (p: Purpose, value: string, code: string) => hmac(`${p}:${value}:${code}`, "otp");
const locked = (left: number) =>
  new ApiError(429, `تجاوزت عدد المحاولات. حاول بعد ${Math.max(1, Math.ceil(left / 60))} دقائق.`, {
    locked: true,
  });

async function lockLeft(key: string) {
  const [r] = await db.execute<{ left: number }>(
    sql`select ceil(extract(epoch from reset_at - now()))::int as left from rate_limits where key = ${key} and reset_at > now()`,
  );
  return r?.left ?? 0;
}

/** deliver=false: نفس الخطوات بدون إرسال، عشان الرد ما يكشف إذا الحساب موجود */
async function sendCode(purpose: Purpose, via: Via, value: string, deliver = true) {
  const left = await lockLeft(`otp-lock:${value}`);
  if (left) throw locked(left);
  const { ip } = await clientInfo();
  await limit(`otp-gap:${purpose}:${value}`, 1, GAP, "أرسلنا لك رمزًا قبل شوي. انتظر دقيقة وحاول مرة ثانية.");
  await limit(`otp-target:${value}`, 5, 3600, "وصلت حد الرسائل. حاول بعد ساعة.");
  await limit(`otp-day:${value}`, 10, 86400, "وصلت حد الرسائل اليوم. حاول بكرة أو تواصل معنا.");
  await limit(`otp-ip:${ip}`, 30, 3600);
  const code = otpCode();
  await db
    .update(otpCodes)
    .set({ consumedAt: new Date() })
    .where(and(eq(otpCodes.target, value), isNull(otpCodes.consumedAt)));
  await db.insert(otpCodes).values({
    target: value,
    codeHash: codeHash(purpose, value, code),
    expiresAt: new Date(Date.now() + OTP_MIN * 60e3),
  });
  if (!deliver) return;
  // حسابات الإدارة ما يطلع رمزها على الشاشة أبدًا
  if (via === "phone" && isDemoPhone(value) && ((await by(via, value))?.role ?? "student") === "student")
    return code;
  const msg = `${LABEL[purpose]}: ${code}\nصالح ${OTP_MIN} دقائق. لا تعطيه لأحد.`;
  try {
    await (via === "phone" ? sendSms(value, msg) : sendEmail(value, LABEL[purpose], msg));
  } catch (e) {
    console.error(e);
    throw new ApiError(502, "تعذّر إرسال الرمز الآن. جرّب بعد دقيقة.");
  }
}

async function checkOtp(purpose: Purpose, value: string, code: string) {
  const left = await lockLeft(`otp-lock:${value}`);
  if (left) throw locked(left);
  const [o] = await db
    .select()
    .from(otpCodes)
    .where(and(eq(otpCodes.target, value), isNull(otpCodes.consumedAt), gt(otpCodes.expiresAt, new Date())))
    .orderBy(desc(otpCodes.createdAt))
    .limit(1);
  if (!o) throw bad("انتهت صلاحية الرمز. اطلب رمزًا جديدًا.", { expired: true });
  // نحجز المحاولة قبل المقارنة عشان الطلبات المتزامنة ما تتجاوز الحد
  const [t] = await db
    .update(otpCodes)
    .set({ attempts: sql`${otpCodes.attempts} + 1` })
    .where(and(eq(otpCodes.id, o.id), sql`${otpCodes.attempts} < ${MAX_TRIES}`))
    .returning({ n: otpCodes.attempts });
  const ok = t && safeEqual(o.codeHash, codeHash(purpose, value, code));
  if (!ok) {
    if (!t || t.n >= MAX_TRIES) {
      await db.update(otpCodes).set({ consumedAt: new Date() }).where(eq(otpCodes.id, o.id));
      await hit(`otp-lock:${value}`, 1, LOCK_MIN * 60);
      throw locked(LOCK_MIN * 60);
    }
    throw bad(`الرمز غير صحيح. باقي لك ${MAX_TRIES - t.n === 1 ? "محاولة واحدة" : "محاولتان"}.`);
  }
  const [used] = await db
    .update(otpCodes)
    .set({ consumedAt: new Date() })
    .where(and(eq(otpCodes.id, o.id), isNull(otpCodes.consumedAt)))
    .returning();
  if (!used) throw bad("انتهت صلاحية الرمز. اطلب رمزًا جديدًا.", { expired: true });
}

/* ---------- أدوات الحساب ---------- */
const by = async (via: Via, value: string): Promise<Row | undefined> =>
  (
    await db
      .select()
      .from(users)
      .where(eq(via === "phone" ? users.phone : users.email, value))
  )[0];
const hashOf = async (userId: string) =>
  (await db.select().from(passwords).where(eq(passwords.userId, userId)))[0]?.hash;
const savePassword = (userId: string, hash: string, tx: Pick<typeof db, "insert"> = db) =>
  tx
    .insert(passwords)
    .values({ userId, hash })
    .onConflictDoUpdate({ target: passwords.userId, set: { hash, updatedAt: new Date() } });
const stamp = (hash?: string) => sha(hash ?? "none").slice(0, 16);
const strong = (pw: string) => {
  const w = weakPassword(pw);
  if (w) throw bad(w);
};
const active = (u: Row) => {
  if (u.suspendedAt) throw new ApiError(403, "حسابك موقوف. تواصل معنا لمعرفة السبب.");
};

/** آخر خطوة في كل دخول: تنبيه الجهاز الثالث، ثم فتح الجلسة */
async function enter(u: Row) {
  active(u);
  const old = await deviceToEvict(u.id);
  if (old) return { confirm: { device: old.name, ticket: sign({ u: u.id }, "device-confirm", 300) } };
  await startSession(u.id);
  return { ok: true, role: u.role, needsName: !u.name };
}

/* ---------- إنشاء حساب ---------- */
const signup = z.object({
  name: z.string().trim().min(2, "اكتب اسمك").max(80),
  email,
  phone,
  password: pass,
});
async function canRegister(d: z.infer<typeof signup>) {
  strong(d.password);
  const [p, e] = await Promise.all([by("phone", d.phone), by("email", d.email)]);
  if (p && (await hashOf(p.id)))
    throw new ApiError(409, "هذا الجوال عنده حساب. سجّل دخولك، أو غيّر كلمة المرور إذا نسيتها.", {
      exists: true,
    });
  if (e && e.id !== p?.id)
    throw new ApiError(409, "هذا البريد مستخدم في حساب ثاني. استخدم بريدًا غيره أو سجّل دخولك.");
  return p;
}
export const registerSend = action("any", signup, async (d) => {
  await limit(`register-ip:${(await clientInfo()).ip}`, 40, 3600);
  await canRegister(d);
  return { sent: true, demo: await sendCode("register", "phone", d.phone) };
});
export const register = action("any", signup.extend({ code: codeIn }), async ({ code, ...d }) => {
  await canRegister(d);
  await checkOtp("register", d.phone, code);
  const old = await canRegister(d),
    hash = await hashPassword(d.password);
  if (old) active(old);
  try {
    // حساب قديم بدون كلمة مرور (أو أضافه المدير): صاحب الجوال يكمّله
    const id = await db.transaction(async (tx) => {
      const vals = {
        name: d.name,
        email: d.email,
        emailVerifiedAt: old?.email === d.email ? old.emailVerifiedAt : null,
      };
      const [u] = old
        ? await tx.update(users).set(vals).where(eq(users.id, old.id)).returning()
        : await tx
            .insert(users)
            .values({ ...vals, phone: d.phone })
            .returning();
      await tx.insert(passwords).values({ userId: u.id, hash });
      return u.id;
    });
    return enter((await db.select().from(users).where(eq(users.id, id)))[0]);
  } catch (e) {
    const x = e as { code?: string; cause?: { code?: string } };
    if (x.code === "23505" || x.cause?.code === "23505")
      throw new ApiError(409, "الجوال أو البريد مستخدم في حساب ثاني.");
    throw e;
  }
});

/* ---------- الدخول ---------- */
const mask = (via: Via, v: string) =>
  via === "phone" ? `05••••••${v.slice(-2)}` : v.replace(/^(.{1,2}).*(@.*)$/, "$1•••$2");
/** وين نرسل رمز الجهاز الجديد: الجوال أول، والبريد المؤكد بديل */
const channels = (u: Row) =>
  (
    [
      ["phone", u.phone],
      ["email", u.emailVerifiedAt || !u.phone ? u.email : null],
    ] as [Via, string | null][]
  ).filter((x): x is [Via, string] => !!x[1]);

export const login = action(
  "any",
  z.object({ id: identity, password: pass }),
  async ({ id: { via, value }, password }) => {
    const { ip } = await clientInfo(),
      near = `login:${value}:${ip}`,
      all = `login-all:${value}`,
      net = `login-ip:${ip}`;
    // نعد المحاولة قبل المقارنة، ونرجّعها إذا كانت صحيحة
    // الجهاز المقفل ما تنعد محاولاته على الحساب كله، عشان ما يقفله أحد على صاحبه
    for (const [key, max, sec] of [
      [near, PASS_TRIES, LOCK_MIN * 60],
      [net, 150, 3600],
      [all, 50, 3600],
    ] as const) {
      const r = await hit(key, max, sec);
      if (!r.ok) throw locked(r.left);
    }
    const u = await by(via, value),
      hash = u && (await hashOf(u.id));
    if (!(await checkPassword(password, hash)) || !u || !hash)
      throw bad("البيانات غير صحيحة. تأكد من الجوال أو البريد ومن كلمة المرور.");
    await db.delete(rateLimits).where(eq(rateLimits.key, near));
    await db
      .update(rateLimits)
      .set({ count: sql`greatest(${rateLimits.count} - 1, 0)` })
      .where(sql`${rateLimits.key} in (${all}, ${net})`);
    active(u);
    if (await knownDevice(u.id)) return enter(u);
    const [[v, to], other] = channels(u);
    const [recent] = await db
      .select({ id: otpCodes.id })
      .from(otpCodes)
      .where(
        and(
          eq(otpCodes.target, to),
          isNull(otpCodes.consumedAt),
          gt(otpCodes.createdAt, new Date(Date.now() - GAP * 1000)),
        ),
      );
    const demo =
      !recent || !(await lockLeft(`otp-gap:login:${to}`)) ? await sendCode("login", v, to) : undefined;
    return {
      demo,
      code: {
        via: v,
        to: mask(v, to),
        other: other?.[0] ?? null,
        ticket: sign({ u: u.id, k: sha(hash).slice(0, 16) }, "login-code", 900),
      },
    };
  },
);

async function fromTicket(ticket: string, via: Via) {
  const t = verify<{ u: string; k: string }>(ticket, "login-code");
  const [u] = t
    ? await db
        .select()
        .from(users)
        .where(and(eq(users.id, t.u), isNull(users.deletedAt)))
    : [];
  const hash = u && (await hashOf(u.id)),
    to = u && channels(u).find((c) => c[0] === via)?.[1];
  if (!t || !u || !hash || !to || sha(hash).slice(0, 16) !== t.k)
    throw bad("انتهت المهلة. سجّل دخولك من جديد.", { restart: true });
  return { u, to };
}
const step2 = z.object({ ticket: z.string().max(500), via: z.enum(["phone", "email"]) });
export const loginSend = action("any", step2, async ({ ticket, via }) => {
  const { to } = await fromTicket(ticket, via);
  const demo = await sendCode("login", via, to);
  return { to: mask(via, to), demo };
});
export const loginCode = action("any", step2.extend({ code: codeIn }), async ({ ticket, via, code }) => {
  const { u, to } = await fromTicket(ticket, via);
  await checkOtp("login", to, code);
  return enter(u);
});

export const confirmDevice = action("any", z.object({ ticket: z.string() }), async ({ ticket }) => {
  const t = verify<{ u: string }>(ticket, "device-confirm");
  if (!t) throw bad("انتهت المهلة. سجّل دخولك من جديد.", { restart: true });
  await limit(
    `device-ticket:${hmac(ticket, "once")}`,
    1,
    600,
    "استخدمت هذا التأكيد من قبل. سجّل دخولك من جديد.",
  );
  const [u] = await db.select().from(users).where(eq(users.id, t.u));
  if (!u || u.suspendedAt || u.deletedAt) throw new ApiError(403, "الحساب غير متاح");
  await startSession(u.id);
  return { ok: true, role: u.role, needsName: !u.name };
});

/* ---------- كلمة المرور ---------- */
/** نسيت كلمة المرور، أو أول دخول لحساب ما عنده كلمة مرور */
export const forgotSend = action("any", z.object({ id: identity }), async ({ id: { via, value } }) => {
  return { sent: true, demo: await sendCode("reset", via, value, !!(await by(via, value))) };
});
/** الخطوة 2: الرمز لوحده. إذا صح نعطي تذكرة لتعيين كلمة المرور */
export const forgotCheck = action(
  "any",
  z.object({ id: identity, code: codeIn }),
  async ({ id: { via, value }, code }) => {
    await checkOtp("reset", value, code);
    const u = await by(via, value);
    if (!u) throw bad("انتهت صلاحية الرمز. اطلب رمزًا جديدًا.", { expired: true });
    active(u);
    return { ticket: sign({ u: u.id, v: via, k: stamp(await hashOf(u.id)) }, "reset", 900) };
  },
);
/** الخطوة 3: كلمة المرور الجديدة. التذكرة تبطل أول ما تتغير كلمة المرور */
export const forgotSave = action(
  "any",
  z.object({ ticket: z.string().max(500), password: pass }),
  async ({ ticket, password }) => {
    const t = verify<{ u: string; v: Via; k: string }>(ticket, "reset");
    const [u] = t
      ? await db
          .select()
          .from(users)
          .where(and(eq(users.id, t.u), isNull(users.deletedAt)))
      : [];
    if (!t || !u || stamp(await hashOf(u.id)) !== t.k)
      throw bad("انتهت المهلة. اطلب رمزًا جديدًا.", { restart: true });
    active(u);
    strong(password);
    await savePassword(u.id, await hashPassword(password));
    if (t.v === "email")
      await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, u.id));
    for (const v of [u.phone, u.email])
      if (v) await db.delete(rateLimits).where(sql`starts_with(${rateLimits.key}, ${`login:${v}:`})`);
    // اللي عنده كلمة المرور القديمة يطلع من كل الأجهزة
    await revokeAllDevices(u.id);
    return enter(u);
  },
);
export const passwordSave = action(
  "user",
  z.object({ current: z.string().max(200).default(""), password: pass }),
  async ({ current, password }, user) => {
    strong(password);
    const hash = await hashOf(user.id);
    if (hash) {
      await limit(`password:${user.id}`, PASS_TRIES, LOCK_MIN * 60);
      if (!(await checkPassword(current, hash))) throw bad("كلمة المرور الحالية غير صحيحة");
      await db.delete(rateLimits).where(eq(rateLimits.key, `password:${user.id}`));
    }
    await savePassword(user.id, await hashPassword(password));
    await dropOtherSessions(user.id, user.deviceId);
    return { ok: true };
  },
);

/* ---------- الجوال والبريد ---------- */
/** ربط جوال أو بريد بالحساب بعد إثبات ملكيته برمز */
export const linkSend = action("user", target, async ({ via, value }) => {
  await sendCode("link", via, value);
  return { sent: true };
});
export const linkContact = action(
  "user",
  z.object({ to: target, code: codeIn }),
  async ({ to: { via, value }, code }, user) => {
    await checkOtp("link", value, code);
    const taken = await by(via, value);
    if (taken && taken.id !== user.id) throw bad("مستخدم في حساب ثاني. تواصل معنا لدمج الحسابين.");
    await db
      .update(users)
      .set(via === "phone" ? { phone: value } : { email: value, emailVerifiedAt: new Date() })
      .where(eq(users.id, user.id));
    return { ok: true };
  },
);

export const logout = action("any", z.object({}), async () => {
  await endSession();
  return { ok: true };
});
