import { TabLinks } from "@/components/tabs";
import Link from "next/link";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { Do, Pop, Rename, SurveyQ } from "@/components/admin/forms";
import { Denied, guard, Kpi, Title } from "@/components/admin/guard";
import { Bar, Bd, Empty, Ic } from "@/components/ui";
import { db, surveyQuestions, surveyResponses } from "@/db";
import { allCourses } from "@/lib/content";
import { fdate } from "@/lib/fmt";
export const metadata = { title: "الاستبيانات" };
const T = { rating: "تقييم", choice: "اختيار", text: "نص حر" };
export default async function Page({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  if (!(await guard("surveys"))) return <Denied />;
  const [{ course }, cs] = await Promise.all([searchParams, allCourses()]),
    c = cs.find((x) => x.slug === course) ?? cs[0];
  const [qs, rs] = await Promise.all([
    db
      .select()
      .from(surveyQuestions)
      .where(and(eq(surveyQuestions.courseId, c.id), isNull(surveyQuestions.deletedAt)))
      .orderBy(asc(surveyQuestions.position)),
    db
      .select()
      .from(surveyResponses)
      .where(eq(surveyResponses.courseId, c.id))
      .orderBy(desc(surveyResponses.createdAt)),
  ]);
  return (
    <>
      <Title t="الاستبيانات" sub="الردود تظهر بدون أسماء.">
        <a className="btn" href={`/api/export/survey?course=${c.slug}`} download>
          <Ic n="dl" /> تصدير CSV
        </a>
        <Pop wide={false} label="سؤال جديد" title="سؤال جديد">
          <SurveyQ courseId={c.id} />
        </Pop>
      </Title>
      <TabLinks
        list={cs.map((x) => ({ href: `/admin/surveys?course=${x.slug}`, label: x.name, on: x.id === c.id }))}
      />
      <div className="grid g2">
        <Kpi l="عدد الردود" v={rs.length} />
        <Kpi
          l="آخر رد"
          v={<span style={{ fontSize: 20 }}>{rs[0] ? fdate(rs[0].createdAt) : "ما فيه للحين"}</span>}
        />
      </div>
      {qs.map((q) => {
        const v = rs.map((r) => r.answers[q.id]).filter(Boolean),
          opts = q.type === "rating" ? ["5", "4", "3", "2", "1"] : q.options;
        return (
          <div className="card" key={q.id}>
            <div className="row" style={{ marginBottom: 10 }}>
              <span className="chip">{T[q.type]}</span>
              <b style={{ flex: 1 }}>
                <Bd>{q.prompt}</Bd>
              </b>
              <Rename name="surveyEdit" id={q.id} field="prompt" value={q.prompt} title="تعديل السؤال" />
              <Do
                name="surveyDelete"
                input={{ id: q.id }}
                ok="انحذف السؤال"
                cls="btn icon danger"
                label="حذف السؤال"
                confirm={{ t: "حذف السؤال", m: "ينحذف السؤال من الاستبيان ونتائجه من هذه الصفحة." }}
              >
                <Ic n="trash" />
              </Do>
            </div>
            {!v.length ? (
              <p className="mut sm" style={{ margin: 0 }}>
                ما فيه ردود للحين.
              </p>
            ) : q.type === "text" ? (
              v.slice(0, 50).map((t, i) => (
                <p
                  className="sm"
                  key={i}
                  style={{ padding: "8px 0", borderBottom: "1px solid var(--line)", margin: 0 }}
                >
                  <Bd>{t}</Bd>
                </p>
              ))
            ) : (
              <>
                {q.type === "rating" && (
                  <div className="row">
                    <b style={{ fontSize: 28 }}>{(v.reduce((a, x) => a + +x, 0) / v.length).toFixed(1)}</b>
                    <span className="mut sm">متوسط من 5</span>
                  </div>
                )}
                {opts.map((o) => {
                  const n = v.filter((x) => x === o).length;
                  return (
                    <div className="hb" key={o}>
                      <span>
                        <Bd>{o}</Bd>
                      </span>
                      <Bar p={Math.round((n / v.length) * 100)} />
                      <span>{n}</span>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        );
      })}
      {!qs.length && <Empty>الاستبيان ما فيه أسئلة.</Empty>}
    </>
  );
}
