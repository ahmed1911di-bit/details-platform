"use client";
import { BLANK } from "@/lib/labels";

/** كود فيه فراغات: للحل (set)، أو لعرض النتيجة (marks). الأسطر مرقمة */
export function CodeBlanks({
  code,
  values,
  set,
  marks,
  wide,
}: {
  wide?: number[];
  code: string;
  values: string[];
  set?: (k: number, v: string) => void;
  marks?: boolean[];
}) {
  let k = -1;
  return (
    <div className="cb" dir="ltr" role="group" aria-label="كود السؤال">
      {code.split("\n").map((l, i) => (
        <div className="cbl" key={i}>
          <span className="cbn" aria-hidden="true">
            {i + 1}
          </span>
          <span className="cbt">
            {l.split(BLANK).map((t, j) => {
              if (!j) return <span key={j}>{t}</span>;
              const at = ++k,
                v = values[at] ?? "";
              return (
                <span key={j}>
                  {set ? (
                    <input
                      value={v}
                      onChange={(e) => set(at, e.target.value)}
                      style={{ width: `${Math.max(wide?.[at] ?? 7, v.length + 2)}ch` }}
                      maxLength={600}
                      spellCheck={false}
                      autoCapitalize="off"
                      autoCorrect="off"
                      autoComplete="off"
                      aria-label={`الفراغ ${at + 1}`}
                      placeholder={String(at + 1)}
                    />
                  ) : (
                    <b className={marks?.[at] ? "good" : "badc"}>{v || "—"}</b>
                  )}
                  {t}
                </span>
              );
            })}
          </span>
        </div>
      ))}
    </div>
  );
}
