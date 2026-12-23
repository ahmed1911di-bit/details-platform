import type { Metadata } from "next";
import { and, eq, isNull, sql } from "drizzle-orm";
import { guard } from "@/components/admin/guard";
import { AdminBody } from "@/components/admin/bar";
import { Side } from "@/components/admin/side";
import { db, lessonQuestions, pendingReviews } from "@/db";
import { ADMIN_PAGES, can } from "@/lib/perms";
import { lastOp } from "@/lib/undo";
export const metadata: Metadata = { title: { default: "لوحة التحكم", template: "%s — لوحة التحكم" }, robots: { index: false, follow: false } };
export default async function Layout({ children }: { children: React.ReactNode }) {
  const u = (await guard("home"))!;
  const [{ n }] = can(u, "answers") ? await db.select({ n: sql<number>`count(*)::int` }).from(pendingReviews).where(and(eq(pendingReviews.status, "pending"), isNull(pendingReviews.seenAt))) : [{ n: 0 }];
  const [{ q }] = can(u, "questions") ? await db.select({ q: sql<number>`count(*)::int` }).from(lessonQuestions).where(and(eq(lessonQuestions.status, "new"), isNull(lessonQuestions.seenAt))) : [{ q: 0 }];
  const op = await lastOp(u.id);
  return <div className="wrap adm"><Side list={ADMIN_PAGES.map((p) => ({ key: p.key, label: p.label, icon: p.icon, locked: !can(u, p.key), n: p.key === "answers" ? n : p.key === "questions" ? q : 0 }))} /><AdminBody op={op && { id: op.id, label: op.label }}>{children}</AdminBody></div>;
}
