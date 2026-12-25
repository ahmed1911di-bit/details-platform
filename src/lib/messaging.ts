import { sendNotification } from "web-push";
import { eq, inArray } from "drizzle-orm";
import { db, notifications, pushSubscriptions, users, enrollments } from "@/db";
import { and, gte, isNull } from "drizzle-orm";
import { env, need, siteUrl } from "./env";
import { esc } from "./java";
import { today } from "./fmt";

export async function sendSms(phone: string, body: string) {
  if (env.sms() === "console") return void console.info(`[sms → ${phone}] ${body}`);
  const r = await fetch("https://api.taqnyat.sa/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${need("TAQNYAT_TOKEN")}` },
    body: JSON.stringify({ recipients: [phone.replace(/^0/, "966")], body, sender: need("TAQNYAT_SENDER") }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`Taqnyat ${r.status}`);
}

export async function sendEmail(
  to: string,
  subject: string,
  text: string,
  cta?: { label: string; path: string },
) {
  if (env.email() === "console") return void console.info(`[email → ${to}] ${subject}: ${text}`);
  const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:16px;line-height:1.8;color:#0b1020;max-width:520px;margin:auto;padding:24px">
<p style="font-weight:700;color:#067a52">ديتيلز</p>${text
    .split("\n")
    .map((l) => `<p>${esc(l)}</p>`)
    .join("")}
${cta ? `<p><a href="${siteUrl()}${cta.path}" style="display:inline-block;background:#0ea672;color:#0b1020;padding:12px 22px;border-radius:12px;text-decoration:none;font-weight:700">${esc(cta.label)}</a></p>` : ""}</div>`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${need("RESEND_API_KEY")}` },
    body: JSON.stringify({ from: need("EMAIL_FROM"), to: [to], subject, html, text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}`);
}

/** answer: جواب سؤال. refund: استرداد. reply: باقي اللي يخص حسابه، وتوصل كلها مهما كانت إعداداته */
type NType = "content" | "ann" | "expiry" | "reply" | "answer" | "refund";
const prefCol = { content: users.notifyContent, ann: users.notifyAnn, expiry: users.notifyExpiry } as const;

/** إشعار داخل الموقع + إشعار متصفح لمن فعّله، مع احترام إعدادات الطالب */
export async function notify(userIds: string[], type: NType, text: string, link: string) {
  if (!userIds.length) return 0;
  const pref = type in prefCol ? eq(prefCol[type as keyof typeof prefCol], true) : undefined;
  const ok = (
    await db
      .select({ id: users.id })
      .from(users)
      .where(and(inArray(users.id, userIds), isNull(users.deletedAt), pref))
  ).map((u) => u.id);
  for (let i = 0; i < ok.length; i += 500)
    await db
      .insert(notifications)
      .values(ok.slice(i, i + 500).map((userId) => ({ userId, type, text, link })));
  await push(ok, text, link);
  return ok.length;
}

async function push(userIds: string[], text: string, link: string) {
  const pub = env.get("VAPID_PUBLIC_KEY"),
    priv = env.get("VAPID_PRIVATE_KEY");
  if (!pub || !priv || !userIds.length) return;
  const vapidDetails = { subject: env.get("VAPID_SUBJECT", siteUrl()), publicKey: pub, privateKey: priv };
  const subs = await db.select().from(pushSubscriptions).where(inArray(pushSubscriptions.userId, userIds));
  await Promise.allSettled(
    subs.map(async (s) => {
      try {
        await sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title: "ديتيلز", body: text, url: link }),
          { timeout: 5000, vapidDetails },
        );
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410)
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, s.endpoint));
      }
    }),
  );
}

/** المشتركون الحاليون في مادة، أو كل الطلاب إذا ما انحددت مادة */
export async function audience(courseId: string | null) {
  if (!courseId)
    return (
      await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, "student"), isNull(users.deletedAt)))
    ).map((u) => u.id);
  return (
    await db
      .select({ id: enrollments.userId })
      .from(enrollments)
      .where(
        and(
          eq(enrollments.courseId, courseId),
          isNull(enrollments.revokedAt),
          gte(enrollments.expiresOn, today()),
        ),
      )
  ).map((e) => e.id);
}
