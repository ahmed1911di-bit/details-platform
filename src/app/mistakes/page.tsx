import type { Metadata } from "next";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { MistakeCard, Rich } from "@/components/quiz";
import { Bd, Empty, Ic, NeedLogin } from "@/components/ui";
import { courses, db, items, mistakes, questions, sections } from "@/db";
import { currentUser } from "@/lib/auth";
import { ago, count, questionsN } from "@/lib/fmt";
export const metadata: Metadata = { title: "أخطائي", robots: { index: false } };
export default async function Mistakes() {
  const user = await currentUser();
  if (user?.role !== "student") return <NeedLogin next="/mistakes" />;
  const rows = await db.select({ m: mistakes, q: questions, quiz: items.title, course: courses.name, section: sections.title }).from(mistakes).innerJoin(questions, eq(questions.id, mistakes.questionId)).innerJoin(items, eq(items.id, questions.itemId)).innerJoin(sections, eq(sections.id, items.sectionId)).innerJoin(courses, eq(courses.id, items.courseId))
    .where(and(eq(mistakes.userId, user.id), isNull(questions.deletedAt), sql`${items.status} <> 'draft'`)).orderBy(asc(courses.position), asc(sections.position), asc(questions.position));
  const open = rows.filter((r) => !r.m.resolvedAt), fixed = rows.filter((r) => r.m.resolvedAt), by = Map.groupBy(open, (r) => `${r.course} › ${r.section}`);
  return (
    <section className="band"><div className="wrap stackg" style={{ maxWidth: 820 }}><div><h1 style={{ margin: 0 }}><Ic n="repeat" /> أخطائي</h1><p className="mut" style={{ margin: 0 }}>{open.length ? `${questionsN(open.length)} للمراجعة. حلّها مرة ثانية، ولما تجاوب صح ينشال السؤال.` : "كل سؤال تغلط فيه في الاختبارات القصيرة يطلع لك هنا."}</p></div>
      {[...by].map(([k, l]) => <div className="stackg" key={k}><h2 style={{ fontSize: 18, margin: 0 }}><Bd>{k}</Bd></h2>{l.map(({ m, q, quiz }) => <MistakeCard key={q.id + m.count} quiz={{ id: q.itemId, title: quiz }} lesson={q.lessonItemId} meta={`${count(m.count, "مرة", "مرتين", "مرات", "مرة")} · ${ago(m.lastAt)}`} q={{ id: q.id, type: q.type, prompt: q.prompt, code: q.code, options: q.options, caseSensitive: q.caseSensitive }} />)}</div>)}
      {!open.length && <Empty>{fixed.length ? "حليت كل أخطائك. ممتاز!" : "ما عندك أخطاء للحين."}</Empty>}
      {fixed.length > 0 && <details className="faq"><summary>أسئلة حليتها ({fixed.length})</summary>{fixed.map(({ q }) => <p key={q.id}><Ic n="check" c="donec" /> <Rich>{q.prompt}</Rich></p>)}</details>}</div></section>
  );
}
