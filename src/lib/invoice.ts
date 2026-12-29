import { and, eq, inArray } from "drizzle-orm";
import { coupons, courses, db, orders, refunds, terms, users } from "@/db";

/** الفاتورة بكل تفاصيلها. owner: صاحبها بس، وnull للي عنده صلاحية الفواتير */
export async function loadInvoice(id: string, owner: string | null) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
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
        owner ? eq(orders.userId, owner) : undefined,
      ),
    );
  return x ?? null;
}
export type InvoiceRow = NonNullable<Awaited<ReturnType<typeof loadInvoice>>>;
