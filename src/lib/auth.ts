import { count } from "./fmt";
import { and, asc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { db, devices, loginEvents, sessions, staffPermissions, users } from "@/db";
import { hmac, safeEqual, sha, token } from "./crypto";
import { appEnv } from "./env";
import { can, type Perm } from "./perms";

export const MAX_DEVICES = 2;
const SID = "details_sid",
  DID = "details_did";
/** الجلسة تتجدد مع كل استخدام: ما تنتهي إلا بعد 60 يومًا بدون دخول، أو بتسجيل الخروج */
const SESSION_DAYS = 60,
  COOKIE_DAYS = 400;
export type User = typeof users.$inferSelect & {
  perms: string[];
  deviceId: string;
  /** الإدارة تتصفح كأنها طالب مشترك */ preview?: true;
};

const cookieOpts = (days: number) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: appEnv() !== "development",
  path: "/",
  maxAge: days * 86400,
});

/** صاحب الجلسة الحقيقي. لوحة التحكم وعمليات الإدارة تعتمد عليه */
export const realUser = cache(async (): Promise<User | null> => {
  const raw = (await cookies()).get(SID)?.value;
  if (!raw) return null;
  const [row] = await db
    .select({ u: users, deviceId: devices.id })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(devices, eq(devices.id, sessions.deviceId))
    .where(
      and(
        eq(sessions.tokenHash, sha(raw)),
        gt(sessions.expiresAt, sql`now()`),
        isNull(devices.revokedAt),
        isNull(users.suspendedAt),
        isNull(users.deletedAt),
      ),
    );
  if (!row) return null;
  const perms =
    row.u.role === "assistant"
      ? (await db.select().from(staffPermissions).where(eq(staffPermissions.userId, row.u.id))).map(
          (p) => p.perm,
        )
      : [];
  if (!row.u.lastSeenAt || Date.now() - row.u.lastSeenAt.getTime() > 5 * 60e3) {
    await db.update(users).set({ lastSeenAt: new Date() }).where(eq(users.id, row.u.id));
    await db
      .update(devices)
      .set({ lastSeenAt: new Date(), ua: (await headers()).get("user-agent")?.slice(0, 400) })
      .where(eq(devices.id, row.deviceId));
    await db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() + SESSION_DAYS * 864e5) })
      .where(eq(sessions.tokenHash, sha(raw)));
  }
  return { ...row.u, perms, deviceId: row.deviceId };
});
/** بصمة الجلسة الحالية لروابط الفيديو. ما ينعرف منها رمز الدخول */
const tagOf = (raw: string) => hmac(raw, "video-session").slice(0, 22);
export async function sessionTag() {
  const raw = (await cookies()).get(SID)?.value;
  return raw && (await realUser()) ? tagOf(raw) : null;
}
/** كل مقطع من الفيديو طلب لحاله، فنسأل قاعدة البيانات عن الجلسة مرة كل نص دقيقة بس */
const LIVE = new Map<string, { ok: boolean; at: number }>();
const LIVE_MS = 30_000;
/** هل صاحب الطلب هو نفسه صاحب الرابط، وجلسته لسا شغّالة؟ (سجّل خروج أو انشال جهازه = يوقف) */
export async function sessionHolds(tag: string) {
  const raw = (await cookies()).get(SID)?.value;
  if (!raw || !safeEqual(tagOf(raw), tag)) return false;
  const key = sha(raw),
    was = LIVE.get(key);
  if (was && Date.now() - was.at < LIVE_MS) return was.ok;
  const ok = !!(await realUser());
  if (LIVE.size > 5000) LIVE.clear();
  LIVE.set(key, { ok, at: Date.now() });
  return ok;
}
export const PREVIEW = "details_preview";
export type Preview = "member" | "visitor";
/** معاينة كطالب: ما تشتغل إلا لحساب إدارة، وما تعطي أحد صلاحية زيادة */
export const previewMode = cache(async (): Promise<Preview | null> => {
  const v = (await cookies()).get(PREVIEW)?.value;
  return (v === "member" || v === "visitor") && isStaff(await realUser()) ? v : null;
});
/** المستخدم مثل ما يشوفه الموقع: في المعاينة يصير طالب مشترك أو زائر */
export const currentUser = cache(async (): Promise<User | null> => {
  const u = await realUser(),
    m = await previewMode();
  return !m ? u : m === "visitor" ? null : { ...u!, role: "student", perms: [], preview: true };
});
export function isStaff(u: { role: string } | null) {
  return u?.role === "admin" || u?.role === "assistant";
}
export const allowed = (u: User | null, p: Perm) => can(u, p);

/**
 * عنوان الزائر من الوسيط اللي قدام الموقع (TRUST_PROXY في .env.example).
 * ترويسة Cloudflare يقدر أي أحد يكتبها، فما نقراها إلا إذا الموقع فعلًا خلفه. وفي X-Forwarded-For
 * الوسيط يضيف العنوان الحقيقي في الأخير، واللي قبله ممكن يكون مزوّر.
 */
export async function clientInfo() {
  const h = await headers();
  const trust = process.env.TRUST_PROXY ?? "1",
    cf = trust === "cloudflare";
  const ip =
    (trust !== "0" &&
      ((cf && h.get("cf-connecting-ip")) ||
        h.get("x-real-ip") ||
        h.get("x-forwarded-for")?.split(",").at(-1)?.trim())) ||
    "0.0.0.0";
  const rawCity = h.get("x-vercel-ip-city") ?? (cf ? h.get("cf-ipcity") : null);
  let city: string | null = null;
  try {
    city = rawCity ? decodeURIComponent(rawCity).slice(0, 60) : null;
  } catch {
    /* ترويسة تالفة */
  }
  return {
    ip: ip.slice(0, 64),
    city,
    device: deviceName(h.get("user-agent") ?? ""),
    ua: h.get("user-agent")?.slice(0, 400) ?? null,
  };
}
export function deviceName(ua: string) {
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X/.test(ua)
            ? "Mac"
            : /Linux/.test(ua)
              ? "Linux"
              : "جهاز";
  const br = /Edg\//.test(ua)
    ? "Edge"
    : /SamsungBrowser/.test(ua)
      ? "Samsung Internet"
      : /OPR\//.test(ua)
        ? "Opera"
        : /Firefox|FxiOS/.test(ua)
          ? "Firefox"
          : /Chrome|CriOS/.test(ua)
            ? "Chrome"
            : /Safari/.test(ua)
              ? "Safari"
              : "متصفح";
  return `${os} — ${br}`;
}

const activeDevices = (userId: string) =>
  db
    .select()
    .from(devices)
    .where(and(eq(devices.userId, userId), isNull(devices.revokedAt)))
    .orderBy(asc(devices.lastSeenAt));

/** جهاز دخل منه المستخدم قبل وما انشال من حسابه: كلمة المرور تكفي بدون رمز */
export async function knownDevice(userId: string) {
  const key = (await cookies()).get(DID)?.value;
  return !!key && (await activeDevices(userId)).some((d) => d.keyHash === sha(key));
}
export const dropOtherSessions = (userId: string, deviceId: string) =>
  db.delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.deviceId, deviceId)));

/** هل هذا الدخول بيطلّع جهازًا ثانيًا؟ */
export async function deviceToEvict(userId: string) {
  const list = await activeDevices(userId);
  const key = (await cookies()).get(DID)?.value;
  if (key && list.some((d) => d.keyHash === sha(key))) return null;
  return list.length >= MAX_DEVICES ? list[0] : null;
}

export async function startSession(userId: string) {
  const jar = await cookies();
  const info = await clientInfo();
  const key = jar.get(DID)?.value ?? token();
  const raw = token();
  await db.transaction(async (tx) => {
    // قفل صف المستخدم يمنع دخولين متزامنين من تجاوز حد الأجهزة
    await tx.execute(sql`select id from users where id = ${userId} for update`);
    const [dev] = await tx
      .insert(devices)
      .values({ userId, keyHash: sha(key), name: info.device, ua: info.ua, city: info.city })
      .onConflictDoUpdate({
        target: [devices.userId, devices.keyHash],
        set: { name: info.device, ua: info.ua, city: info.city, revokedAt: null, lastSeenAt: new Date() },
      })
      .returning();
    const others = await tx
      .select()
      .from(devices)
      .where(and(eq(devices.userId, userId), isNull(devices.revokedAt), sql`${devices.id} <> ${dev.id}`))
      .orderBy(asc(devices.lastSeenAt));
    for (const d of others.slice(0, Math.max(0, others.length - (MAX_DEVICES - 1)))) {
      await tx.update(devices).set({ revokedAt: new Date() }).where(eq(devices.id, d.id));
      await tx.delete(sessions).where(eq(sessions.deviceId, d.id));
    }
    await tx.delete(sessions).where(eq(sessions.deviceId, dev.id));
    await tx.insert(sessions).values({
      tokenHash: sha(raw),
      userId,
      deviceId: dev.id,
      expiresAt: new Date(Date.now() + SESSION_DAYS * 864e5),
    });
    await tx.insert(loginEvents).values({ userId, deviceId: dev.id, ip: info.ip, city: info.city });
    await detectSharing(userId, tx);
  });
  jar.set(SID, raw, cookieOpts(COOKIE_DAYS));
  jar.set(DID, key, cookieOpts(730));
}

/** نمط مشبوه: 4 أجهزة أو 3 مدن خلال 48 ساعة */
async function detectSharing(userId: string, tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) {
  const [r] = await tx.execute<{ d: number; c: number }>(sql`
    select count(distinct device_id)::int as d, count(distinct city)::int as c
    from login_events where user_id = ${userId} and created_at > now() - interval '48 hours'`);
  const dv = (n: number) => count(n, "جهاز", "جهازين", "أجهزة", "جهازًا"),
    ct = (n: number) => count(n, "مدينة", "مدينتين", "مدن", "مدينة");
  const why =
    r.d >= 4 && r.c >= 3
      ? `${dv(r.d)} من ${ct(r.c)} خلال 48 ساعة`
      : r.d >= 4
        ? `دخول من ${dv(r.d)} خلال 48 ساعة`
        : r.c >= 3
          ? `دخول من ${ct(r.c)} خلال 48 ساعة`
          : null;
  if (why)
    await tx
      .update(users)
      .set({ flagReason: why })
      .where(and(eq(users.id, userId), eq(users.role, "student")));
}

export async function endSession() {
  const jar = await cookies();
  const raw = jar.get(SID)?.value;
  if (raw) await db.delete(sessions).where(eq(sessions.tokenHash, sha(raw)));
  jar.delete(SID);
}
export async function revokeAllDevices(userId: string) {
  await db
    .update(devices)
    .set({ revokedAt: new Date() })
    .where(and(eq(devices.userId, userId), isNull(devices.revokedAt)));
  await db.delete(sessions).where(eq(sessions.userId, userId));
}
