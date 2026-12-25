import { randomInt } from "node:crypto";
import { and, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { courses, db, enrollments, groups, orders, terms, type Tx } from "@/db";
import { bad } from "./api";

export type Group = typeof groups.$inferSelect;
/** بعد التفعيل يبقى الرابط مفتوح للمتأخرين كم يوم، ثم يقفل عشان ما ينتشر السعر المخفض */
const LATE_DAYS = 3;
const CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
const newCode = () => Array.from({ length: 8 }, () => CHARS[randomInt(CHARS.length)]).join("");
export const isOpen = (g: Group) => !g.closedAt || g.closedAt > new Date();

/** عدد اللي دفعوا فعلًا (المسترد ما ينحسب، والشخص ينحسب مرة وحدة) */
export async function groupPaid(tx: Tx | typeof db, groupId: string) {
  const [r] = await tx
    .select({ n: sql<number>`count(distinct ${orders.userId})::int` })
    .from(orders)
    .where(and(eq(orders.groupId, groupId), eq(orders.status, "paid")));
  return r.n;
}
export const enroll = (tx: Tx, o: { id: string; userId: string; courseId: string }, expiresOn: string) =>
  tx
    .insert(enrollments)
    .values({ userId: o.userId, courseId: o.courseId, source: "order", orderId: o.id, expiresOn })
    .onConflictDoUpdate({
      target: [enrollments.userId, enrollments.courseId],
      set: {
        source: "order",
        orderId: o.id,
        expiresOn: sql`case when ${enrollments.revokedAt} is null then greatest(${enrollments.expiresOn}, excluded.expires_on) else excluded.expires_on end`,
        revokedAt: null,
        remindedAt: null,
      },
    });
/** يفتح المادة لكل من دفع. يرجع أرقام حسابات اللي انفتحت لهم. لازم يكون سطر المجموعة محجوز (for update) */
export async function activate(tx: Tx, groupId: string): Promise<string[]> {
  const [g] = await tx
    .update(groups)
    .set({ activatedAt: new Date(), closedAt: new Date(Date.now() + LATE_DAYS * 864e5) })
    .where(and(eq(groups.id, groupId), isNull(groups.activatedAt)))
    .returning();
  if (!g) return [];
  const l = await tx
    .select({ id: orders.id, userId: orders.userId, courseId: orders.courseId, endsOn: terms.endsOn })
    .from(orders)
    .innerJoin(terms, eq(terms.id, orders.termId))
    .where(and(eq(orders.groupId, groupId), eq(orders.status, "paid")));
  for (const o of l) await enroll(tx, o, o.endsOn);
  return [...new Set(l.map((o) => o.userId))];
}

export async function groupByCode(code: string) {
  if (!/^[a-z0-9]{8}$/.test(code)) return null;
  const [x] = await db
    .select({ g: groups, c: courses })
    .from(groups)
    .innerJoin(courses, eq(courses.id, groups.courseId))
    .where(eq(groups.code, code));
  return x ? { ...x, paid: await groupPaid(db, x.g.id) } : null;
}
export async function joinable(code: string, courseId: string, termId: string) {
  const x = await groupByCode(code);
  if (!x || x.g.courseId !== courseId) throw bad("رابط المجموعة غير صحيح");
  if (!isOpen(x.g) || x.g.termId !== termId)
    throw bad("هذه المجموعة مقفلة. أنشئ مجموعة جديدة أو اشترك لوحدك.");
  return x.g;
}
export async function openGroup(
  ownerId: string,
  c: { id: string; groupPrice: number; groupMin: number },
  termId: string,
) {
  const [old] = await db
    .select()
    .from(groups)
    .where(
      and(
        eq(groups.ownerId, ownerId),
        eq(groups.courseId, c.id),
        eq(groups.termId, termId),
        isNull(groups.activatedAt),
        or(isNull(groups.closedAt), gt(groups.closedAt, new Date())),
      ),
    )
    .orderBy(desc(groups.createdAt))
    .limit(1);
  if (old) return old.code;
  const [g] = await db
    .insert(groups)
    .values({ code: newCode(), courseId: c.id, termId, ownerId, price: c.groupPrice, min: c.groupMin })
    .returning();
  return g.code;
}
/** مجموعات دفع فيها الطالب وما تفعلت للحين */
export async function pendingGroups(userId: string) {
  const l = await db
    .selectDistinct({ g: groups, c: { name: courses.name, slug: courses.slug } })
    .from(orders)
    .innerJoin(groups, eq(groups.id, orders.groupId))
    .innerJoin(courses, eq(courses.id, groups.courseId))
    .where(and(eq(orders.userId, userId), eq(orders.status, "paid"), isNull(groups.activatedAt)));
  if (!l.length) return [];
  const n = await db
    .select({ id: orders.groupId, n: sql<number>`count(distinct ${orders.userId})::int` })
    .from(orders)
    .where(
      and(
        inArray(
          orders.groupId,
          l.map((x) => x.g.id),
        ),
        eq(orders.status, "paid"),
      ),
    )
    .groupBy(orders.groupId);
  return l.map((x) => ({
    courseId: x.g.courseId,
    code: x.g.code,
    min: x.g.min,
    name: x.c.name,
    slug: x.c.slug,
    paid: n.find((y) => y.id === x.g.id)?.n ?? 0,
  }));
}
