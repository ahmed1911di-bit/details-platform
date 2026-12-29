import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Denied, guard, Title } from "@/components/admin/guard";
import { PlanEditor } from "@/components/admin/plan-edit";
import { db, studyPlans } from "@/db";
import { courseById, loadTree, planById } from "@/lib/content";
import { planOf } from "@/lib/plan";
import { bankCounts, pickSecs } from "@/lib/plan-pick";
export const metadata = { title: "تعديل الخطة" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!(await guard("plans"))) return <Denied />;
  const x = await planById((await params).id);
  if (!x) notFound();
  const c = (await courseById(x.p.courseId))!,
    [t, banks, all] = await Promise.all([
      loadTree(c, { drafts: true }),
      bankCounts(c.id),
      db
        .select({ id: studyPlans.id, s: studyPlans.sectionId })
        .from(studyPlans)
        .where(eq(studyPlans.courseId, c.id)),
    ]),
    { intro, steps } = planOf(x.p);
  return (
    <>
      <nav className="crumbs">
        <Link href={`/admin/plans?course=${c.slug}`}>خطط المذاكرة</Link>
      </nav>
      <Title t={x.p.title} />
      <PlanEditor
        key={x.p.id}
        p={{
          id: x.p.id,
          courseId: c.id,
          title: x.p.title,
          intro,
          steps,
          sectionId: x.p.sectionId,
          ordered: x.p.ordered,
        }}
        secs={pickSecs(t)}
        banks={banks}
        sections={t.sections
          .filter((s) => s.kind === "exams" && !all.some((p) => p.s === s.id && p.id !== x.p.id))
          .map((s) => ({ id: s.id, title: s.title }))}
      />
    </>
  );
}
