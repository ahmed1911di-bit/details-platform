import { and, asc, eq } from "drizzle-orm";
import { CodeShown } from "@/components/answer";
import { Seen } from "@/components/seen";
import { AcceptForm, CodeGrade, CaseSwitch, Do } from "@/components/admin/forms";
import { Denied, guard, Title } from "@/components/admin/guard";
import { Numbered } from "@/components/code";
import { FileButton } from "@/components/pdf";
import { Pics, Rich } from "@/components/qx";
import { QTYPE } from "@/lib/labels";
import { Bd, Empty, Ic } from "@/components/ui";
import { answers, courses, db, items, pendingReviews, questions, users } from "@/db";
import Link from "next/link";
import { TabLinks } from "@/components/tabs";
import { ago } from "@/lib/fmt";
import { manual } from "@/lib/grade";
export const metadata = { title: "إجابات للمراجعة" };
export default async function Page({ searchParams }: { searchParams: Promise<{ c?: string; k?: string }> }) {
  if (!(await guard("answers"))) return <Denied />;
  const { c: ck, k } = await searchParams,
    all = await db
      .select({
        p: pendingReviews,
        q: questions,
        x: { auto: answers.auto, points: answers.points },
        quiz: items.title,
        who: users.name,
        course: courses.name,
        slug: courses.slug,
        pos: courses.position,
      })
      .from(pendingReviews)
      .innerJoin(questions, eq(questions.id, pendingReviews.questionId))
      .innerJoin(items, eq(items.id, questions.itemId))
      .innerJoin(courses, eq(courses.id, items.courseId))
      .innerJoin(users, eq(users.id, pendingReviews.userId))
      .leftJoin(
        answers,
        and(
          eq(answers.attemptId, pendingReviews.attemptId),
          eq(answers.questionId, pendingReviews.questionId),
        ),
      )
      .where(eq(pendingReviews.status, "pending"))
      .orderBy(asc(pendingReviews.createdAt))
      .limit(300);
  const cs = [...Map.groupBy(all, (x) => x.slug)]
      .map(([slug, v]) => ({ slug, name: v[0].course, pos: v[0].pos, n: v.length }))
      .sort((a, b) => a.pos - b.pos),
    mine = all.filter((x) => !ck || x.slug === ck).sort((a, b) => a.pos - b.pos),
    marks = mine.filter((x) => manual(x.q.type)),
    near = mine.filter((x) => !manual(x.q.type)),
    tab = k === "near" || (!k && !marks.length && near.length) ? "near" : "marks";
  const codes = tab === "marks" ? marks : [],
    l = tab === "near" ? near : [],
    link = (o: { c?: string; k?: string }) =>
      `/admin/answers?${new URLSearchParams(Object.entries({ c: ck, k: tab, ...o }).filter(([, v]) => v) as [string, string][])}`;
  return (
    <>
      <Seen what="answers" />
      <Title t="إجابات للمراجعة" />
      {all.length > 0 && (
        <>
          <TabLinks
            list={[
              { href: link({ k: "marks" }), label: `تحتاج تصحيحك (${marks.length})`, on: tab === "marks" },
              { href: link({ k: "near" }), label: `قريبة من الصح (${near.length})`, on: tab === "near" },
            ]}
          />
          <TabLinks
            cls="fchips"
            label="المادة"
            list={[
              {
                href: link({ c: "" }),
                label: (
                  <>
                    كل المواد <b>{all.length}</b>
                  </>
                ),
                on: !ck,
              },
              ...cs.map((c) => ({
                href: link({ c: c.slug }),
                label: (
                  <>
                    <Bd>{c.name}</Bd> <b>{c.n}</b>
                  </>
                ),
                on: ck === c.slug,
              })),
            ]}
          />
          <p className="sm mut" style={{ margin: 0 }}>
            {tab === "marks"
              ? "أسئلة الكود والمقالي: اقرأ الحل وحط درجته، وتوصل الطالب بإشعار."
              : "إجابات قريبة من المقبولة وما طابقتها. إذا هي صح بصيغة ثانية اعتمدها، وتتعدل درجة كل من كتبها."}
          </p>
        </>
      )}
      {codes.map(({ p, q, x, quiz, who, course }) => (
        <div className="card" key={p.id}>
          <div className="row">
            <span className="chip pri">{QTYPE[q.type]}</span>
            <b>
              <Bd>{course}</Bd> › <Bd>{quiz}</Bd>
            </b>
            <span className="sp" />
            <span className="sm mut">
              {who ?? "طالب"} · {ago(p.createdAt)}
            </span>
          </div>
          <p style={{ margin: "10px 0", whiteSpace: "pre-wrap", fontWeight: 700 }}>
            <Rich>{q.prompt}</Rich>
          </p>
          <Pics ids={q.x.img?.q} />
          {q.fileMediaId && (
            <div style={{ marginBottom: 12 }}>
              <FileButton itemId={q.itemId!} mediaId={q.fileMediaId} label="ورقة السؤال" sub="PDF" open />
            </div>
          )}
          <CodeShown v={p.value} />
          {x?.auto?.code && (
            <div
              className={`alert ${x.auto.code.ok ? "ok" : "bad"} sm`}
              style={{ display: "block", marginTop: 10 }}
            >
              <b>
                صححه Java: {x.points} من {q.points}.
              </b>{" "}
              {x.auto.code.ok
                ? x.auto.code.same === false
                  ? "الكود يشتغل، بس مخرجه يختلف عن الحل النموذجي."
                  : "الكود يشتغل."
                : "الكود فيه ايرور."}{" "}
              الدرجة وصلت الطالب، وتقدر تعدّلها.
            </div>
          )}
          {q.accepted[0] && (
            <details style={{ marginTop: 10 }}>
              <summary className="sumx">
                <span>{q.type === "essay" ? "الإجابة النموذجية" : "الحل النموذجي"}</span>
                <Ic n="chev" />
              </summary>
              {q.type === "essay" ? (
                <p className="essay">
                  <Rich>{q.accepted[0]}</Rich>
                </p>
              ) : (
                <Numbered code={q.accepted[0]} />
              )}
            </details>
          )}
          <CodeGrade id={p.id} max={q.points} was={x?.auto ? x.points : undefined} />
        </div>
      ))}
      {[...Map.groupBy(l, (x) => x.q.id).values()].map((g) => {
        const { q, quiz, course } = g[0];
        return (
          <div className="card" key={q.id}>
            <div className="row">
              <span className="chip">{QTYPE[q.type]}</span>
              <b>
                <Bd>{course}</Bd> › <Bd>{quiz}</Bd>
              </b>
              <span className="sp" />
              <CaseSwitch questionId={q.id} on={q.caseSensitive} />
            </div>
            <p style={{ margin: "10px 0", whiteSpace: "pre-wrap" }}>
              <Rich>{q.prompt}</Rich>
            </p>
            <details>
              <summary className="sumx">
                <span>عرض الكود</span>
                <Ic n="chev" />
              </summary>
              <Numbered code={q.code} />
            </details>
            <div className="row sm" style={{ marginBottom: 8 }}>
              <span>المقبولة{q.type === "error" && ` (السطر ${q.errorLine})`}:</span>
              {q.accepted.map((a) => (
                <code className="acc" dir="ltr" key={a} style={{ whiteSpace: "pre-wrap" }}>
                  {a}
                </code>
              ))}
            </div>
            {g.map(({ p, who }) => (
              <div className="pend" key={p.id}>
                <div style={{ flex: "1 1 220px" }}>
                  <div className="xs mut">
                    {who ?? "طالب"} · {ago(p.createdAt)}
                  </div>
                  <pre className="ans" dir="ltr">
                    {typeof p.value === "object" && p.value && "fix" in p.value
                      ? p.value.fix
                      : String(p.value)}
                  </pre>
                </div>
                <Do name="answerAccept" input={{ id: p.id }} ok="اعتمدنا الإجابة وتعدّلت الدرجة" cls="btn pri">
                  قبول
                </Do>
                <Do name="answerReject" input={{ id: p.id }} ok="رفضنا الإجابة">
                  رفض
                </Do>
              </div>
            ))}
            <details style={{ marginTop: 10 }}>
              <summary className="sumx">
                <span>إضافة إجابة مقبولة يدويًا</span>
                <Ic n="chev" />
              </summary>
              <AcceptForm questionId={q.id} />
            </details>
          </div>
        );
      })}
      {all.length > 0 && !codes.length && !l.length && <Empty>ما فيه شيء هنا.</Empty>}
      {!all.length && <Empty>ما فيه إجابات تنتظر المراجعة.</Empty>}
    </>
  );
}
