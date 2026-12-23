import Link from "next/link";
import { asc, eq, sql } from "drizzle-orm";
import { Denied, guard, Title } from "@/components/admin/guard";
import { STATUS_LABEL } from "@/lib/status";
import { Bd, Empty } from "@/components/ui";
import { courses, db, items, quizzes, sections } from "@/db";
import { questionsN } from "@/lib/fmt";
export const metadata = { title: "الاختبارات القصيرة" };
export default async function Page() {
  if (!(await guard("quizzes"))) return <Denied />;
  const l = await db.select({ id: items.id, title: items.title, status: items.status, course: courses.name, section: sections.title, min: quizzes.minutes, pass: quizzes.passPercent, n: sql<number>`(select count(*)::int from questions q where q.item_id = items.id and q.deleted_at is null)`, tries: sql<number>`(select count(*)::int from attempts a where a.item_id = items.id and a.submitted_at is not null)`, won: sql<number>`(select count(*)::int from attempts a where a.item_id = items.id and a.passed)` })
    .from(quizzes).innerJoin(items, eq(items.id, quizzes.itemId)).innerJoin(sections, eq(sections.id, items.sectionId)).innerJoin(courses, eq(courses.id, items.courseId)).orderBy(asc(courses.position), asc(sections.position));
  return (
    <><Title t="الاختبارات القصيرة" sub="أضف الاختبار كعنصر من صفحة المحتوى، وابنِ أسئلته من هنا."><Link className="btn" href="/admin/content">إضافة اختبار</Link></Title>
      {l.length ? <div className="card" style={{ padding: 0, overflow: "hidden" }}><table className="stack"><thead><tr><th>الاختبار</th><th>الأسئلة</th><th>المدة</th><th>النجاح من</th><th>المحاولات</th><th>الحالة</th><th /></tr></thead><tbody>{l.map((q) => <tr key={q.id}><td data-l="الاختبار"><b><Bd>{q.title}</Bd></b><div className="xs mut"><Bd>{`${q.course} › ${q.section}`}</Bd></div></td><td data-l="الأسئلة">{q.n ? questionsN(q.n) : <span className="chip bad">بدون أسئلة</span>}</td><td data-l="المدة">{q.min} د</td><td data-l="النجاح من">{q.pass}%</td><td data-l="المحاولات">{q.tries}{q.tries > 0 && ` (نجح ${Math.round((q.won / q.tries) * 100)}%)`}</td><td data-l="الحالة"><span className="chip">{STATUS_LABEL[q.status]}</span></td><td><Link className="btn" href={`/admin/quizzes/${q.id}`}>الأسئلة</Link></td></tr>)}</tbody></table></div> : <Empty>ما فيه اختبارات للحين.</Empty>}</>
  );
}
