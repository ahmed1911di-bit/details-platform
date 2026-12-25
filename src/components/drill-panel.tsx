import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, drills } from "@/db";
import type { User } from "@/lib/auth";
import { minutesN, questionsN } from "@/lib/fmt";
import { manual } from "@/lib/grade";
import { lessonFinder, liveQuestions } from "@/lib/quiz";
import { CodeBlanks } from "./blanks";
import { Numbered } from "./code";
import { DrillAgain, DrillRun } from "./drill";
import { LessonLinks, Rich } from "./quiz";
import { Ic } from "./ui";

/** التدريب: تلميح ومحاولات، وبعدها ملخص فيه الحلول */
export async function DrillPanel({
  id,
  user,
  qz,
}: {
  id: string;
  user: User | null;
  qz: { minutes: number; timed: boolean; oneByOne: boolean };
}) {
  const qs = await liveQuestions(id);
  if (!qs.length) return <div className="card empty">ما فيه أسئلة للحين.</div>;
  if (!user)
    return (
      <div id="quiz" className="qhost">
        <div className="card qstart">
          <h2 style={{ margin: 0 }}>
            {questionsN(qs.length)} {qz.timed ? `في ${minutesN(qz.minutes)}` : "بدون وقت"}
          </h2>
          <p className="mut" style={{ margin: 0, maxWidth: "36ch" }}>
            جاوب على راحتك. إذا غلطت يطلع لك تلميح وتحاول مرة ثانية.
          </p>
          <Link className="btn pri big" href={`/login?next=/lesson/${id}`}>
            سجّل دخولك وابدأ
          </Link>
        </div>
      </div>
    );
  const [row] = await db
      .select()
      .from(drills)
      .where(and(eq(drills.userId, user.id), eq(drills.itemId, id))),
    state = row?.state ?? {};
  if (qs.some((q) => !state[q.id]?.d))
    // الجواب والتلميح ما يخرجون للمتصفح إلا بعد المحاولة
    return (
      <div id="quiz" className="qhost">
        <DrillRun
          itemId={id}
          minutes={qz.timed ? qz.minutes : null}
          oneByOne={qz.oneByOne}
          uid={user.id}
          state={state}
          qs={qs.map((q) => ({
            id: q.id,
            type: q.type,
            prompt: q.prompt,
            code: q.code,
            options: q.options,
            caseSensitive: q.caseSensitive,
            points: 1,
            answerMode: "text" as const,
            file: q.fileMediaId ? { itemId: id, mediaId: q.fileMediaId } : null,
          }))}
        />
      </div>
    );
  const first = qs.filter((q) => state[q.id].d === "ok" && !state[q.id].n).length,
    graded = qs.filter((q) => !manual(q.type)).length,
    lessons = await lessonFinder(qs);
  return (
    <div id="quiz" className="qhost">
      <div className="card dsum">
        <Ic n="check" c="donec" />
        <h2>خلصت الأسئلة</h2>
        {graded > 0 && (
          <p className="mut">
            {first === graded
              ? "حليتها كلها من أول محاولة."
              : `حليت ${first} من ${graded} من أول محاولة. اللي غلطت فيها انضافت لأخطائي.`}
          </p>
        )}
        <DrillAgain itemId={id} />
      </div>
      {qs.map((q, n) => {
        const s = state[q.id];
        return (
          <details className="card dq" key={q.id}>
            <summary>
              <b>{n + 1}</b>
              <span className="dqt">
                <Rich>{q.prompt}</Rich>
              </span>
              <span className={`chip ${s.d === "ok" && !s.n ? "ok" : ""}`}>
                {s.d === "self"
                  ? "قارنت حلك"
                  : s.d === "shown"
                    ? "شفت الحل"
                    : s.n
                      ? `بعد ${s.n === 1 ? "محاولة" : s.n === 2 ? "محاولتين" : `${s.n} محاولات`}`
                      : "من أول مرة"}
              </span>
              <span className="chev">
                <Ic n="chev" />
              </span>
            </summary>
            {q.type === "complete" ? (
              <CodeBlanks
                code={q.code}
                values={q.accepted.map((a) => a.split("\n")[0])}
                marks={q.accepted.map(() => true)}
              />
            ) : (
              q.code && q.type !== "code" && <Numbered code={q.code} />
            )}
            {q.type === "mcq" ? (
              <div className="opt right" style={{ cursor: "default" }}>
                <Rich>{q.options[q.correctIndex]}</Rich>
              </div>
            ) : q.type === "essay" ? (
              q.accepted[0] && (
                <p className="essay">
                  <Rich>{q.accepted[0]}</Rich>
                </p>
              )
            ) : q.type === "code" ? (
              q.accepted[0] && <Numbered code={q.accepted[0]} />
            ) : (
              q.type !== "complete" && (
                <pre className="ans good" dir="ltr">
                  {q.accepted[0]}
                </pre>
              )
            )}
            {q.explanation && (
              <p style={{ margin: "12px 0 0", whiteSpace: "pre-wrap" }}>
                <Rich>{q.explanation}</Rich>
              </p>
            )}
            <LessonLinks list={lessons(q)} />
          </details>
        );
      })}
    </div>
  );
}
