import type { Metadata } from "next";
import { and, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { PayState } from "@/components/pay-state";
import { Renew, WaitPayment } from "@/components/checkout";
import { CourseGroups } from "@/components/course";
import { NeedLogin } from "@/components/ui";
import { Invoice } from "@/components/invoice";
import { courses, db, orders, terms } from "@/db";
import { currentUser } from "@/lib/auth";
import { pendingGroups } from "@/lib/groups";
import { reconcile } from "@/lib/pay";
import { fdate } from "@/lib/fmt";
export const metadata: Metadata = { title: "نتيجة الدفع", robots: { index: false } };
export default async function Result({
  searchParams,
}: {
  searchParams: Promise<{ order?: string; back?: string; fail?: string }>;
}) {
  const [{ order, back, fail }, user] = await Promise.all([searchParams, currentUser()]);
  if (!order || !/^[0-9a-f-]{36}$/.test(order)) notFound();
  if (!user) return <NeedLogin next={`/checkout/result?order=${order}`} />;
  const mine = and(eq(orders.id, order), eq(orders.userId, user.id));
  if (!(await db.select({ id: orders.id }).from(orders).where(mine))[0]) notFound();
  await reconcile(order).catch(console.error);
  const [x] = await db
    .select({ o: orders, c: courses, t: terms })
    .from(orders)
    .innerJoin(courses, eq(courses.id, orders.courseId))
    .innerJoin(terms, eq(terms.id, orders.termId))
    .where(mine);
  const { o, c, t } = x;
  // دفع في مجموعة ما تفعلت: صفحة المجموعة تبيّن له العدد ورابط الدعوة
  const wait =
    o.status === "paid" && o.groupId
      ? (await pendingGroups(user.id)).find((g) => g.courseId === c.id)
      : undefined;
  if (wait) redirect(`/group/${wait.code}`);
  return (
    <section className="band">
      <div className="wrap stackg" style={{ maxWidth: 640 }}>
        {o.status === "pending" && !back && !fail ? (
          <WaitPayment orderId={o.id} slug={c.slug} />
        ) : (
          <PayState
            kind={
              o.status === "paid"
                ? o.total > 0
                  ? "paid"
                  : "free"
                : o.status === "refunded"
                  ? "refunded"
                  : o.status === "pending" && !fail
                    ? "cancelled"
                    : "failed"
            }
            course={c.name}
            slug={c.slug}
            until={fdate(t.endsOn)}
            test={o.provider === "mock" && o.total > 0 && o.status !== "pending"}
          >
            {o.status === "paid" && <CourseGroups c={c} center />}
          </PayState>
        )}
        {(o.status === "paid" || o.status === "refunded") && <Renew />}
        {o.status === "paid" && <Invoice o={o} c={c} name={user.name} />}
      </div>
    </section>
  );
}
