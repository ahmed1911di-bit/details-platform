/**
 * الدفع: صفحة دفع مستضافة عند Moyasar (مدى وApple Pay والبطاقات)، فما تمر بيانات البطاقة على موقعنا.
 * المادة تنفتح فقط بعد ما نتأكد من الدفع من خادم البوابة مباشرة، مو من رجوع المتصفح.
 */
import { and, eq, sql } from "drizzle-orm";
import { coupons, courses, db, enrollments, orders, paymentEvents, refunds, terms, users } from "@/db";
import { bad } from "./api";
import { audit } from "./audit";
import { hmac, safeEqual } from "./crypto";
import { env, need, siteUrl } from "./env";
import { fdate, sar } from "./fmt";
import { notify, sendEmail } from "./messaging";

export type Order = typeof orders.$inferSelect;
type MInvoice = { id: string; url: string; status: string; amount: number; currency: string; payments?: { id: string; status: string; source?: { type?: string; company?: string } }[] };

const moyasar = async <T,>(method: string, path: string, body?: object): Promise<T> => {
  const r = await fetch(`https://api.moyasar.com/v1${path}`, {
    method, headers: { authorization: `Basic ${Buffer.from(need("MOYASAR_SECRET_KEY") + ":").toString("base64")}`, "content-type": "application/json" },
    body: body && JSON.stringify(body), signal: AbortSignal.timeout(20_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Moyasar ${method} ${path}: ${r.status} ${j.message ?? ""}`);
  return j as T;
};

export async function createCheckout(o: Order, title: string): Promise<string> {
  const result = `${siteUrl()}/checkout/result?order=${o.id}`;
  if (env.payment() === "mock") {
    await db.update(orders).set({ providerRef: `mock_${o.id}` }).where(eq(orders.id, o.id));
    return `/pay/mock?order=${o.id}`;
  }
  const inv = await moyasar<MInvoice>("POST", "/invoices", {
    amount: o.total, currency: "SAR", description: `${title} — طلب ${o.number}`,
    callback_url: `${siteUrl()}/api/payments/moyasar?order=${o.id}&t=${hmac(o.id, "pay-callback")}`,
    success_url: result, back_url: `${result}&back=1`,
    expired_at: new Date(Date.now() + 3600e3).toISOString(), metadata: { order_id: o.id },
  });
  await db.update(orders).set({ providerRef: inv.id }).where(eq(orders.id, o.id));
  return inv.url;
}
export const validCallback = (orderId: string, t: string) => safeEqual(t, hmac(orderId, "pay-callback"));

const METHOD: Record<string, string> = { mada: "مدى", visa: "فيزا", mastercard: "ماستركارد", master: "ماستركارد", amex: "أمريكان إكسبريس" };

/** يسأل البوابة عن حالة الطلب ويعتمد الدفع إذا كان المبلغ والعملة مطابقين */
export async function reconcile(orderId: string): Promise<Order | null> {
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!o || o.status === "paid" || o.status === "refunded" || o.provider !== "moyasar" || !o.providerRef) return o ?? null;
  const inv = await moyasar<MInvoice>("GET", `/invoices/${o.providerRef}`);
  const paid = inv.payments?.find((p) => p.status === "paid" || p.status === "captured");
  if (inv.status === "paid" && inv.amount === o.total && inv.currency === "SAR") {
    const src = paid?.source;
    const brand = METHOD[src?.company?.toLowerCase() ?? ""] ?? "بطاقة";
    await settle(o.id, paid?.id ?? null, src?.type === "applepay" ? `Apple Pay (${brand})` : brand);
  } else if (inv.status === "paid") console.error("مبلغ الدفع ما يطابق الطلب", o.id, inv.amount, o.total);
  else if (["failed", "expired", "canceled", "voided"].includes(inv.status)) await db.update(orders).set({ status: "failed" }).where(and(eq(orders.id, o.id), eq(orders.status, "pending")));
  return (await db.select().from(orders).where(eq(orders.id, orderId)))[0];
}

/** يعتمد الطلب مرة وحدة فقط مهما تكرر الإشعار، ويفتح المادة في نفس العملية */
export async function settle(orderId: string, paymentRef: string | null, method: string) {
  const done = await db.transaction(async (tx) => {
    const [o] = await tx.update(orders).set({ status: "paid", paidAt: new Date(), paymentRef, method })
      .where(and(eq(orders.id, orderId), sql`${orders.status} in ('pending','failed')`)).returning();
    if (!o) return null;
    const [term] = await tx.select().from(terms).where(eq(terms.id, o.termId));
    await tx.insert(enrollments).values({ userId: o.userId, courseId: o.courseId, source: "order", orderId: o.id, expiresOn: term.endsOn })
      .onConflictDoUpdate({
        target: [enrollments.userId, enrollments.courseId],
        set: { source: "order", orderId: o.id, expiresOn: sql`case when ${enrollments.revokedAt} is null then greatest(${enrollments.expiresOn}, excluded.expires_on) else excluded.expires_on end`, revokedAt: null, remindedAt: null },
      });
    const [c] = await tx.select().from(courses).where(eq(courses.id, o.courseId));
    const [u] = await tx.select().from(users).where(eq(users.id, o.userId));
    return { o, c, u, term };
  });
  if (!done) return;
  const { o, c, u, term } = done;
  await notify([o.userId], "reply", `تم تفعيل اشتراكك في ${c.name} حتى ${fdate(term.endsOn)}`, `/courses/${c.slug}`).catch(console.error);
  if (u.email) await sendEmail(u.email, `فاتورتك من ديتيلز — ${c.name}`, `وصلنا دفعك ${sar(o.total)} وانفتحت لك ${c.name} حتى ${fdate(term.endsOn)}.\nرقم الفاتورة: ${o.number}`, { label: "عرض الفاتورة", path: `/invoice/${o.id}` }).catch(console.error);
}

export async function recordEvent(provider: string, eventId: string, type: string, orderId: string | null) {
  await db.insert(paymentEvents).values({ provider, eventId, type, orderId }).onConflictDoNothing();
}

/** استرداد كامل من البوابة ثم سحب الصلاحية */
export async function refundOrder(orderId: string, reason: string, by: { id: string; name: string | null; role: string }) {
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!o || o.status !== "paid") throw bad("الطلب مو مدفوع أو مسترد من قبل");
  // نحجز السطر أولًا (unique على order_id) عشان ما ينرسل استردادان بنفس الوقت
  const [r] = await db.insert(refunds).values({ orderId, amount: o.total, reason, createdBy: by.id }).onConflictDoNothing().returning();
  if (!r) throw bad("فيه استرداد مسجّل لهذا الطلب");
  if (o.provider === "moyasar" && o.total > 0) {
    try {
      if (!o.paymentRef) throw new Error("no payment id");
      await moyasar("POST", `/payments/${o.paymentRef}/refund`, { amount: o.total });
    } catch (e) {
      console.error(e);
      await db.delete(refunds).where(eq(refunds.id, r.id));
      throw bad("رفضت بوابة الدفع الاسترداد. راجع لوحة البوابة وحاول مرة ثانية.");
    }
  }
  await applyRefund(o, by);
}
export async function applyRefund(o: Order, by: { id: string; name: string | null; role: string } | null) {
  await db.transaction(async (tx) => {
    const [x] = await tx.update(orders).set({ status: "refunded" }).where(and(eq(orders.id, o.id), eq(orders.status, "paid"))).returning();
    if (!x) return;
    await tx.update(enrollments).set({ revokedAt: new Date() }).where(eq(enrollments.orderId, o.id));
    await audit(by, "سجّل استردادًا", `طلب ${o.number} — ${sar(o.total)}`, tx);
  });
}

export async function findCoupon(code: string, day: string) {
  const [c] = await db.select().from(coupons).where(eq(coupons.code, code.trim().toUpperCase()));
  if (!c || !c.active || c.expiresOn < day) return null;
  const [{ n }] = await db.execute<{ n: number }>(sql`select count(*)::int as n from orders where coupon_id = ${c.id} and (status in ('paid','refunded') or (status = 'pending' and created_at > now() - interval '1 hour'))`);
  return n < c.maxUses ? c : null;
}
export const discountOf = (price: number, c: { type: string; value: number }) => Math.min(price, c.type === "pct" ? Math.round((price * c.value) / 100) : c.value);
