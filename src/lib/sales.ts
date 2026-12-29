import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { coupons, courses, db, marketers, orders, terms, users } from "@/db";
export type SalesFilter = {
  course?: string;
  term?: string;
  coupon?: string;
  marketer?: string;
  kind?: string;
  /** اسم الطالب أو جواله أو بريده أو رقم الفاتورة */
  q?: string;
  status?: string;
  method?: string;
  from?: string;
  to?: string;
  sort?: string;
};
const day = (x?: string) => (x && /^\d{4}-\d\d-\d\d$/.test(x) && !isNaN(+new Date(x)) ? x : undefined);
/** أول اليوم بتوقيت الرياض، ومعه كم يوم بعده */
const at = (d: string, plus = 0) => new Date(+new Date(`${d}T00:00:00+03:00`) + plus * 864e5);
const uuid = (x?: string) => (x && /^[0-9a-f-]{36}$/.test(x) ? x : undefined);
export const salesRows = (f: SalesFilter) => {
  const q = (f.q ?? "").trim().slice(0, 80),
    like = `%${q.replace(/[\\%_]/g, "\\$&")}%`,
    from = day(f.from),
    to = day(f.to);
  return db
    .select({
      o: orders,
      course: courses.name,
      term: terms.name,
      coupon: coupons.code,
      marketer: marketers.name,
      marketerId: coupons.marketerId,
      student: users.name,
      phone: users.phone,
      email: users.email,
    })
    .from(orders)
    .innerJoin(courses, eq(courses.id, orders.courseId))
    .innerJoin(terms, eq(terms.id, orders.termId))
    .innerJoin(users, eq(users.id, orders.userId))
    .leftJoin(coupons, eq(coupons.id, orders.couponId))
    .leftJoin(marketers, eq(marketers.id, coupons.marketerId))
    .where(
      and(
        f.status === "paid" || f.status === "refunded"
          ? eq(orders.status, f.status)
          : inArray(orders.status, ["paid", "refunded"]),
        q
          ? or(
              ilike(users.name, like),
              ilike(users.phone, like),
              ilike(users.email, like),
              ilike(coupons.code, like),
              sql`${orders.number}::text = ${q.replace(/^#/, "")}`,
            )
          : undefined,
        f.method ? eq(orders.method, f.method.slice(0, 60)) : undefined,
        from ? gte(orders.paidAt, at(from)) : undefined,
        to ? lt(orders.paidAt, at(to, 1)) : undefined,
        uuid(f.course) ? eq(orders.courseId, f.course!) : undefined,
        uuid(f.term) ? eq(orders.termId, f.term!) : undefined,
        f.coupon === "none"
          ? isNull(orders.couponId)
          : uuid(f.coupon)
            ? eq(orders.couponId, f.coupon!)
            : undefined,
        uuid(f.marketer) ? eq(coupons.marketerId, f.marketer!) : undefined,
        f.kind === "group"
          ? isNotNull(orders.groupId)
          : f.kind === "single"
            ? isNull(orders.groupId)
            : undefined,
      ),
    )
    .orderBy(
      f.sort === "old" ? asc(orders.paidAt) : f.sort === "big" ? desc(orders.total) : desc(orders.paidAt),
      desc(orders.number),
    );
};
/** طرق الدفع الموجودة فعلًا في الفواتير، للفلتر */
export const salesMethods = () =>
  db
    .selectDistinct({ m: orders.method })
    .from(orders)
    .where(and(inArray(orders.status, ["paid", "refunded"]), sql`${orders.method} <> ''`))
    .then((l) => l.map((x) => x.m).sort());
