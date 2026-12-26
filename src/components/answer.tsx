import type { AnswerValue } from "@/db/schema";
import type { Question } from "@/lib/quiz";
import { CodeBlanks } from "./blanks";
import { Numbered } from "./code";
import { pubQ } from "@/lib/bank-q";
import { Ask } from "./bank-show";
import { ErrSols, OptBody, Pics, Rich } from "./qx";

/** كود الطالب: اللي كتبه، ثم ملفاته */
export function CodeShown({ v }: { v: AnswerValue }) {
  if (typeof v === "string" && v.trim())
    return (
      <p className="essay">
        <Rich>{v}</Rich>
      </p>
    );
  const c = typeof v === "object" && v && "src" in v ? v : null;
  if (!c || (!c.src.trim() && !c.files.length)) return <p className="mut sm">بدون إجابة</p>;
  return (
    <>
      {c.src.trim() && <Numbered code={c.src} />}
      {c.files.map((f) => (
        <div key={f.name} style={{ marginTop: 10 }}>
          <bdi className="mono sm" dir="ltr">
            {f.name}
          </bdi>
          <Numbered code={f.code} />
        </div>
      ))}
    </>
  );
}
/** السؤال مع جوابه الصحيح (أخطائي بعد الحل) */
export function Solved({
  q,
}: {
  q: Pick<
    Question,
    | "id"
    | "type"
    | "look"
    | "prompt"
    | "code"
    | "options"
    | "correctIndex"
    | "errorLine"
    | "accepted"
    | "caseSensitive"
    | "explanation"
    | "points"
    | "answerMode"
    | "fileMediaId"
    | "x"
  >;
}) {
  return (
    <>
      <Ask q={pubQ(q)} />
      {q.type === "complete" ? (
        <CodeBlanks
          code={q.code}
          values={q.accepted.map((a) => a.split("\n")[0])}
          marks={q.accepted.map(() => true)}
        />
      ) : (
        q.code && <Numbered code={q.code} />
      )}
      {q.type === "mcq" || q.type === "multi" ? (
        q.options.map((o, k) => {
          const ok = q.type === "multi" ? !!q.x.right?.includes(k) : k === q.correctIndex;
          return (
            <div key={k} className={`opt ${ok ? "right" : ""}`} style={{ cursor: "default" }}>
              <OptBody text={o} pic={q.x.img?.o?.[k]} />
              {ok && <span className="sm">الصحيحة</span>}
            </div>
          );
        })
      ) : q.x.errs ? (
        <ErrSols list={q.x.errs.map((e) => ({ l: e.l[0], f: e.f, ex: e.ex ?? "" }))} />
      ) : q.type === "essay" ? (
        q.accepted[0] && (
          <p className="essay">
            <Rich>{q.accepted[0]}</Rich>
          </p>
        )
      ) : (
        q.type !== "complete" &&
        q.accepted[0] && (
          <div className="cmp">
            <div>
              <span className="xs mut">الإجابة الصحيحة{q.type === "error" && ` (السطر ${q.errorLine})`}</span>
              <pre className="ans good" dir="ltr">
                {q.accepted[0]}
              </pre>
            </div>
          </div>
        )
      )}
      {q.explanation && (
        <div className="alert info" style={{ marginTop: 10, display: "block", whiteSpace: "pre-wrap" }}>
          <Rich>{q.explanation}</Rich>
        </div>
      )}
      <Pics ids={q.x.img?.ex} />
    </>
  );
}
