import type { Metadata } from "next";
import { eq, sql } from "drizzle-orm";
import { guard } from "@/components/admin/guard";
import { Side } from "@/components/admin/side";
import { db, lessonQuestions, pendingReviews } from "@/db";
import { ADMIN_PAGES, can } from "@/lib/perms";
export const metadata: Metadata = { title: { default: "لوحة التحكم", template: "%s — لوحة التحكم" }, robots: { index: false, follow: false } };
export default async function Layout({ children }: { children: React.ReactNode }) {
  const u = (await guard("home"))!;
  const [{ n }] = can(u, "answers") ? await db.select({ n: sql<number>`count(*)::int` }).from(pendingReviews).where(eq(pendingReviews.status, "pending")) : [{ n: 0 }];
  const [{ q }] = can(u, "questions") ? await db.select({ q: sql<number>`count(*)::int` }).from(lessonQuestions).where(eq(lessonQuestions.status, "new")) : [{ q: 0 }];
  return <div className="wrap adm"><Side list={ADMIN_PAGES.map((p) => ({ key: p.key, label: p.label, icon: p.icon, locked: !can(u, p.key), n: p.key === "answers" ? n : p.key === "questions" ? q : 0 }))} /><div className="stackg" style={{ paddingBottom: 30 }}>{children}</div></div>;
}
