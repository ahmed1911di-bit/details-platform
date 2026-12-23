import Link from "next/link";
import { eq, inArray } from "drizzle-orm";
import { answers, db, questions, quizzes } from "@/db";
import type { User } from "@/lib/auth";
import { quizAttempts } from "@/lib/content";
import { count, fdatetime, questionsN } from "@/lib/fmt";
import { gradeBlanks } from "@/lib/grade";
import { QTYPE } from "@/lib/labels";
import { liveQuestions, openAttempt } from "@/lib/quiz";
import { CodeBlanks } from "./blanks";
import { Numbered } from "./code";
import { Rich, RunQuiz, StartQuiz } from "./quiz";
import { Ic, Ring } from "./ui";

/** الاختبار القصير كامل داخل صفحة الدرس: البداية، والحل، والنتيجة */
export async function QuizPanel({ id, user, r }: { id: string; user: User | null; r?: string }) {
  const [qz] = await db.select().from(quizzes).where(eq(quizzes.itemId, id));
  if (user && user.role !== "student") return <div className="card"><p>الاختبار يحله الطلاب. تقدر تعدّل أسئلته وطريقة عرضها من لوحة التحكم.</p><Link className="btn pri" href={`/admin/quizzes/${id}`}>تعديل الأسئلة</Link></div>;

  const open = user ? await openAttempt(user.id, id) : null;
  if (open) {
    const qs = (await liveQuestions(id)).filter((q) => open.questionIds.includes(q.id));
    // لا تخرج الإجابات الصحيحة ولا الشرح للمتصفح أثناء الحل
    return <div id="quiz" className="qhost"><RunQuiz key={open.id} itemId={id} attemptId={open.id} oneByOne={qz.oneByOne} leftMs={open.endsAt.getTime() - Date.now()} draft={open.draft} qs={qs.map((q) => ({ id: q.id, type: q.type, prompt: q.prompt, code: q.code, options: q.options, caseSensitive: q.caseSensitive }))} /></div>;
  }
  const tries = user ? await quizAttempts(user.id, id) : [];
  const history = user && <div className="card" style={{ marginTop: 16 }}><h2 style={{ fontSize: 18 }}>سجل المحاولات</h2>{tries.length ? <table className="stack"><thead><tr><th>المحاولة</th><th>التاريخ</th><th>النتيجة</th><th className="num">الدرجة</th><th /></tr></thead><tbody>{tries.map((a, k) => <tr key={a.id}><td data-l="المحاولة">{tries.length - k}</td><td data-l="التاريخ">{fdatetime(a.submittedAt!)}{a.auto && " · انتهى الوقت"}</td><td data-l="النتيجة"><span className={`chip ${a.passed ? "ok" : "bad"}`}>{a.passed ? "ناجح" : "لم تجتز"}</span></td><td className="num" data-l="الدرجة">{a.score} من {a.total}</td><td><Link className="btn" scroll={false} href={`/lesson/${id}?r=${a.id}`}>الإجابات</Link></td></tr>)}</tbody></table> : <p className="mut sm" style={{ margin: 0 }}>ما عندك محاولات سابقة.</p>}</div>;

  const a = r ? tries.find((x) => x.id === r) : undefined;
  if (a) {
    const [ans, qs] = await Promise.all([db.select().from(answers).where(eq(answers.attemptId, a.id)), a.questionIds.length ? db.select().from(questions).where(inArray(questions.id, a.questionIds)) : []]);
    const list = a.questionIds.map((k) => ({ q: qs.find((q) => q.id === k), x: ans.find((n) => n.questionId === k) })).filter((k) => k.q && k.x) as { q: (typeof qs)[number]; x: (typeof ans)[number] }[];
    const wrong = a.total - a.score;
    return (
      <div id="quiz" className="qhost">
        {a.auto && <div className="alert warn" style={{ marginBottom: 12 }}><Ic n="timer" /> انتهى الوقت وتسلّمت إجاباتك تلقائيًا.</div>}
        <div className="card row" style={{ marginBottom: 16 }}><Ring p={a.total ? (a.score / a.total) * 100 : 0}><bdi dir="ltr">{a.score}/{a.total}</bdi></Ring><div style={{ flex: "1 1 200px" }}><b style={{ fontSize: 18 }}>{a.passed ? (wrong ? "ناجح! راجع أخطاءك تحت" : "ممتاز! كل إجاباتك صحيحة") : `ما وصلت نسبة النجاح (${qz.passPercent}%)`}</b><div className="sm mut">درجتك {a.score} من {a.total}{wrong > 0 && ". الأسئلة الغلط انضافت لأخطائي"}</div></div><StartQuiz itemId={id} again />{wrong > 0 && <Link className="btn" href="/mistakes"><Ic n="repeat" /> أخطائي</Link>}</div>
        {list.map(({ q, x }, n) => { const v = x.value, fix = typeof v === "object" && v && "line" in v ? v : null; return (
          <article className="card q" key={q.id}><div className="row" style={{ marginBottom: 6 }}><span className="chip">{QTYPE[q.type]}</span><span className="sp" /><span className={`chip ${x.correct ? "ok" : "bad"}`}><Ic n={x.correct ? "check" : "x"} /> {x.correct ? "صحيحة" : "خاطئة"}</span></div><div style={{ fontWeight: 700, whiteSpace: "pre-wrap" }}>السؤال {n + 1}: <Rich>{q.prompt}</Rich></div>{q.code && q.type !== "complete" && <Numbered code={q.code} />}
            {q.type === "complete" && (() => { const mine = typeof v === "object" && v && "blanks" in v ? v.blanks : []; return <><CodeBlanks code={q.code} values={mine} marks={gradeBlanks(q, v)} />{!x.correct && <div className="alert ok sm" style={{ display: "block" }}><b>الإجابات الصحيحة:</b> <ol style={{ margin: "4px 0 0", paddingInlineStart: 22 }}>{q.accepted.map((a, k) => <li key={k}><code dir="ltr" style={{ unicodeBidi: "isolate" }}>{a.split("\n")[0]}</code></li>)}</ol></div>}</>; })()}
            {q.type === "mcq" ? q.options.map((o, k) => <div key={k} className={`opt ${k === q.correctIndex ? "right" : v === k ? "wrong" : ""}`} style={{ cursor: "default" }}><span style={{ flex: 1 }}><Rich>{o}</Rich></span>{k === q.correctIndex ? <span className="sm">الصحيحة</span> : v === k && <span className="sm">إجابتك</span>}</div>)
              : q.type !== "complete" && <div className="cmp"><div><span className="xs mut">إجابتك{q.type === "error" && fix?.line ? ` (السطر ${fix.line})` : ""}</span><pre className={`ans ${x.correct ? "good" : "badc"}`} dir="ltr">{(q.type === "error" ? fix?.fix : (v as string)) || "—"}</pre></div>{!x.correct && <div><span className="xs mut">الإجابة الصحيحة{q.type === "error" && ` (السطر ${q.errorLine})`}</span><pre className="ans good" dir="ltr">{q.accepted[0]}</pre></div>}</div>}
            {q.explanation && <div className={`alert ${x.correct ? "ok" : "info"}`} style={{ marginTop: 10, display: "block", whiteSpace: "pre-wrap" }}><Rich>{q.explanation}</Rich></div>}
            {q.lessonItemId && <Link className="btn" style={{ marginTop: 10 }} href={`/lesson/${q.lessonItemId}`}>الدرس اللي يشرح الفكرة</Link>}</article>); })}
        {history}</div>
    );
  }
  const qs = await liveQuestions(id), kinds = [...new Set(qs.map((q) => QTYPE[q.type]))].join("، ");
  return (
    <div id="quiz" className="qhost"><div className="card qstart"><span className="tic t-quiz" style={{ width: 56, height: 56 }}><Ic n="timer" /></span>
      <div className="grid" style={{ gap: 10, width: "100%", gridTemplateColumns: "repeat(3,minmax(0,1fr))" }}>{[["الأسئلة", questionsN(qs.length)], ["المدة", qz.minutes === 1 ? "دقيقة واحدة" : count(qz.minutes, "", "دقيقتان", "دقائق", "دقيقة")], ["النجاح من", `${qz.passPercent}%`]].map(([l, x]) => <div className="kpi2" key={l}><span className="xs mut">{l}</span><b>{x}</b></div>)}</div>
      <ul className="sm" style={{ textAlign: "start", margin: "4px 0" }}><li>أنواع الأسئلة: {kinds}.</li><li>المؤقت يبدأ لما تضغط «ابدأ»، وما يوقف لو طلعت من الصفحة.</li><li>إذا خلص الوقت تتسلّم إجاباتك تلقائيًا.</li><li>المسافات الزايدة والفاصلة المنقوطة الناقصة ما تأثر على التصحيح.</li><li>المحاولات غير محدودة، والأسئلة الغلط تنضاف لأخطائي.</li></ul>
      {!user ? <Link className="btn pri big" href={`/login?next=/lesson/${id}`}>سجّل دخولك وابدأ</Link> : qs.length ? <StartQuiz itemId={id} /> : <p className="mut">الاختبار ما فيه أسئلة للحين.</p>}</div>{history}</div>
  );
}
