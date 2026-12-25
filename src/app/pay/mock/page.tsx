import type { Metadata } from "next";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { POST as notifyWebhook } from "@/app/api/payments/mock/route";
import { db, orders } from "@/db";
import { currentUser } from "@/lib/auth";
import { hmac, token } from "@/lib/crypto";
import { env } from "@/lib/env";
import { sar } from "@/lib/fmt";
export const metadata: Metadata = { title: "بوابة تجربة", robots: { index: false } };
/** صفحة بوابة وهمية تظهر فقط إذا PAYMENT_PROVIDER=mock (ممنوعة في الإنتاج) */
export default async function Mock({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  if (env.payment() !== "mock") notFound();
  const id = (await searchParams).order ?? "",
    user = await currentUser();
  if (!user || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [o] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, id), eq(orders.userId, user.id)));
  if (!o || o.provider !== "mock") notFound();
  if (o.status !== "pending") redirect(`/checkout/result?order=${o.id}`);
  async function pay(form: FormData) {
    "use server";
    const me = await currentUser();
    if (env.payment() !== "mock" || !me || me.id !== o.userId) return;
    const raw = JSON.stringify({
      id: token(8),
      orderId: o.id,
      amount: o.total,
      paid: form.get("r") !== "fail",
      method: form.get("r"),
    });
    // نفس مسار الإشعار الحقيقي بتوقيعه، بدون طلب شبكة (عشان يشتغل على Vercel كذلك)
    await notifyWebhook(
      new Request("http://internal/api/payments/mock", {
        method: "POST",
        body: raw,
        headers: { "x-signature": hmac(raw, "mock-webhook") },
      }),
    );
    redirect(`/checkout/result?order=${o.id}`);
  }
  return (
    <section className="band">
      <div className="wrap" style={{ maxWidth: 480 }}>
        <form action={pay} className="card stackg" style={{ textAlign: "center" }}>
          <span className="chip warn" style={{ justifySelf: "center" }}>
            بيئة تجربة
          </span>
          <h1 style={{ fontSize: 26, margin: 0 }}>بوابة دفع وهمية</h1>
          <p className="mut" style={{ margin: 0 }}>
            المبلغ <b>{sar(o.total)}</b>. ما ينخصم أي شيء.
          </p>
          <button className="btn pri big" name="r" value="مدى">
            ادفع بمدى
          </button>
          <button className="btn big" name="r" value="Apple Pay">
            ادفع بـ Apple Pay
          </button>
          <button className="btn danger" name="r" value="fail">
            جرّب فشل الدفع
          </button>
          <Link className="btn" href={`/checkout/result?order=${o.id}&back=1`}>
            رجوع بدون دفع
          </Link>
        </form>
      </div>
    </section>
  );
}
