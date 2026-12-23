import { desc, eq, isNotNull } from "drizzle-orm";
import { DayEdit, Do, PlanEdit, PlanForm } from "@/components/admin/forms";
import { Denied, guard, Title } from "@/components/admin/guard";
import { Bd, Empty } from "@/components/ui";
import { db, examDates, studyPlans } from "@/db";
import { allCourses, publicTree } from "@/lib/content";
import { days, daysUntil, elements } from "@/lib/fmt";
export const metadata = { title: "خطط المذاكرة" };
export default async function Page() {
  if (!(await guard("plans"))) return <Denied />;
  const cs = await allCourses(), [l, trees, plans] = await Promise.all([db.select({ e: examDates, p: studyPlans }).from(examDates).leftJoin(studyPlans, eq(studyPlans.id, examDates.planId)).orderBy(desc(examDates.day)), Promise.all(cs.map(publicTree)), db.select().from(studyPlans).where(isNotNull(studyPlans.sectionId))]);
  const tree = Object.fromEntries(trees.map((t) => [t.course.id, t.sections.filter((s) => s.items.length && s.kind !== "end").map((s) => ({ title: s.title, items: s.items.map((i) => ({ id: i.id, title: i.title })) }))]));
  return <><Title t="خطط المذاكرة" sub="موعد الاختبار يظهر كعدّاد تنازلي في صفحة المادة ولوحة الطالب، ويختفي بعد موعده." />
    {l.length ? <div className="card">{l.map(({ e, p }) => { const n = daysUntil(e.day); return <div className="uline" key={e.id}><div style={{ flex: "1 1 200px" }}><b><Bd>{`${e.name} ${cs.find((c) => c.id === e.courseId)?.name ?? ""}`}</Bd></b><div className="xs mut">{p ? <><Bd>{p.title}</Bd> · {elements(p.itemIds.length)}</> : "بدون خطة"}</div></div><span className={`chip ${n < 0 ? "" : "warn"}`}>{n < 0 ? "انتهى" : n === 0 ? "اليوم" : `بعد ${days(n)}`}</span><DayEdit id={e.id} day={e.day} /><Do name="planDelete" input={{ id: e.id }} ok="انحذف الموعد" cls="btn danger" confirm={{ t: "حذف الموعد", m: "ينحذف موعد الاختبار وخطته. الدروس نفسها ما تتأثر." }}>حذف</Do></div>; })}</div> : <Empty>ما فيه مواعيد للحين.</Empty>}
    <div className="card"><h2 style={{ fontSize: 18 }}>خطط أقسام الاختبارات</h2><p className="mut sm">تظهر للمشتركين أعلى كل قسم اختبار، مثل الرسالة المثبتة في القناة.</p>{trees.flatMap((t) => t.sections.filter((s) => s.kind === "exams").map((s) => { const p = plans.find((x) => x.sectionId === s.id); return <div className="uline" key={s.id}><div style={{ flex: "1 1 200px" }}><b><Bd>{`${t.course.name} | ${s.title}`}</Bd></b><div className="xs mut">{p?.body ? "الخطة مكتوبة" : "ما فيها خطة"}{p?.itemIds.length ? ` · ${elements(p.itemIds.length)}` : ""}</div></div><PlanEdit sectionId={s.id} title={`خطة ${s.title}`} body={p?.body ?? ""} itemIds={p?.itemIds ?? []} tree={tree[t.course.id]} /></div>; }))}</div>
    <PlanForm courses={cs.map((c) => ({ id: c.id, name: c.name }))} saved={plans.map((x) => ({ id: x.id, courseId: x.courseId, title: x.title }))} tree={tree} /></>;
}
