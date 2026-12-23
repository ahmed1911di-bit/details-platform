import Link from "next/link";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Denied, guard, Title } from "@/components/admin/guard";
import { QuizBuilder } from "@/components/admin/quiz";
import { Bd } from "@/components/ui";
import { db, items, quizzes } from "@/db";
import { getItem } from "@/lib/content";
import { liveQuestions } from "@/lib/quiz";
export const metadata = { title: "أسئلة الاختبار" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!(await guard("quizzes"))) return <Denied />;
  const i = await getItem((await params).id);
  if (!i || i.type !== "quiz") notFound();
  const [[qz], qs, lessons] = await Promise.all([db.select().from(quizzes).where(eq(quizzes.itemId, i.id)), liveQuestions(i.id), db.select({ id: items.id, title: items.title }).from(items).where(and(eq(items.courseId, i.courseId), inArray(items.type, ["video", "text"]), ne(items.status, "draft"))).orderBy(asc(items.title))]);
  return <><nav className="crumbs"><Link href="/admin/quizzes">الاختبارات القصيرة</Link></nav><Title t="أسئلة الاختبار"><Link className="btn" href={`/admin/content/${i.id}`}>النشر والعنوان</Link></Title><b><Bd>{i.title}</Bd></b>
    <QuizBuilder itemId={i.id} minutes={qz.minutes} oneByOne={qz.oneByOne} lessons={lessons} qs={qs.map((q) => ({ id: q.id, type: q.type, points: q.points, answerMode: q.answerMode, prompt: q.prompt, code: q.code, options: q.options, correctIndex: q.correctIndex, errorLine: q.errorLine, accepted: q.accepted, caseSensitive: q.caseSensitive, explanation: q.explanation, lessonItemId: q.lessonItemId }))} /></>;
}
