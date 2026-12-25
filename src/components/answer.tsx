import type { AnswerValue } from "@/db/schema";
import type { Question } from "@/lib/quiz";
import { CodeBlanks } from "./blanks";
import { Numbered } from "./code";
import { Rich } from "./quiz";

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
export function Solved({ q }: { q: Question }) {
  return (
    <>
      <div style={{ fontWeight: 700, whiteSpace: "pre-wrap" }}>
        <Rich>{q.prompt}</Rich>
      </div>
      {q.type === "complete" ? (
        <CodeBlanks
          code={q.code}
          values={q.accepted.map((a) => a.split("\n")[0])}
          marks={q.accepted.map(() => true)}
        />
      ) : (
        q.code && <Numbered code={q.code} />
      )}
      {q.type === "mcq"
        ? q.options.map((o, k) => (
            <div
              key={k}
              className={`opt ${k === q.correctIndex ? "right" : ""}`}
              style={{ cursor: "default" }}
            >
              <span style={{ flex: 1 }}>
                <Rich>{o}</Rich>
              </span>
              {k === q.correctIndex && <span className="sm">الصحيحة</span>}
            </div>
          ))
        : q.type === "essay"
          ? q.accepted[0] && (
              <p className="essay">
                <Rich>{q.accepted[0]}</Rich>
              </p>
            )
          : q.type !== "complete" &&
            q.accepted[0] && (
              <div className="cmp">
                <div>
                  <span className="xs mut">
                    الإجابة الصحيحة{q.type === "error" && ` (السطر ${q.errorLine})`}
                  </span>
                  <pre className="ans good" dir="ltr">
                    {q.accepted[0]}
                  </pre>
                </div>
              </div>
            )}
      {q.explanation && (
        <div className="alert info" style={{ marginTop: 10, display: "block", whiteSpace: "pre-wrap" }}>
          <Rich>{q.explanation}</Rich>
        </div>
      )}
    </>
  );
}
