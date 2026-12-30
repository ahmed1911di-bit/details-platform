import { eq } from "drizzle-orm";
import { db, orders } from "@/db";
import { safeEqual } from "@/lib/crypto";
import { env, need } from "@/lib/env";
import { hookText } from "@/lib/http";
import { applyRefund, moyasarRefunded, reconcile, recordEvent, validCallback } from "@/lib/pay";

/**
 * يستقبل نوعين من إشعارات Moyasar:
 *  1) إشعار الفاتورة (callback_url) برابط موقّع منا: ?order=..&t=..
 *  2) Webhook عام بـ secret_token
 * الإشعار ينبّهنا فقط؛ الاعتماد يصير بعد سؤال بوابة الدفع مباشرة عن الحالة والمبلغ.
 */
export async function POST(req: Request) {
  if (env.payment() !== "moyasar") return new Response(null, { status: 404 });
  const q = new URL(req.url).searchParams;
  const signedOrder = q.get("order");
  const raw = await hookText(req);
  if (raw === null) return new Response(null, { status: 413 });
  let body: {
    id?: string;
    type?: string;
    secret_token?: string;
    data?: { id?: string; invoice_id?: string; status?: string; verification_code?: string };
  } = {};
  try {
    body = JSON.parse(raw) ?? {};
  } catch {
    // إشعار الفاتورة يكفيه الرابط الموقّع
  }
  let orderId: string | null = null,
    refunded: string | null = null;
  if (signedOrder) {
    if (!validCallback(signedOrder, q.get("t") ?? "")) return new Response(null, { status: 401 });
    orderId = signedOrder;
  } else {
    if (!body.secret_token || !safeEqual(body.secret_token, need("MOYASAR_WEBHOOK_SECRET")))
      return new Response(null, { status: 401 });
    const ref = body.data?.invoice_id;
    if (body.type === "payment_refunded") refunded = body.data?.id ?? null;
    if (ref)
      orderId =
        (await db.select({ id: orders.id }).from(orders).where(eq(orders.providerRef, ref)))[0]?.id ?? null;
  }
  try {
    if (refunded) {
      const [o] = await db.select().from(orders).where(eq(orders.paymentRef, refunded));
      // الجزئي ما يسحب المادة، ونسأل البوابة بدل ما نصدّق الإشعار
      if (o?.provider === "moyasar" && o.status === "paid" && (await moyasarRefunded(refunded)))
        await applyRefund(o, null);
    }
    if (orderId) await reconcile(orderId);
  } catch (e) {
    console.error(e);
    return new Response(null, { status: 503 }); // البوابة تعيد المحاولة
  }
  await recordEvent("moyasar", body.id ?? `cb-${orderId}`, body.type ?? "invoice", orderId);
  return Response.json({ received: true });
}
