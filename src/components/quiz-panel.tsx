import Link from "next/link";
import { eq, inArray } from "drizzle-orm";
import { answers, db, questions, quizzes } from "@/db";
import type { User } from "@/lib/auth";
import { quizAttempts } from "@/lib/content";
import { fdatetime, marks, minutesN, questionsN } from "@/lib/fmt";
import { pubQ, reveal, toBQ } from "@/lib/bank-q";
import { gradeBlanks, manual } from "@/lib/grade";
import { gradeTone, kindOf, QKIND } from "@/lib/labels";
import { lessonFinder, liveQuestions, openAttempt, UNTIMED } from "@/lib/quiz";
import { CodeShown } from "./answer";
import { Ask, Shown } from "./bank-show";
import { CodeBlanks } from "./blanks";
import { Numbered } from "./code";
import { FileButton } from "./pdf";
import { DrillPanel } from "./drill-panel";
import { LessonLinks, Rich, RunQuiz, StartQuiz } from "./quiz";
import { PreviewBtn } from "./preview";
import { Ic, Ring } from "./ui";

/** الاختبار القصير كامل داخل صفحة الدرس: البداية، والحل، والنتيجة */
export async function QuizPanel({ id, user, r }: { id: string; user: User | null; r?: string }) {
  const [qz] = await db.select().from(quizzes).where(eq(quizzes.itemId, id));
  if (qz.interactive) return <DrillPanel id={id} user={user} qz={qz} />;
  if (user && user.role !== "student")
    return (
      <div className="card">
        <p>حسابك إداري. ادخل كطالب وجرّب الاختبار كامل، ومحاولتك ما تنحسب في التقارير.</p>
        <div className="row">
          <PreviewBtn to={`/lesson/${id}`} pri>
            جرّبه كطالب
          </PreviewBtn>
          <Link className="btn" href={`/admin/quizzes/${id}`}>
            تعديل الأسئلة
          </Link>
        </div>
      </div>
    );

  const open = user ? await openAttempt(user.id, id) : null;
  if (open) {
    const qs = (await liveQuestions(id)).filter((q) => open.questionIds.includes(q.id));
    // لا تخرج الإجابات الصحيحة ولا الشرح للمتصفح أثناء الحل
    return (
      <div id="quiz" className="qhost">
        <RunQuiz
          key={open.id}
          itemId={id}
          attemptId={open.id}
          oneByOne={qz.oneByOne}
          timed={open.endsAt.getTime() - Date.now() < UNTIMED / 2}
          leftMs={open.endsAt.getTime() - Date.now()}
          draft={open.draft}
          qs={qs.map((q) => pubQ(q, id))}
        />
      </div>
    );
  }
  const tries = user ? await quizAttempts(user.id, id) : [];
  const history = user && (
    <div className="card" style={{ marginTop: 16 }}>
      <h2 style={{ fontSize: 18 }}>سجل المحاولات</h2>
      {tries.length ? (
        <table className="stack">
          <thead>
            <tr>
              <th>المحاولة</th>
              <th>التاريخ</th>
              <th className="num">الدرجة</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {tries.map((a, k) => (
              <tr key={a.id}>
                <td data-l="المحاولة">{tries.length - k}</td>
                <td data-l="التاريخ">
                  {fdatetime(a.submittedAt!)}
                  {a.auto && " · انتهى الوقت"}
                </td>
                <td className="num" data-l="الدرجة">
                  <span className={`chip grade ${a.pending ? "" : gradeTone(a.score, a.total)}`}>
                    {a.score} من {a.total}
                  </span>
                  {a.pending > 0 && <span className="xs mut"> · باقي تصحيح</span>}
                </td>
                <td>
                  <Link className="btn" scroll={false} href={`/lesson/${id}?r=${a.id}`}>
                    الإجابات
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="mut sm" style={{ margin: 0 }}>
          ما عندك محاولات سابقة.
        </p>
      )}
    </div>
  );

  const a = r ? tries.find((x) => x.id === r) : undefined;
  if (a) {
    const [ans, qs] = await Promise.all([
      db.select().from(answers).where(eq(answers.attemptId, a.id)),
      a.questionIds.length ? db.select().from(questions).where(inArray(questions.id, a.questionIds)) : [],
    ]);
    const list = a.questionIds
      .map((k) => ({ q: qs.find((q) => q.id === k), x: ans.find((n) => n.questionId === k) }))
      .filter((k) => k.q && k.x) as { q: (typeof qs)[number]; x: (typeof ans)[number] }[];
    const lessons = await lessonFinder(qs),
      wrong = list.filter(({ q, x }) => !manual(q.type) && !x.correct).length,
      waits = list.filter(({ x }) => x.pending),
      wait = waits.reduce((n, { q }) => n + q.points, 0);
    return (
      <div id="quiz" className="qhost">
        {a.auto && (
          <div className="alert warn" style={{ marginBottom: 12 }}>
            <Ic n="timer" /> انتهى الوقت وتسلّمت إجاباتك تلقائيًا.
          </div>
        )}
        <div className="card row" style={{ marginBottom: 16 }}>
          <Ring p={a.total ? (a.score / a.total) * 100 : 0} tone={wait ? "g0" : gradeTone(a.score, a.total)}>
            <bdi dir="ltr">
              {a.score}/{a.total}
            </bdi>
          </Ring>
          <div style={{ flex: "1 1 200px" }}>
            <b style={{ fontSize: 18 }}>
              {wait ? "درجتك لين الحين" : "درجتك"} {a.score} من {a.total}
            </b>
            <div className="sm mut">
              {wait
                ? `باقي ${marks(wait)} على الأسئلة اللي يصححها المدرّس بنفسه. يصححها المدرّس وتوصلك بإشعار.`
                : wrong
                  ? "راجع إجاباتك تحت. الأسئلة الغلط انضافت لأخطائي."
                  : a.score === a.total
                    ? "كل إجاباتك صحيحة"
                    : "راجع ملاحظات المدرّس تحت."}
            </div>
          </div>
          <StartQuiz itemId={id} again />
          {wrong > 0 && (
            <Link className="btn" href="/mistakes">
              <Ic n="repeat" /> أخطائي
            </Link>
          )}
        </div>
        {list.map(({ q, x }, n) => {
          const v = x.value,
            fix = typeof v === "object" && v && "line" in v ? v : null;
          // الأنواع الجديدة، والصور، واللي صححته Java: نفس عرض بنك الأسئلة
          if (!x.pending && (q.type === "multi" || q.x.errs || q.x.img || q.x.fig || q.x.exp || x.auto))
            return (
              <article className="card q bk" key={q.id}>
                <div className="row" style={{ marginBottom: 6 }}>
                  <b>السؤال {n + 1}</b>
                  <span className="chip">{QKIND[kindOf(q)]}</span>
                  <span className="sp" />
                  <span className={`chip grade ${gradeTone(x.points, q.points)}`}>
                    {x.points} من {q.points}
                  </span>
                </div>
                <Ask q={pubQ(q, id)} />
                <Shown q={pubQ(q, id)} a={v} r={reveal(toBQ(q), v, x.auto ?? {})} />
                {x.feedback && (
                  <div
                    className="alert info"
                    style={{ marginTop: 10, display: "block", whiteSpace: "pre-wrap" }}
                  >
                    <b>ملاحظة المدرّس:</b> <Rich>{x.feedback}</Rich>
                  </div>
                )}
                <LessonLinks list={lessons(q)} />
              </article>
            );
          return (
            <article className="card q" key={q.id}>
              <div className="row" style={{ marginBottom: 6 }}>
                <span className="chip">{QKIND[kindOf(q)]}</span>
                <span className="sp" />
                {manual(q.type) ? (
                  <span className={`chip grade ${x.pending ? "warn" : gradeTone(x.points, q.points)}`}>
                    {x.pending ? "ينتظر التصحيح" : `${x.points} من ${q.points}`}
                  </span>
                ) : (
                  <span className={`chip ${x.correct ? "ok" : "bad"}`}>
                    <Ic n={x.correct ? "check" : "x"} /> {x.correct ? "صحيحة" : "خاطئة"}
                  </span>
                )}
              </div>
              <div style={{ fontWeight: 700, whiteSpace: "pre-wrap" }}>
                السؤال {n + 1}: <Rich>{q.prompt}</Rich>
              </div>
              {q.code && q.type !== "complete" && q.type !== "code" && <Numbered code={q.code} />}
              {manual(q.type) && (
                <>
                  {q.fileMediaId && (
                    <div style={{ margin: "12px 0" }}>
                      <FileButton itemId={id} mediaId={q.fileMediaId} label="ورقة السؤال" sub="PDF" open />
                    </div>
                  )}
                  <CodeShown v={v} />
                  {x.feedback && (
                    <div
                      className="alert info"
                      style={{ marginTop: 10, display: "block", whiteSpace: "pre-wrap" }}
                    >
                      <b>ملاحظة المدرّس:</b> <Rich>{x.feedback}</Rich>
                    </div>
                  )}
                  {!x.pending && q.accepted[0] && (
                    <details style={{ marginTop: 10 }}>
                      <summary style={{ cursor: "pointer", minHeight: 40 }}>
                        {q.type === "essay" ? "الإجابة النموذجية" : "الحل النموذجي"}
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
                </>
              )}
              {q.type === "complete" &&
                (() => {
                  const mine = typeof v === "object" && v && "blanks" in v ? v.blanks : [];
                  return (
                    <>
                      <CodeBlanks code={q.code} values={mine} marks={gradeBlanks(q, v)} />
                      {!x.correct && (
                        <div className="alert ok sm" style={{ display: "block" }}>
                          <b>الإجابات الصحيحة:</b>{" "}
                          <ol style={{ margin: "4px 0 0", paddingInlineStart: 22 }}>
                            {q.accepted.map((a, k) => (
                              <li key={k}>
                                <code dir="ltr" style={{ unicodeBidi: "isolate" }}>
                                  {a.split("\n")[0]}
                                </code>
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}
                    </>
                  );
                })()}
              {q.type === "mcq"
                ? q.options.map((o, k) => (
                    <div
                      key={k}
                      className={`opt ${k === q.correctIndex ? "right" : v === k ? "wrong" : ""}`}
                      style={{ cursor: "default" }}
                    >
                      <span style={{ flex: 1 }}>
                        <Rich>{o}</Rich>
                      </span>
                      {k === q.correctIndex ? (
                        <span className="sm">الصحيحة</span>
                      ) : (
                        v === k && <span className="sm">إجابتك</span>
                      )}
                    </div>
                  ))
                : q.type !== "complete" &&
                  !manual(q.type) && (
                    <div className="cmp">
                      <div>
                        <span className="xs mut">
                          إجابتك{q.type === "error" && fix?.line ? ` (السطر ${fix.line})` : ""}
                        </span>
                        <pre className={`ans ${x.correct ? "good" : "badc"}`} dir="ltr">
                          {(q.type === "error" ? fix?.fix : (v as string)) || "—"}
                        </pre>
                      </div>
                      {!x.correct && (
                        <div>
                          <span className="xs mut">
                            الإجابة الصحيحة{q.type === "error" && ` (السطر ${q.errorLine})`}
                          </span>
                          <pre className="ans good" dir="ltr">
                            {q.accepted[0]}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
              {q.explanation && !x.pending && (
                <div
                  className={`alert ${x.correct ? "ok" : "info"}`}
                  style={{ marginTop: 10, display: "block", whiteSpace: "pre-wrap" }}
                >
                  <Rich>{q.explanation}</Rich>
                </div>
              )}
              <LessonLinks list={lessons(q)} />
            </article>
          );
        })}
        {history}
      </div>
    );
  }
  const qs = await liveQuestions(id),
    kinds = [...new Set(qs.map((q) => QKIND[kindOf(q)]))].join("، ");
  return (
    <div id="quiz" className="qhost">
      <div className="card qstart">
        <span className="tic t-quiz" style={{ width: 56, height: 56 }}>
          <Ic n="timer" />
        </span>
        <div
          className="grid"
          style={{ gap: 10, width: "100%", gridTemplateColumns: "repeat(2,minmax(0,1fr))" }}
        >
          {[
            ["الأسئلة", questionsN(qs.length)],
            ["المدة", qz.timed ? minutesN(qz.minutes) : "بدون وقت"],
          ].map(([l, x]) => (
            <div className="kpi2" key={l}>
              <span className="xs mut">{l}</span>
              <b>{x}</b>
            </div>
          ))}
        </div>
        <ul className="sm" style={{ textAlign: "start", margin: "4px 0" }}>
          <li>أنواع الأسئلة: {kinds}.</li>
          {qz.timed ? (
            <>
              <li>المؤقت يبدأ لما تضغط «ابدأ»، وما يوقف لو طلعت من الصفحة.</li>
              <li>إذا خلص الوقت تتسلّم إجاباتك تلقائيًا.</li>
            </>
          ) : (
            <li>خذ راحتك. تقدر تطلع وترجع تكمل من وين ما وقفت.</li>
          )}
          {qs.some((q) => manual(q.type)) && (
            <li>أسئلة الكود والمقالي يصححها المدرّس بنفسه، وتوصلك درجتها بإشعار.</li>
          )}
          <li>المسافات الزايدة والفاصلة المنقوطة الناقصة ما تأثر على التصحيح.</li>
          <li>المحاولات غير محدودة، والأسئلة الغلط تنضاف لأخطائي.</li>
        </ul>
        {!user ? (
          <Link className="btn pri big" href={`/login?next=/lesson/${id}`}>
            سجّل دخولك وابدأ
          </Link>
        ) : qs.length ? (
          <StartQuiz itemId={id} />
        ) : (
          <p className="mut">الاختبار ما فيه أسئلة للحين.</p>
        )}
      </div>
      {history}
    </div>
  );
}
