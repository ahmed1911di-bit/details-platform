import type { Metadata } from "next";
import { and, eq, inArray } from "drizzle-orm";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/checkout";
import { Invoice } from "@/components/invoice";
import { NeedLogin } from "@/components/ui";
import { coupons, courses, db, orders, refunds, terms, users } from "@/db";
import { currentUser } from "@/lib/auth";
export const metadata: Metadata = { title: "الفاتورة", robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, currentUser()]);
  if (!user) return <NeedLogin next={`/invoice/${id}`} />;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [x] = await db
    .select({ o: orders, c: courses, u: users, k: coupons.code, t: terms.name, r: refunds })
    .from(orders)
    .innerJoin(courses, eq(courses.id, orders.courseId))
    .innerJoin(users, eq(users.id, orders.userId))
    .innerJoin(terms, eq(terms.id, orders.termId))
    .leftJoin(coupons, eq(coupons.id, orders.couponId))
    .leftJoin(refunds, eq(refunds.orderId, orders.id))
    .where(
      and(
        eq(orders.id, id),
        inArray(orders.status, ["paid", "refunded"]),
        user.role === "admin" ? undefined : eq(orders.userId, user.id),
      ),
    );
  if (!x) notFound();
  return (
    <section className="band">
      <div className="wrap stackg" style={{ maxWidth: 640 }}>
        <h1 className="noprint" style={{ margin: 0 }}>
          الفاتورة
        </h1>
        <Invoice
          o={x.o}
          c={x.c}
          name={x.u.name}
          contact={x.u.phone ?? x.u.email}
          term={x.t}
          coupon={x.k}
          refund={x.r && { amount: x.r.amount, at: x.r.createdAt }}
        />
        <div>
          <PrintButton />
        </div>
      </div>
    </section>
  );
}
