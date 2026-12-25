import Link from "next/link";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Denied, guard, Title } from "@/components/admin/guard";
import { QuizBuilder } from "@/components/admin/quiz";
import { QuizWhere } from "@/components/admin/quiz-place";
import { PreviewBtn } from "@/components/preview";
import { library } from "@/lib/library";
import { quizPlaces } from "@/lib/quiz-places";
import { db, items, quizzes } from "@/db";
import { getItem } from "@/lib/content";
import { liveQuestions } from "@/lib/quiz";
export const metadata = { title: "أسئلة الاختبار" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!(await guard("quizzes"))) return <Denied />;
  const i = await getItem((await params).id);
  if (!i || i.type !== "quiz") notFound();
  const [[qz], qs, places, lib, lessons] = await Promise.all([
    db.select().from(quizzes).where(eq(quizzes.itemId, i.id)),
    liveQuestions(i.id),
    quizPlaces([i.courseId]),
    library(),
    db
      .select({ id: items.id, title: items.title })
      .from(items)
      .where(
        and(
          eq(items.courseId, i.courseId),
          inArray(items.type, ["video", "text"]),
          ne(items.status, "draft"),
        ),
      )
      .orderBy(asc(items.title)),
  ]);
  return (
    <>
      <nav className="crumbs">
        <Link href="/admin/quizzes">الاختبارات القصيرة</Link>
      </nav>
      <Title t={i.title}>{qs.length > 0 && <PreviewBtn to={`/lesson/${i.id}`}>جرّبه كطالب</PreviewBtn>}</Title>
      <QuizWhere
        key={i.status + i.isFree + i.sectionId + i.folderId}
        itemId={i.id}
        title={i.title}
        status={i.status}
        at={`${i.sectionId}:${i.folderId ?? ""}`}
        places={places}
        isFree={i.isFree}
      />
      <QuizBuilder
        assets={lib.filter((a) => a.kind === "pdf").map(({ createdAt: _a, error: _e, ...a }) => a)}
        itemId={i.id}
        how={{ minutes: qz.minutes, oneByOne: qz.oneByOne, interactive: qz.interactive, timed: qz.timed }}
        lessons={lessons}
        qs={qs.map((q) => ({
          id: q.id,
          type: q.type,
          points: q.points,
          answerMode: q.answerMode,
          fileMediaId: q.fileMediaId,
          prompt: q.prompt,
          code: q.code,
          options: q.options,
          correctIndex: q.correctIndex,
          errorLine: q.errorLine,
          accepted: q.accepted,
          caseSensitive: q.caseSensitive,
          explanation: q.explanation,
          hint: q.hint,
          lessonIds: q.lessonIds,
        }))}
      />
    </>
  );
}
