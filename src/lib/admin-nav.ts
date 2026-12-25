import { eq, sql } from "drizzle-orm";
import { cache } from "react";
import { db, lessonQuestions, pendingReviews } from "@/db";
import { isStaff, realUser } from "./auth";
import { ADMIN_PAGES, can } from "./perms";

const n = sql<number>`count(*)::int`;
/** n: ما شافه للحين، للرقم الأحمر في القائمة. open: كل اللي ينتظر رد، لبطاقة «ينتظرك» */
/** صفحات لوحة التحكم مع عدد الجديد، للقائمة الجانبية وقائمة الجوال */
export const adminNav = cache(async () => {
  const u = await realUser();
  if (!u || !isStaff(u)) return null;
  const [[a], [q]] = await Promise.all([
    can(u, "answers")
      ? db
          .select({ n: sql<number>`count(*) filter (where ${pendingReviews.seenAt} is null)::int`, open: n })
          .from(pendingReviews)
          .where(eq(pendingReviews.status, "pending"))
      : [{ n: 0, open: 0 }],
    can(u, "questions")
      ? db
          .select({ n: sql<number>`count(*) filter (where ${lessonQuestions.seenAt} is null)::int`, open: n })
          .from(lessonQuestions)
          .where(eq(lessonQuestions.status, "new"))
      : [{ n: 0, open: 0 }],
  ]);
  return ADMIN_PAGES.filter((p) => can(u, p.key)).map((p) => ({
    key: p.key as string,
    label: p.label as string,
    icon: p.icon,
    n: p.key === "answers" ? a.n : p.key === "questions" ? q.n : 0,
    open: p.key === "answers" ? a.open : p.key === "questions" ? q.open : 0,
  }));
});
export type AdminNav = NonNullable<Awaited<ReturnType<typeof adminNav>>>;
