import { asc, eq } from "drizzle-orm";
import { CodeShown } from "@/components/answer";
import { Seen } from "@/components/seen";
import { AcceptForm, CodeGrade, CaseSwitch, Do } from "@/components/admin/forms";
import { Denied, guard, Title } from "@/components/admin/guard";
import { Numbered } from "@/components/code";
import { FileButton } from "@/components/pdf";
import { Rich } from "@/components/quiz";
import { QTYPE } from "@/lib/labels";
import { Bd, Empty } from "@/components/ui";
import { db, items, pendingReviews, questions, users } from "@/db";
import { ago } from "@/lib/fmt";
export const metadata = { title: "إجابات للمراجعة" };
export default async function Page() {
  if (!(await guard("answers"))) return <Denied />;
  const all = await db.select({ p: pendingReviews, q: questions, quiz: items.title, who: users.name }).from(pendingReviews).innerJoin(questions, eq(questions.id, pendingReviews.questionId)).innerJoin(items, eq(items.id, questions.itemId)).innerJoin(users, eq(users.id, pendingReviews.userId)).where(eq(pendingReviews.status, "pending")).orderBy(asc(pendingReviews.createdAt)).limit(300), l = all.filter((x) => x.q.type !== "code"), codes = all.filter((x) => x.q.type === "code");
  return <><Seen what="answers" /><Title t="إجابات للمراجعة" sub="أسئلة الكود تصححها هنا وتحط درجتها. وتحتها إجابات قريبة من المقبولة وما طابقتها. إذا كانت صحيحة بصيغة ثانية اعتمدها، وتنضاف للمقبولة وتتعدل درجة كل من كتبها." />
    {codes.map(({ p, q, quiz, who }) => <div className="card" key={p.id}><div className="row"><span className="chip pri">{QTYPE.code}</span><b><Bd>{quiz}</Bd></b><span className="sp" /><span className="sm mut">{who ?? "طالب"} · {ago(p.createdAt)}</span></div><p style={{ margin: "10px 0", whiteSpace: "pre-wrap", fontWeight: 700 }}><Rich>{q.prompt}</Rich></p>{q.fileMediaId && <div style={{ marginBottom: 12 }}><FileButton itemId={q.itemId} mediaId={q.fileMediaId} label="ورقة السؤال" sub="PDF" open /></div>}<CodeShown v={p.value} />{q.accepted[0] && <details style={{ marginTop: 10 }}><summary style={{ cursor: "pointer", minHeight: 40 }}>الحل النموذجي</summary><Numbered code={q.accepted[0]} /></details>}<CodeGrade id={p.id} max={q.points} /></div>)}
    {[...Map.groupBy(l, (x) => x.q.id).values()].map((g) => { const { q, quiz } = g[0]; return <div className="card" key={q.id}><div className="row"><span className="chip">{QTYPE[q.type]}</span><b><Bd>{quiz}</Bd></b><span className="sp" /><CaseSwitch questionId={q.id} on={q.caseSensitive} /></div><p style={{ margin: "10px 0", whiteSpace: "pre-wrap" }}><Rich>{q.prompt}</Rich></p><details><summary style={{ cursor: "pointer", minHeight: 40 }}>عرض الكود</summary><Numbered code={q.code} /></details>
      <div className="row sm" style={{ marginBottom: 8 }}><span>المقبولة{q.type === "error" && ` (السطر ${q.errorLine})`}:</span>{q.accepted.map((a) => <code className="acc" dir="ltr" key={a} style={{ whiteSpace: "pre-wrap" }}>{a}</code>)}</div>
      {g.map(({ p, who }) => <div className="pend" key={p.id}><div style={{ flex: "1 1 220px" }}><div className="xs mut">{who ?? "طالب"} · {ago(p.createdAt)}</div><pre className="ans" dir="ltr">{typeof p.value === "object" && p.value && "fix" in p.value ? p.value.fix : String(p.value)}</pre></div><Do name="answerAccept" input={{ id: p.id }} ok="اعتمدنا الإجابة وتعدّلت الدرجة" cls="btn pri">قبول</Do><Do name="answerReject" input={{ id: p.id }} ok="رفضنا الإجابة">رفض</Do></div>)}
      <details style={{ marginTop: 10 }}><summary style={{ cursor: "pointer", minHeight: 40 }}>إضافة إجابة مقبولة يدويًا</summary><AcceptForm questionId={q.id} /></details></div>; })}
    {!all.length && <Empty>ما فيه إجابات تنتظر المراجعة.</Empty>}</>;
}
