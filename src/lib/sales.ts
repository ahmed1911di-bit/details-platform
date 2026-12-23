import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { coupons, courses, db, orders, terms, users } from "@/db";
export type SalesFilter = { course?: string; term?: string; coupon?: string };
const uuid = (x?: string) => (x && /^[0-9a-f-]{36}$/.test(x) ? x : undefined);
export const salesRows = (f: SalesFilter) => db.select({ o: orders, course: courses.name, term: terms.name, coupon: coupons.code, marketer: coupons.marketer, student: users.name, phone: users.phone, email: users.email })
  .from(orders).innerJoin(courses, eq(courses.id, orders.courseId)).innerJoin(terms, eq(terms.id, orders.termId)).innerJoin(users, eq(users.id, orders.userId)).leftJoin(coupons, eq(coupons.id, orders.couponId))
  .where(and(inArray(orders.status, ["paid", "refunded"]), uuid(f.course) ? eq(orders.courseId, f.course!) : undefined, uuid(f.term) ? eq(orders.termId, f.term!) : undefined, f.coupon === "none" ? isNull(orders.couponId) : uuid(f.coupon) ? eq(orders.couponId, f.coupon!) : undefined)).orderBy(desc(orders.paidAt));
