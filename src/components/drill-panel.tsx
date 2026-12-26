import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, drills } from "@/db";
import type { User } from "@/lib/auth";
import { minutesN, questionsN } from "@/lib/fmt";
import { pubQ } from "@/lib/bank-q";
import { manual } from "@/lib/grade";
import { kindOf, QKIND } from "@/lib/labels";
import { lessonFinder, liveQuestions } from "@/lib/quiz";
import { Solved } from "./answer";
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
          qs={qs.map((q) => ({ ...pubQ(q, id), points: 1, answerMode: "text" as const }))}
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
                <Rich>{q.prompt || QKIND[kindOf(q)]}</Rich>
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
            <Solved q={q} />
            <LessonLinks list={lessons(q)} />
          </details>
        );
      })}
    </div>
  );
}
