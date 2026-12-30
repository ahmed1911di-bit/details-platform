import { eq } from "drizzle-orm";
import { db, orders } from "@/db";
import { hmac, safeEqual } from "@/lib/crypto";
import { env } from "@/lib/env";
import { hookText } from "@/lib/http";
import { recordEvent, settle } from "@/lib/pay";

/** بوابة وهمية لبيئة التجربة فقط. ترسل إشعارًا موقّعًا مثل البوابة الحقيقية، وما تشتغل في الإنتاج. */
export async function POST(req: Request) {
  if (env.payment() !== "mock") return new Response(null, { status: 404 });
  const raw = await hookText(req);
  if (raw === null) return new Response(null, { status: 413 });
  if (!safeEqual(req.headers.get("x-signature") ?? "", hmac(raw, "mock-webhook")))
    return new Response(null, { status: 401 });
  const { id, orderId, paid, method, amount } = JSON.parse(raw) as {
    id: string;
    orderId: string;
    paid: boolean;
    method: string;
    amount: number;
  };
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!o || o.provider !== "mock" || o.total !== amount) return new Response(null, { status: 400 });
  if (paid) await settle(o.id, `mock_${id}`, method);
  else if (o.status === "pending")
    await db.update(orders).set({ status: "failed" }).where(eq(orders.id, o.id));
  await recordEvent("mock", id, paid ? "paid" : "failed", o.id);
  return Response.json({ received: true });
}
