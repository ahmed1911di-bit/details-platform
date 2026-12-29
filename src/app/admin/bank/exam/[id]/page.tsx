import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ExamEditor } from "@/components/admin/bank";
import { Denied, guard, Title } from "@/components/admin/guard";
import { PreviewBtn } from "@/components/preview";
import { bankExams, db, items, pastExams } from "@/db";
import { questionsOf } from "@/lib/bank";
import { courseById } from "@/lib/content";
import { kindOf } from "@/lib/labels";

export const metadata = { title: "اختبار كامل" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!(await guard("bank"))) return <Denied />;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [e] = await db.select().from(bankExams).where(eq(bankExams.id, id));
  if (!e) notFound();
  const [c, by, [on]] = await Promise.all([
    courseById(e.courseId),
    questionsOf(e.secs.flatMap((s) => s.qs.map((q) => q[0]))),
    db
      .select({ id: items.id, title: items.title })
      .from(pastExams)
      .innerJoin(items, eq(items.id, pastExams.itemId))
      .where(eq(pastExams.bankExamId, id)),
  ]);
  return (
    <>
      <nav className="crumbs">
        <Link href={`/admin/bank?course=${c!.slug}&v=exams`}>الاختبارات الكاملة</Link>
      </nav>
      <Title t={e.title}>
        {e.secs.some((s) => s.qs.length) && (
          <PreviewBtn to={`/exams/${c!.slug}/start?exam=${e.id}`}>جرّبه كطالب</PreviewBtn>
        )}
      </Title>
      <ExamEditor
        key={JSON.stringify(e.secs) + e.live + e.isFree}
        slug={c!.slug}
        e={{
          id: e.id,
          courseId: e.courseId,
          title: e.title,
          kind: e.kind,
          examKind: e.examKind,
          on: on ?? null,
          minutes: e.minutes,
          live: e.live,
          isFree: e.isFree,
          secs: e.secs,
        }}
        qs={Object.fromEntries(
          [...by].map(([k, q]) => [
            k,
            { prompt: q.prompt, kind: kindOf(q), chapter: q.chapter, gone: !!q.deletedAt },
          ]),
        )}
      />
    </>
  );
}
