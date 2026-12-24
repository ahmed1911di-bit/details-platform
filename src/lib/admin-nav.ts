import { and, eq, isNull, sql } from "drizzle-orm";
import { cache } from "react";
import { db, lessonQuestions, pendingReviews } from "@/db";
import { isStaff, realUser } from "./auth";
import { ADMIN_PAGES, can } from "./perms";

const n = sql<number>`count(*)::int`;
/** صفحات لوحة التحكم مع عدد الجديد، للقائمة الجانبية وقائمة الجوال */
export const adminNav = cache(async () => {
  const u = await realUser();
  if (!u || !isStaff(u)) return null;
  const [[a], [q]] = await Promise.all([
    can(u, "answers") ? db.select({ n }).from(pendingReviews).where(and(eq(pendingReviews.status, "pending"), isNull(pendingReviews.seenAt))) : [{ n: 0 }],
    can(u, "questions") ? db.select({ n }).from(lessonQuestions).where(and(eq(lessonQuestions.status, "new"), isNull(lessonQuestions.seenAt))) : [{ n: 0 }],
  ]);
  return ADMIN_PAGES.filter((p) => can(u, p.key)).map((p) => ({ key: p.key as string, label: p.label as string, icon: p.icon, n: p.key === "answers" ? a.n : p.key === "questions" ? q.n : 0 }));
});
export type AdminNav = NonNullable<Awaited<ReturnType<typeof adminNav>>>;
