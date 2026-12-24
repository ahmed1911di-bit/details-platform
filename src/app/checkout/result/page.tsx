import type { Metadata } from "next";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { WaitPayment } from "@/components/checkout";
import { CourseGroups } from "@/components/course";
import { Bd, Ic, NeedLogin } from "@/components/ui";
import { Invoice } from "@/components/invoice";
import { courses, db, orders, terms } from "@/db";
import { currentUser } from "@/lib/auth";
import { pendingGroups } from "@/lib/groups";
import { reconcile } from "@/lib/pay";
import { fdate } from "@/lib/fmt";
export const metadata: Metadata = { title: "نتيجة الدفع", robots: { index: false } };
export default async function Result({ searchParams }: { searchParams: Promise<{ order?: string; back?: string }> }) {
  const [{ order, back }, user] = await Promise.all([searchParams, currentUser()]);
  if (!order || !/^[0-9a-f-]{36}$/.test(order)) notFound();
  if (!user) return <NeedLogin next={`/checkout/result?order=${order}`} />;
  const mine = and(eq(orders.id, order), eq(orders.userId, user.id));
  if (!(await db.select({ id: orders.id }).from(orders).where(mine))[0]) notFound();
  await reconcile(order).catch(console.error);
  const [x] = await db.select({ o: orders, c: courses, t: terms }).from(orders).innerJoin(courses, eq(courses.id, orders.courseId)).innerJoin(terms, eq(terms.id, orders.termId)).where(mine);
  const { o, c, t } = x;
  // دفع في مجموعة ما تفعلت: صفحة المجموعة تبيّن له العدد ورابط الدعوة
  const wait = o.status === "paid" && o.groupId ? (await pendingGroups(user.id)).find((g) => g.courseId === c.id) : undefined;
  if (wait) redirect(`/group/${wait.code}`);
  return (
    <section className="band"><div className="wrap stackg" style={{ maxWidth: 640 }}>
      {o.status === "paid" ? <><div className="card" style={{ textAlign: "center", padding: 30 }}><span className="tic" style={{ width: 64, height: 64, margin: "0 auto 12px", background: "var(--okb)", color: "var(--ok)" }}><Ic n="check" /></span><h1 style={{ fontSize: 30 }}>تم الدفع بنجاح</h1><p className="mut">انفتحت لك <Bd>{c.name}</Bd> كاملة حتى {fdate(t.endsOn)}.</p><Link className="btn pri big" href={`/courses/${c.slug}`}>ابدأ المادة الآن</Link><CourseGroups c={c} center /></div><Invoice o={o} c={c} name={user.name} /></>
        : o.status === "pending" && !back ? <WaitPayment orderId={o.id} slug={c.slug} />
          : <div className="card" style={{ textAlign: "center", padding: 30 }}><span className="tic" style={{ width: 64, height: 64, margin: "0 auto 12px", background: "var(--badb)", color: "var(--bad)" }}><Ic n="x" /></span><h1 style={{ fontSize: 30 }}>{o.status === "refunded" ? "تم استرداد المبلغ" : "ما تم الدفع"}</h1><p className="mut">{o.status === "refunded" ? "رجع المبلغ لنفس وسيلة الدفع." : "ما اكتملت العملية، وما انفتحت المادة. تقدر تحاول مرة ثانية ببطاقة أو طريقة ثانية."}</p><div className="row" style={{ justifyContent: "center" }}><Link className="btn pri big" href={`/checkout/${c.slug}`}>حاول مرة ثانية</Link><Link className="btn big" href="/contact">تواصل معنا</Link></div></div>}
    </div></section>
  );
}
