import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, otpCodes, users } from "@/db";
import { ApiError, bad } from "@/lib/api";
import { clientInfo, deviceToEvict, endSession, startSession } from "@/lib/auth";
import { hmac, otpCode, safeEqual, sign, verify } from "@/lib/crypto";
import { sendEmail, sendSms } from "@/lib/messaging";
import { hit, limit } from "@/lib/ratelimit";
import { action } from "./define";

const OTP_MIN = 5, LOCK_MIN = 10, MAX_TRIES = 3;

export const phone = z.string().transform((s) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[\s-]/g, "").replace(/^(\+?966|00966)/, "0").replace(/^5/, "05"))
  .pipe(z.string().regex(/^05\d{8}$/, "اكتب رقم جوال سعودي صحيح يبدأ بـ 05"));
export const email = z.string().trim().toLowerCase().pipe(z.email("اكتب بريدًا صحيحًا").max(200));
const target = z.discriminatedUnion("via", [z.object({ via: z.literal("phone"), value: phone }), z.object({ via: z.literal("email"), value: email })]);

const locked = (left: number) => new ApiError(429, `تجاوزت عدد المحاولات. حاول بعد ${Math.max(1, Math.ceil(left / 60))} دقائق.`, { locked: true });

async function lockLeft(t: string) {
  const [r] = await db.execute<{ left: number }>(sql`select ceil(extract(epoch from reset_at - now()))::int as left from rate_limits where key = ${"otp-lock:" + t} and reset_at > now()`);
  return r?.left ?? 0;
}

export const send = action("any", target, async ({ via, value }) => {
  const left = await lockLeft(value);
  if (left) throw locked(left);
  const { ip } = await clientInfo();
  await limit(`otp-gap:${value}`, 1, 45, "أرسلنا لك رمزًا قبل شوي. انتظر دقيقة وحاول مرة ثانية.");
  await limit(`otp-target:${value}`, 5, 3600, "وصلت حد الرسائل لهذا الرقم. حاول بعد ساعة.");
  await limit(`otp-ip:${ip}`, 30, 3600);
  const code = otpCode();
  await db.update(otpCodes).set({ consumedAt: new Date() }).where(and(eq(otpCodes.target, value), isNull(otpCodes.consumedAt)));
  await db.insert(otpCodes).values({ target: value, codeHash: hmac(`${value}:${code}`, "otp"), expiresAt: new Date(Date.now() + OTP_MIN * 60e3) });
  const msg = `رمز الدخول إلى ديتيلز: ${code}\nصالح ${OTP_MIN} دقائق. لا تعطيه لأحد.`;
  try {
    await (via === "phone" ? sendSms(value, msg) : sendEmail(value, "رمز الدخول إلى ديتيلز", msg));
  } catch (e) {
    console.error(e);
    throw new ApiError(502, "تعذّر إرسال الرمز الآن. جرّب بعد دقيقة أو استخدم الطريقة الثانية.");
  }
  return { sent: true };
});

async function checkOtp(value: string, code: string) {
  const left = await lockLeft(value);
  if (left) throw locked(left);
  const [o] = await db.select().from(otpCodes).where(and(eq(otpCodes.target, value), isNull(otpCodes.consumedAt), gt(otpCodes.expiresAt, new Date()))).orderBy(desc(otpCodes.createdAt)).limit(1);
  if (!o) throw bad("انتهت صلاحية الرمز. اطلب رمزًا جديدًا.", { expired: true });
  // نحجز المحاولة قبل المقارنة عشان الطلبات المتزامنة ما تتجاوز الحد
  const [t] = await db.update(otpCodes).set({ attempts: sql`${otpCodes.attempts} + 1` }).where(and(eq(otpCodes.id, o.id), sql`${otpCodes.attempts} < ${MAX_TRIES}`)).returning({ n: otpCodes.attempts });
  const ok = t && safeEqual(o.codeHash, hmac(`${value}:${code}`, "otp"));
  if (!ok) {
    if (!t || t.n >= MAX_TRIES) {
      await db.update(otpCodes).set({ consumedAt: new Date() }).where(eq(otpCodes.id, o.id));
      await hit(`otp-lock:${value}`, 1, LOCK_MIN * 60);
      throw locked(LOCK_MIN * 60);
    }
    throw bad(`الرمز غير صحيح. باقي لك ${MAX_TRIES - t.n === 1 ? "محاولة واحدة" : "محاولتان"}.`);
  }
  const [used] = await db.update(otpCodes).set({ consumedAt: new Date() }).where(and(eq(otpCodes.id, o.id), isNull(otpCodes.consumedAt))).returning();
  if (!used) throw bad("انتهت صلاحية الرمز. اطلب رمزًا جديدًا.", { expired: true });
}
const codeIn = z.string().regex(/^\d{4}$/, "الرمز 4 أرقام");

export const verifyOtp = action("any", z.object({ to: target, code: codeIn }), async ({ to: { via, value }, code }) => {
  await checkOtp(value, code);
  const col = via === "phone" ? users.phone : users.email;
  await db.insert(users).values(via === "phone" ? { phone: value } : { email: value }).onConflictDoNothing();
  const [u] = await db.select().from(users).where(eq(col, value));
  if (u.suspendedAt) throw new ApiError(403, "حسابك موقوف. تواصل معنا لمعرفة السبب.");
  const old = await deviceToEvict(u.id);
  if (old) return { confirm: { device: old.name, ticket: sign({ u: u.id }, "device-confirm", 300) } };
  await startSession(u.id);
  return { ok: true, role: u.role, needsName: !u.name };
});

export const confirmDevice = action("any", z.object({ ticket: z.string() }), async ({ ticket }) => {
  const t = verify<{ u: string }>(ticket, "device-confirm");
  if (!t) throw bad("انتهت المهلة. سجّل دخولك من جديد.", { expired: true });
  await limit(`device-ticket:${hmac(ticket, "once")}`, 1, 600, "استخدمت هذا التأكيد من قبل. سجّل دخولك من جديد.");
  const [u] = await db.select().from(users).where(eq(users.id, t.u));
  if (!u || u.suspendedAt || u.deletedAt) throw new ApiError(403, "الحساب غير متاح");
  await startSession(u.id);
  return { ok: true, role: u.role, needsName: !u.name };
});

/** ربط جوال أو بريد بالحساب بعد إثبات ملكيته برمز */
export const linkContact = action("user", z.object({ to: target, code: codeIn }), async ({ to: { via, value }, code }, user) => {
  await checkOtp(value, code);
  const col = via === "phone" ? users.phone : users.email;
  const [taken] = await db.select({ id: users.id }).from(users).where(eq(col, value));
  if (taken && taken.id !== user.id) throw bad("مستخدم في حساب ثاني. تواصل معنا لدمج الحسابين.");
  await db.update(users).set(via === "phone" ? { phone: value } : { email: value }).where(eq(users.id, user.id));
  return { ok: true };
});

export const logout = action("any", z.object({}), async () => { await endSession(); return { ok: true }; });
