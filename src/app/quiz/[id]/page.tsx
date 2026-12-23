import type { Metadata } from "next";
import Link from "next/link";
import { eq, inArray } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { Numbered } from "@/components/code";
import { QTYPE, Rich, RunQuiz, StartQuiz } from "@/components/quiz";
import { Bd, Ic, Lock, NeedLogin, Ring } from "@/components/ui";
import { answers, db, questions, quizzes } from "@/db";
import { currentUser } from "@/lib/auth";
import { accessTo, courseById, getItem, quizAttempts } from "@/lib/content";
import { count, fdatetime, questionsN } from "@/lib/fmt";
import { liveQuestions, openAttempt } from "@/lib/quiz";
export const metadata: Metadata = { title: "اختبار قصير", robots: { index: false } };

export default async function Quiz({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ r?: string }> }) {
  const [{ id }, { r }, user] = await Promise.all([params, searchParams, currentUser()]), i = await getItem(id);
  if (!i || i.type !== "quiz") notFound();
  const access = await accessTo(user, i), c = (await courseById(i.courseId))!;
  if (access === "hidden") notFound();
  if (!user) return <NeedLogin next={`/quiz/${id}`} />;
  if (access !== "open") return <Lock title={i.title}><p className="mut">{access === "soon" ? "هذا الاختبار ما نزل للحين." : "الاختبار للمشتركين في المادة."}</p>{access === "locked" && <Link className="btn pri big" href={`/checkout/${c.slug}`}>اشترك الآن</Link>}</Lock>;
  const crumbs = <nav className="crumbs" aria-label="مسار التنقل"><Link href={`/courses/${c.slug}`}><Bd>{c.name}</Bd></Link><span>›</span><Link href={`/lesson/${id}`}><Bd>{i.title}</Bd></Link></nav>;
  const [qz] = await db.select().from(quizzes).where(eq(quizzes.itemId, id));
  if (user.role !== "student") return <section className="band"><div className="wrap" style={{ maxWidth: 820 }}>{crumbs}<div className="card"><p>الاختبار يحله الطلاب. تقدر تعدّل أسئلته من لوحة التحكم.</p><Link className="btn pri" href={`/admin/quizzes/${id}`}>تعديل الأسئلة</Link></div></div></section>;

  const open = await openAttempt(user.id, id);
  if (open) {
    const qs = (await liveQuestions(id)).filter((q) => open.questionIds.includes(q.id));
    // لا تخرج الإجابات الصحيحة ولا الشرح للمتصفح أثناء الحل
    return <section className="band" style={{ paddingTop: 20 }}><div className="wrap" style={{ maxWidth: 820 }}>{crumbs}<h1 className="sr">{i.title}</h1><RunQuiz key={open.id} itemId={id} attemptId={open.id} title={i.title} leftMs={open.endsAt.getTime() - Date.now()} draft={open.draft} qs={qs.map((q) => ({ id: q.id, type: q.type, prompt: q.prompt, code: q.code, options: q.options, caseSensitive: q.caseSensitive }))} /></div></section>;
  }
  const tries = await quizAttempts(user.id, id);
  const history = <div className="card" style={{ marginTop: 16 }}><h2 style={{ fontSize: 18 }}>سجل المحاولات</h2>{tries.length ? <table className="stack"><thead><tr><th>المحاولة</th><th>التاريخ</th><th>النتيجة</th><th className="num">الدرجة</th><th /></tr></thead><tbody>{tries.map((a, k) => <tr key={a.id}><td data-l="المحاولة">{tries.length - k}</td><td data-l="التاريخ">{fdatetime(a.submittedAt!)}{a.auto && " · انتهى الوقت"}</td><td data-l="النتيجة"><span className={`chip ${a.passed ? "ok" : "bad"}`}>{a.passed ? "ناجح" : "لم تجتز"}</span></td><td className="num" data-l="الدرجة">{a.score} من {a.total}</td><td><Link className="btn" href={`/quiz/${id}?r=${a.id}`}>الإجابات</Link></td></tr>)}</tbody></table> : <p className="mut sm" style={{ margin: 0 }}>ما عندك محاولات سابقة.</p>}</div>;

  const a = r ? tries.find((x) => x.id === r) : undefined;
  if (r && !a) redirect(`/quiz/${id}`);
  if (a) {
    const [ans, qs] = await Promise.all([db.select().from(answers).where(eq(answers.attemptId, a.id)), a.questionIds.length ? db.select().from(questions).where(inArray(questions.id, a.questionIds)) : []]);
    const list = a.questionIds.map((k) => ({ q: qs.find((q) => q.id === k), x: ans.find((n) => n.questionId === k) })).filter((k) => k.q && k.x) as { q: (typeof qs)[number]; x: (typeof ans)[number] }[];
    const wrong = a.total - a.score;
    return (
      <section className="band"><div className="wrap" style={{ maxWidth: 820 }}>{crumbs}<h1 style={{ fontSize: "clamp(24px,4vw,32px)" }}><Bd>{i.title}</Bd></h1>
        {a.auto && <div className="alert warn" style={{ marginBottom: 12 }}><Ic n="timer" /> انتهى الوقت وتسلّمت إجاباتك تلقائيًا.</div>}
        <div className="card row" style={{ marginBottom: 16 }}><Ring p={a.total ? (a.score / a.total) * 100 : 0}><bdi dir="ltr">{a.score}/{a.total}</bdi></Ring><div style={{ flex: "1 1 200px" }}><b style={{ fontSize: 18 }}>{a.passed ? (wrong ? "ناجح! راجع أخطاءك تحت" : "ممتاز! كل إجاباتك صحيحة") : `ما وصلت نسبة النجاح (${qz.passPercent}%)`}</b><div className="sm mut">درجتك {a.score} من {a.total}{wrong > 0 && ". الأسئلة الغلط انضافت لأخطائي"}</div></div><StartQuiz itemId={id} again />{wrong > 0 && <Link className="btn" href="/mistakes"><Ic n="repeat" /> أخطائي</Link>}</div>
        {list.map(({ q, x }, n) => { const v = x.value, fix = typeof v === "object" && v ? v : null; return (
          <article className="card q" key={q.id}><div className="row" style={{ marginBottom: 6 }}><span className="chip">{QTYPE[q.type]}</span><span className="sp" /><span className={`chip ${x.correct ? "ok" : "bad"}`}><Ic n={x.correct ? "check" : "x"} /> {x.correct ? "صحيحة" : "خاطئة"}</span></div><div style={{ fontWeight: 700, whiteSpace: "pre-wrap" }}>السؤال {n + 1}: <Rich>{q.prompt}</Rich></div>{q.code && <Numbered code={q.code} />}
            {q.type === "mcq" ? q.options.map((o, k) => <div key={k} className={`opt ${k === q.correctIndex ? "right" : v === k ? "wrong" : ""}`} style={{ cursor: "default" }}><span style={{ flex: 1 }}><Rich>{o}</Rich></span>{k === q.correctIndex ? <span className="sm">الصحيحة</span> : v === k && <span className="sm">إجابتك</span>}</div>)
              : <div className="cmp"><div><span className="xs mut">إجابتك{q.type === "error" && fix?.line ? ` (السطر ${fix.line})` : ""}</span><pre className={`ans ${x.correct ? "good" : "badc"}`} dir="ltr">{(q.type === "error" ? fix?.fix : (v as string)) || "—"}</pre></div>{!x.correct && <div><span className="xs mut">الإجابة الصحيحة{q.type === "error" && ` (السطر ${q.errorLine})`}</span><pre className="ans good" dir="ltr">{q.accepted[0]}</pre></div>}</div>}
            {q.explanation && <div className={`alert ${x.correct ? "ok" : "info"}`} style={{ marginTop: 10, display: "block", whiteSpace: "pre-wrap" }}><Rich>{q.explanation}</Rich></div>}
            {q.lessonItemId && <Link className="btn" style={{ marginTop: 10 }} href={`/lesson/${q.lessonItemId}`}>الدرس اللي يشرح الفكرة</Link>}</article>); })}
        {history}</div></section>
    );
  }
  const qs = await liveQuestions(id), kinds = [...new Set(qs.map((q) => QTYPE[q.type]))].join("، ");
  return (
    <section className="band"><div className="wrap" style={{ maxWidth: 720 }}>{crumbs}<div className="card qstart"><span className="tic t-quiz" style={{ width: 56, height: 56 }}><Ic n="timer" /></span><h1 style={{ fontSize: 28 }}><Bd>{i.title}</Bd></h1>
      <div className="grid g3" style={{ gap: 10, width: "100%" }}>{[["الأسئلة", questionsN(qs.length)], ["المدة", qz.minutes === 1 ? "دقيقة واحدة" : count(qz.minutes, "", "دقيقتان", "دقائق", "دقيقة")], ["النجاح من", `${qz.passPercent}%`]].map(([l, x]) => <div className="kpi2" key={l}><span className="xs mut">{l}</span><b>{x}</b></div>)}</div>
      <ul className="sm" style={{ textAlign: "start", margin: "4px 0" }}><li>أنواع الأسئلة: {kinds}.</li><li>المؤقت يبدأ لما تضغط «ابدأ»، وما يوقف لو طلعت من الصفحة.</li><li>إذا خلص الوقت تتسلّم إجاباتك تلقائيًا.</li><li>المسافات الزايدة والفاصلة المنقوطة الناقصة ما تأثر على التصحيح.</li><li>المحاولات غير محدودة، والأسئلة الغلط تنضاف لأخطائي.</li></ul>
      {qs.length ? <StartQuiz itemId={id} /> : <p className="mut">الاختبار ما فيه أسئلة للحين.</p>}</div>{history}</div></section>
  );
}
