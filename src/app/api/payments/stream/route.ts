import { eq } from "drizzle-orm";
import { db, orders } from "@/db";
import { env } from "@/lib/env";
import { hookText } from "@/lib/http";
import { applyRefund, reconcile, recordEvent } from "@/lib/pay";
import { streamRefunded, streamSigned } from "@/lib/stream";

/**
 * إشعارات ستريم، موقّعة بسر الـ Webhook. الإشعار ينبّهنا فقط:
 * الاعتماد والاسترداد يصيرون بعد سؤال ستريم مباشرة عن الحالة والمبلغ.
 */
export async function POST(req: Request) {
  if (env.payment() !== "stream") return new Response(null, { status: 404 });
  const raw = await hookText(req);
  if (raw === null) return new Response(null, { status: 413 });
  if (!streamSigned(raw, req.headers.get("x-webhook-signature"))) return new Response(null, { status: 401 });
  let b: {
    event_type?: string;
    event_idempotency_id?: string;
    data?: { payment?: { id?: string } | null; payment_link?: { id?: string } | null } | null;
  };
  try {
    b = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  const link = b.data?.payment_link?.id,
    ref = b.data?.payment?.id;
  const [o] = link
    ? await db.select().from(orders).where(eq(orders.providerRef, link))
    : ref
      ? await db.select().from(orders).where(eq(orders.paymentRef, ref))
      : [];
  // حسابك في ستريم فيه روابط دفع ثانية ما تخص الموقع: نرد «وصل» ونتجاهلها
  if (o?.provider === "stream")
    try {
      if (o.status === "paid" && b.event_type === "PAYMENT_REFUNDED" && o.paymentRef) {
        if (await streamRefunded(o.paymentRef)) await applyRefund(o, null);
      } else await reconcile(o.id);
      await recordEvent(
        "stream",
        b.event_idempotency_id ?? `${b.event_type}-${ref ?? link}`,
        b.event_type ?? "?",
        o.id,
      );
    } catch (e) {
      console.error(e);
      return new Response(null, { status: 503 }); // ستريم يعيد المحاولة
    }
  return Response.json({ received: true });
}
