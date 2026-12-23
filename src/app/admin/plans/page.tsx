import Link from "next/link";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { DayEdit, Do, PlanEdit, PlanForm } from "@/components/admin/forms";
import { Denied, guard, Title } from "@/components/admin/guard";
import { Bd, Empty, Ic } from "@/components/ui";
import { db, examDates, studyPlans } from "@/db";
import { allCourses, publicTree } from "@/lib/content";
import { days, daysUntil, elements } from "@/lib/fmt";
export const metadata = { title: "خطط المذاكرة" };
export default async function Page({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  if (!(await guard("plans"))) return <Denied />;
  const [{ course }, cs] = await Promise.all([searchParams, allCourses()]), c = cs.find((x) => x.slug === course) ?? cs.find((x) => x.slug === "java-2") ?? cs[0];
  if (!c) return <Empty>ما فيه مواد للحين.</Empty>;
  const [l, t, plans] = await Promise.all([db.select({ e: examDates, p: studyPlans }).from(examDates).leftJoin(studyPlans, eq(studyPlans.id, examDates.planId)).where(eq(examDates.courseId, c.id)).orderBy(asc(examDates.day)), publicTree(c), db.select().from(studyPlans).where(and(eq(studyPlans.courseId, c.id), isNotNull(studyPlans.sectionId)))]);
  const tree = t.sections.filter((s) => s.items.length && s.kind !== "end").map((s) => ({ title: s.title, items: s.items.map((i) => ({ id: i.id, title: i.title })) }));
  const next = l.filter(({ e }) => daysUntil(e.day) >= 0), old = l.filter(({ e }) => daysUntil(e.day) < 0).reverse(), exams = t.sections.filter((s) => s.kind === "exams");
  const row = ({ e, p }: (typeof l)[number]) => { const n = daysUntil(e.day); return <div className="uline" key={e.id}><div style={{ flex: "1 1 200px" }}><b><Bd>{e.name}</Bd></b><div className="xs mut">{p ? <><Bd>{p.title}</Bd>{p.itemIds.length > 0 && ` · ${elements(p.itemIds.length)}`}</> : "بدون خطة"}</div></div><span className={`chip ${n < 0 ? "" : "warn"}`}>{n < 0 ? "انتهى" : n === 0 ? "اليوم" : `بعد ${days(n)}`}</span><DayEdit id={e.id} day={e.day} /><Do name="planDelete" input={{ id: e.id }} ok="انحذف الموعد" cls="btn danger" confirm={{ t: "حذف الموعد", m: "ينحذف موعد الاختبار وخطته. الدروس نفسها ما تتأثر." }}>حذف</Do></div>; };
  return <><Title t="خطط المذاكرة" sub="اختر المادة، وتطلع لك مواعيدها وخططها لحالها." />
    <div className="tabs">{cs.map((x) => <Link key={x.id} className={x.id === c.id ? "on" : ""} href={`/admin/plans?course=${x.slug}`}><Bd>{x.name}</Bd></Link>)}</div>
    <div className="card"><h2 style={{ fontSize: 18 }}>المواعيد القادمة</h2>{next.length ? next.map(row) : <p className="mut sm" style={{ margin: 0 }}>ما فيه موعد قادم. أضف الموعد ويطلع للطلاب كعدّاد تنازلي.</p>}</div>
    <details className="card acc"><summary><Ic n="plus" /><b>إضافة موعد اختبار</b><span className="chev"><Ic n="chev" /></span></summary><PlanForm key={c.id} courseId={c.id} saved={plans.map((x) => ({ id: x.id, title: x.title }))} tree={tree} /></details>
    {exams.length > 0 && <div className="card"><h2 style={{ fontSize: 18 }}>خطة كل اختبار</h2><p className="mut sm">تظهر للمشتركين أعلى قسم الاختبار، مثل الرسالة المثبتة في القناة.</p>{exams.map((s) => { const p = plans.find((x) => x.sectionId === s.id); return <div className="uline" key={s.id}><b style={{ flex: "1 1 160px" }}><Bd>{s.title}</Bd></b><span className={`chip ${p?.body ? "ok" : ""}`}>{p?.body ? "مكتوبة" : "فاضية"}</span><PlanEdit sectionId={s.id} title={`خطة ${s.title}`} body={p?.body ?? ""} itemIds={p?.itemIds ?? []} tree={tree} /></div>; })}</div>}
    {old.length > 0 && <details className="card acc"><summary><b>مواعيد انتهت ({old.length})</b><span className="chev"><Ic n="chev" /></span></summary>{old.map(row)}</details>}</>;
}
