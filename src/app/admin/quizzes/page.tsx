import Link from "next/link";
import { and, asc, eq, sql } from "drizzle-orm";
import { Denied, guard, Title } from "@/components/admin/guard";
import { QuizNew } from "@/components/admin/quiz-place";
import { STATUS_LABEL } from "@/lib/status";
import { Bd, Empty, Ic } from "@/components/ui";
import { db, items, quizzes, sections } from "@/db";
import { coursesWithHidden } from "@/lib/content";
import { count, questionsN } from "@/lib/fmt";
import { quizPlaces } from "@/lib/quiz-places";
export const metadata = { title: "الاختبارات القصيرة" };
export default async function Page({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  if (!(await guard("quizzes"))) return <Denied />;
  const [{ course }, cs] = await Promise.all([searchParams, coursesWithHidden()]), c = cs.find((x) => x.slug === course) ?? cs.find((x) => x.slug === "java-2") ?? cs[0];
  if (!c) return <Empty>ما فيه مواد للحين.</Empty>;
  const [places, l] = await Promise.all([quizPlaces([c.id]), db.select({ id: items.id, title: items.title, status: items.status, secId: sections.id, section: sections.title, min: quizzes.minutes, live: quizzes.interactive, fin: sql<number>`(select count(*)::int from drills d join users u on u.id = d.user_id and u.role = 'student' where d.item_id = items.id and d.finished_at is not null)`, n: sql<number>`(select count(*)::int from questions q where q.item_id = items.id and q.deleted_at is null)`, tries: sql<number>`(select count(*)::int from attempts a where a.item_id = items.id and a.submitted_at is not null)`, avg: sql<number | null>`(select round(100.0 * sum(a.score) / nullif(sum(a.total), 0))::int from attempts a where a.item_id = items.id and a.submitted_at is not null)` })
    .from(quizzes).innerJoin(items, eq(items.id, quizzes.itemId)).innerJoin(sections, eq(sections.id, items.sectionId)).where(and(eq(items.courseId, c.id))).orderBy(asc(sections.position), asc(items.position))]);
  return (
    <><Title t="الاختبارات القصيرة" sub="أضف الاختبار من هنا وحدد وين يطلع، ثم اكتب أسئلته وانشره." />
      <div className="tabs">{cs.map((x) => <Link key={x.id} className={x.id === c.id ? "on" : ""} href={`/admin/quizzes?course=${x.slug}`}><Bd>{x.name}</Bd></Link>)}</div>
      <details className="card acc" open={!l.length}><summary><Ic n="plus" /><b>إضافة اختبار في <Bd>{c.name}</Bd></b><span className="chev"><Ic n="chev" /></span></summary><QuizNew key={c.id} places={places} /></details>
      {[...Map.groupBy(l, (q) => q.secId).values()].map((g) => <div className="card" key={g[0].secId}><h2 style={{ fontSize: 18 }}><Bd>{g[0].section}</Bd></h2>{g.map((q) => <div className="uline" key={q.id}><div style={{ flex: "1 1 220px" }}><b><Bd>{q.title}</Bd></b><div className="xs mut">{q.live ? <>تدريب تفاعلي{q.fin > 0 && ` · خلّصه ${count(q.fin, "طالب واحد", "طالبان", "طلاب", "طالبًا")}`}</> : <>{q.min} دقيقة</>}{!q.live && q.tries > 0 && ` · ${q.tries} محاولة، متوسط الدرجات ${q.avg ?? 0}%`}</div></div>{q.n ? <span className="sm">{questionsN(q.n)}</span> : <span className="chip bad">بدون أسئلة</span>}<span className={`chip ${q.status === "published" ? "ok" : ""}`}>{STATUS_LABEL[q.status]}</span><Link className="btn" href={`/admin/quizzes/${q.id}`}>فتح</Link></div>)}</div>)}
      {!l.length && <Empty>ما فيه اختبارات في هذه المادة للحين.</Empty>}</>
  );
}
