/**
 * الدفع: صفحة دفع مستضافة عند ستريم أو Moyasar (مدى وApple Pay والبطاقات)، فما تمر بيانات البطاقة على موقعنا.
 * المادة تنفتح فقط بعد ما نتأكد من الدفع من خادم البوابة مباشرة، مو من رجوع المتصفح.
 */
import { and, eq, sql } from "drizzle-orm";
import {
  coupons,
  courses,
  db,
  enrollments,
  groups,
  orders,
  paymentEvents,
  refunds,
  terms,
  users,
  type Tx,
} from "@/db";
import { bad } from "./api";
import { audit } from "./audit";
import { hmac, safeEqual } from "./crypto";
import { env, need, siteUrl } from "./env";
import { fdate, sarText } from "./fmt";
import { activate, enroll, groupPaid } from "./groups";
import { notify, sendEmail } from "./messaging";
import { closeLink, streamLink, streamPaid, streamRefund } from "./stream";

export type Order = typeof orders.$inferSelect;
type MInvoice = {
  id: string;
  url: string;
  status: string;
  amount: number;
  currency: string;
  payments?: { id: string; status: string; source?: { type?: string; company?: string } }[];
};

const moyasar = async <T>(method: string, path: string, body?: object): Promise<T> => {
  const r = await fetch(`https://api.moyasar.com/v1${path}`, {
    method,
    headers: {
      authorization: `Basic ${Buffer.from(need("MOYASAR_SECRET_KEY") + ":").toString("base64")}`,
      "content-type": "application/json",
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Moyasar ${method} ${path}: ${r.status} ${j.message ?? ""}`);
  return j as T;
};

export async function createCheckout(o: Order, title: string): Promise<string> {
  const result = `${siteUrl()}/checkout/result?order=${o.id}`;
  if (env.payment() === "mock") {
    await db
      .update(orders)
      .set({ providerRef: `mock_${o.id}` })
      .where(eq(orders.id, o.id));
    return `/pay/mock?order=${o.id}`;
  }
  if (env.payment() === "stream") {
    const [user] = await db
      .select({ id: users.id, name: users.name, phone: users.phone, email: users.email })
      .from(users)
      .where(eq(users.id, o.userId));
    // ستريم يضيف خاناته على رابط الرجوع، فالروابط بدون «?»
    const back = `${siteUrl()}/checkout/return`;
    const l = await streamLink({
      id: o.id,
      number: o.number,
      total: o.total,
      course: title,
      user,
      ok: `${back}/ok/${o.id}`,
      back: `${back}/no/${o.id}`,
    });
    await db.update(orders).set({ providerRef: l.id }).where(eq(orders.id, o.id));
    return l.url;
  }
  const inv = await moyasar<MInvoice>("POST", "/invoices", {
    amount: o.total,
    currency: "SAR",
    description: `${title} — طلب ${o.number}`,
    callback_url: `${siteUrl()}/api/payments/moyasar?order=${o.id}&t=${hmac(o.id, "pay-callback")}`,
    success_url: result,
    back_url: `${result}&back=1`,
    expired_at: new Date(Date.now() + 3600e3).toISOString(),
    metadata: { order_id: o.id },
  });
  await db.update(orders).set({ providerRef: inv.id }).where(eq(orders.id, o.id));
  return inv.url;
}
export const validCallback = (orderId: string, t: string) => safeEqual(t, hmac(orderId, "pay-callback"));

const METHOD: Record<string, string> = {
  mada: "مدى",
  visa: "فيزا",
  mastercard: "ماستركارد",
  master: "ماستركارد",
  amex: "أمريكان إكسبريس",
};

/** بوابة حقيقية، مو تجربة ولا كوبون كامل */
export const realPay = (provider: string) => provider === "stream" || provider === "moyasar";
/** طلب تركه الطالب وبدأ غيره: نقفل صفحة دفعه القديمة عشان ما يدفع مرتين */
export const dropCheckout = async (o: Pick<Order, "provider" | "providerRef">) => {
  if (o.provider === "stream" && o.providerRef) await closeLink(o.providerRef).catch(console.error);
};
/** يسأل البوابة عن حالة الطلب ويعتمد الدفع إذا كان المبلغ والعملة مطابقين */
export async function reconcile(orderId: string): Promise<Order | null> {
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!o || o.status === "paid" || o.status === "refunded" || !realPay(o.provider) || !o.providerRef)
    return o ?? null;
  const fail = () =>
    db
      .update(orders)
      .set({ status: "failed" })
      .where(and(eq(orders.id, o.id), eq(orders.status, "pending")));
  if (o.provider === "stream") {
    const r = await streamPaid(o.providerRef, o.total);
    if (r.state === "paid") await settle(o.id, r.ref, r.method);
    else if (r.state === "mismatch") console.error("مبلغ الدفع ما يطابق الطلب", o.id, o.total);
    // الرابط ينتهي بعد ساعة، ونعطيه 10 دقايق زيادة للي دفع في آخر لحظة
    else if (r.state === "failed" || Date.now() - +o.createdAt > 70 * 60e3) await fail();
    return (await db.select().from(orders).where(eq(orders.id, orderId)))[0];
  }
  const inv = await moyasar<MInvoice>("GET", `/invoices/${o.providerRef}`);
  const paid = inv.payments?.find((p) => p.status === "paid" || p.status === "captured");
  if (inv.status === "paid" && inv.amount === o.total && inv.currency === "SAR") {
    const src = paid?.source;
    const brand = METHOD[src?.company?.toLowerCase() ?? ""] ?? "بطاقة";
    await settle(o.id, paid?.id ?? null, src?.type === "applepay" ? `Apple Pay (${brand})` : brand);
  } else if (inv.status === "paid") console.error("مبلغ الدفع ما يطابق الطلب", o.id, inv.amount, o.total);
  else if (["failed", "expired", "canceled", "voided"].includes(inv.status)) await fail();
  return (await db.select().from(orders).where(eq(orders.id, orderId)))[0];
}

/** يعتمد الطلب مرة وحدة فقط مهما تكرر الإشعار، ويفتح المادة في نفس العملية */
export async function settle(orderId: string, paymentRef: string | null, method: string) {
  const done = await db.transaction(async (tx) => {
    const [o] = await tx
      .update(orders)
      .set({ status: "paid", paidAt: new Date(), paymentRef, method })
      .where(and(eq(orders.id, orderId), sql`${orders.status} in ('pending','failed')`))
      .returning();
    if (!o) return null;
    const [term] = await tx.select().from(terms).where(eq(terms.id, o.termId));
    // طلب ضمن مجموعة: تنفتح المادة إذا المجموعة متفعلة، أو إذا هذا الدفع كمّلها
    let wait: { paid: number; min: number; code: string } | null = null,
      others: string[] = [];
    if (o.groupId) {
      const [g] = await tx.select().from(groups).where(eq(groups.id, o.groupId)).for("update"),
        paid = await groupPaid(tx, g.id);
      if (g.activatedAt) await enroll(tx, o, term.endsOn);
      else if (paid >= g.min) others = (await activate(tx, g.id)).filter((x) => x !== o.userId);
      else wait = { paid, min: g.min, code: g.code };
    } else await enroll(tx, o, term.endsOn);
    const [c] = await tx.select().from(courses).where(eq(courses.id, o.courseId));
    const [u] = await tx.select().from(users).where(eq(users.id, o.userId));
    return { o, c, u, term, wait, others };
  });
  if (!done) return;
  const { o, c, u, term, wait, others } = done;
  if (wait) {
    await notify(
      [o.userId],
      "reply",
      `وصلنا دفعك في مجموعة ${c.name}. دفع ${wait.paid} من ${wait.min}، وتنفتح لكم المادة أول ما تكتمل`,
      `/group/${wait.code}`,
    ).catch(console.error);
    if (u.email)
      await sendEmail(
        u.email,
        `وصلنا دفعك — مجموعة ${c.name}`,
        `وصلنا دفعك ${sarText(o.total)}.\nتنفتح لكم المادة أول ما تكتمل المجموعة. دفع ${wait.paid} من ${wait.min}.`,
        { label: "افتح المجموعة", path: `/group/${wait.code}` },
      ).catch(console.error);
    return;
  }
  if (others.length)
    await notify(
      others,
      "reply",
      `اكتملت مجموعتكم وانفتحت لكم ${c.name} حتى ${fdate(term.endsOn)}`,
      `/courses/${c.slug}`,
    ).catch(console.error);
  await notify(
    [o.userId],
    "reply",
    `تم تفعيل اشتراكك في ${c.name} حتى ${fdate(term.endsOn)}`,
    `/courses/${c.slug}`,
  ).catch(console.error);
  if (u.email)
    await sendEmail(
      u.email,
      `فاتورتك من ديتيلز — ${c.name}`,
      `وصلنا دفعك ${sarText(o.total)} وانفتحت لك ${c.name} حتى ${fdate(term.endsOn)}.\nرقم الفاتورة: ${o.number}`,
      { label: "عرض الفاتورة", path: `/invoice/${o.id}` },
    ).catch(console.error);
}

export async function recordEvent(provider: string, eventId: string, type: string, orderId: string | null) {
  await db.insert(paymentEvents).values({ provider, eventId, type, orderId }).onConflictDoNothing();
}

/** رجع المبلغ كامل عند Moyasar؟ */
export async function moyasarRefunded(ref: string) {
  const p = await moyasar<{ amount: number; refunded?: number }>("GET", `/payments/${ref}`);
  return p.amount > 0 && (p.refunded ?? 0) >= p.amount;
}

/** استرداد كامل من البوابة ثم سحب الصلاحية */
export async function refundOrder(
  orderId: string,
  reason: string,
  by: { id: string; name: string | null; role: string },
) {
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!o || o.status !== "paid") throw bad("الطلب مو مدفوع أو مسترد من قبل");
  // نحجز السطر أولًا (unique على order_id) عشان ما ينرسل استردادان بنفس الوقت
  const [r] = await db
    .insert(refunds)
    .values({ orderId, amount: o.total, reason, createdBy: by.id })
    .onConflictDoNothing()
    .returning();
  if (!r) throw bad("فيه استرداد مسجّل لهذا الطلب");
  if (realPay(o.provider) && o.total > 0) {
    try {
      if (!o.paymentRef) throw new Error("no payment id");
      if (o.provider === "stream") await streamRefund(o.paymentRef, reason);
      else await moyasar("POST", `/payments/${o.paymentRef}/refund`, { amount: o.total });
    } catch (e) {
      console.error(e);
      await db.delete(refunds).where(eq(refunds.id, r.id));
      throw bad("رفضت بوابة الدفع الاسترداد. راجع لوحة البوابة وحاول مرة ثانية.");
    }
  }
  await applyRefund(o, by);
}
export async function applyRefund(o: Order, by: { id: string; name: string | null; role: string } | null) {
  const done = await db.transaction(async (tx) => {
    const [x] = await tx
      .update(orders)
      .set({ status: "refunded" })
      .where(and(eq(orders.id, o.id), eq(orders.status, "paid")))
      .returning();
    if (!x) return false;
    await tx.update(enrollments).set({ revokedAt: new Date() }).where(eq(enrollments.orderId, o.id));
    await audit(by, "سجّل استردادًا", `طلب ${o.number} — ${sarText(o.total)}`, tx);
    return true;
  });
  if (!done) return;
  const [c] = await db.select({ name: courses.name }).from(courses).where(eq(courses.id, o.courseId));
  await notify(
    [o.userId],
    "refund",
    `تم استرداد ${sarText(o.total)} عن ${c?.name ?? "المادة"}، وانقفلت المادة`,
    `/invoice/${o.id}`,
  ).catch(console.error);
}

/** يرجع الكوبون إذا كان صالح الآن. المادة تنفحص في couponFits. tx: يحجز سطره عشان ما ياخذ آخر استخدام اثنين بنفس اللحظة */
export const couponFits = (k: { courseIds: string[] }, courseId: string) =>
  !k.courseIds.length || k.courseIds.includes(courseId);
export async function findCoupon(code: string, day: string, tx?: Tx) {
  const q = (tx ?? db).select().from(coupons).where(eq(coupons.code, code.trim().toUpperCase()));
  const [c] = await (tx ? q.for("update") : q);
  if (!c || !c.active || c.expiresOn < day) return null;
  const [{ n }] = await (tx ?? db).execute<{ n: number }>(
    sql`select count(*)::int as n from orders where coupon_id = ${c.id} and (status in ('paid','refunded') or (status = 'pending' and created_at > now() - interval '1 hour'))`,
  );
  return n < c.maxUses ? c : null;
}
export const discountOf = (price: number, c: { type: string; value: number }) =>
  Math.min(price, c.type === "pct" ? Math.round((price * c.value) / 100) : c.value);
