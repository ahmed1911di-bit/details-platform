import Link from "next/link";
import { asc, eq, sql } from "drizzle-orm";
import { Do, ExamDateForm, Pop } from "@/components/admin/forms";
import { HiddenChip, HideBtn } from "@/components/admin/hide";
import { Denied, guard, Title } from "@/components/admin/guard";
import { PlanNew } from "@/components/admin/plan-edit";
import { TabLinks } from "@/components/tabs";
import { Bd, Empty, Ic } from "@/components/ui";
import { db, examDates, sections, studyPlans } from "@/db";
import { allCourses, loadTree } from "@/lib/content";
import { count, examLeft, examWhen, today } from "@/lib/fmt";
import { isHead, planOf } from "@/lib/plan";
import { bankCounts, pickSecs } from "@/lib/plan-pick";
export const metadata = { title: "خطط المذاكرة والمواعيد" };
export default async function Page({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  if (!(await guard("plans"))) return <Denied />;
  const [{ course }, cs] = await Promise.all([searchParams, allCourses()]),
    c = cs.find((x) => x.slug === course) ?? cs[0];
  if (!c) return <Empty>ما فيه مواد للحين.</Empty>;
  const [secs, banks, dates, plans] = await Promise.all([
    loadTree(c, { drafts: true }).then(pickSecs),
    bankCounts(c.id),
    db
      .select()
      .from(examDates)
      .where(eq(examDates.courseId, c.id))
      .orderBy(asc(examDates.day), sql`${examDates.time} nulls first`),
    db
      .select({ p: studyPlans, section: sections.title })
      .from(studyPlans)
      .leftJoin(sections, eq(sections.id, studyPlans.sectionId))
      .where(eq(studyPlans.courseId, c.id))
      .orderBy(asc(sections.position), asc(studyPlans.createdAt)),
  ]);
  const day = today(),
    next = dates.filter((e) => e.day >= day),
    old = dates.filter((e) => e.day < day).reverse(),
    names = plans.map(({ p }) => ({ id: p.id, title: p.title }));
  const row = (e: (typeof dates)[number]) => (
    <div className="uline" key={e.id}>
      <div style={{ flex: "1 1 200px" }}>
        <b>
          <Bd>{e.name}</Bd>
        </b>
        <div className="xs mut">
          {examWhen(e.day, e.time)}
          {e.planId && (
            <>
              {" "}
              · <Bd>{names.find((p) => p.id === e.planId)?.title}</Bd>
            </>
          )}
        </div>
      </div>
      <span className={`chip ${e.day < day ? "" : "warn"}`}>{examLeft(e.day, e.time)}</span>
      <Pop
        cls="btn"
        icon="edit"
        label="تعديل"
        title={
          <>
            موعد <Bd>{e.name}</Bd>
          </>
        }
      >
        <ExamDateForm courseId={c.id} plans={names} e={e} />
      </Pop>
      <Do
        name="examDateDelete"
        input={{ id: e.id }}
        ok="انحذف الموعد"
        cls="btn icon danger"
        label={`حذف موعد ${e.name}`}
        confirm={{ t: "حذف الموعد", m: "ينحذف الموعد بس. الخطة تبقى." }}
      >
        <Ic n="trash" />
      </Do>
    </div>
  );
  return (
    <>
      <Title
        t="خطط المذاكرة والمواعيد"
        sub="المواعيد تطلع للطالب كتنبيه، ومعها زر يفتح خطة المذاكرة في صفحة لحالها."
      />
      <TabLinks
        list={cs.map((x) => ({ href: `/admin/plans?course=${x.slug}`, label: x.name, on: x.id === c.id }))}
      />
      <div className="card">
        <div className="row">
          <h2 style={{ fontSize: 18, margin: 0 }}>المواعيد القادمة</h2>
          <span className="sp" />
          <Pop
            key={c.id}
            label="موعد جديد"
            title={
              <>
                موعد اختبار في <Bd>{c.name}</Bd>
              </>
            }
          >
            <ExamDateForm courseId={c.id} plans={names} />
          </Pop>
        </div>
        {next.length ? (
          next.map(row)
        ) : (
          <p className="mut sm" style={{ margin: "10px 0 0" }}>
            ما فيه موعد قادم.
          </p>
        )}
        {old.length > 0 && (
          <details className="more">
            <summary>مواعيد انتهت ({old.length})</summary>
            {old.map(row)}
          </details>
        )}
      </div>
      <div className="card">
        <div className="row">
          <h2 style={{ fontSize: 18, margin: 0 }}>الخطط</h2>
          <span className="sp" />
          <Pop
            key={c.id}
            label="خطة جديدة"
            title={
              <>
                خطة جديدة في <Bd>{c.name}</Bd>
              </>
            }
          >
            <PlanNew courseId={c.id} secs={secs} banks={banks} />
          </Pop>
        </div>
        {plans.map(({ p, section }) => {
          const { intro, steps } = planOf(p);
          return (
            <div className="uline" key={p.id}>
              <div style={{ flex: "1 1 200px" }}>
                <b>
                  <Bd>{p.title}</Bd>
                </b>
                <div className="xs mut">
                  {section ? (
                    <>
                      تطلع في قسم <Bd>{section}</Bd>
                    </>
                  ) : dates.some((e) => e.planId === p.id) ? (
                    "مربوطة بموعد"
                  ) : (
                    "ما هي مربوطة بقسم ولا موعد"
                  )}
                </div>
              </div>
              <span className={`chip ${steps.length || intro ? "ok" : ""}`}>
                {steps.length
                  ? count(
                      steps.filter((s) => !isHead(s)).length || 1,
                      "خطوة واحدة",
                      "خطوتان",
                      "خطوات",
                      "خطوة",
                    )
                  : intro
                    ? "نص بدون خطوات"
                    : "فاضية"}
              </span>
              {p.hidden && <HiddenChip own />}
              <HideBtn kind="plan" id={p.id} name={p.title} hidden={p.hidden} />
              <Link className="btn" href={`/admin/plans/${p.id}`}>
                <Ic n="edit" /> تعديل
              </Link>
            </div>
          );
        })}
        {!plans.length && (
          <p className="mut sm" style={{ margin: "10px 0 0" }}>
            ما فيه خطط لهذه المادة للحين.
          </p>
        )}
      </div>
    </>
  );
}
