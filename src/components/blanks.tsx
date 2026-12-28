"use client";
import { useLayoutEffect, useRef } from "react";
import { highlight } from "@/lib/java";
import { BLANK } from "@/lib/labels";

/** كم مسافة في بداية السطر، عشان لو نزل على الجوال لسطر ثاني يبدأ تحت أوله */
export const inset = (l: string) =>
  ({ "--in": Math.min(12, l.replace(/\t/g, "    ").search(/\S|$/)) }) as React.CSSProperties;

/** سطر كود بألوانه، ويسمح له ينزل بعد القوس عشان ما تنقص كلمة من نصها */
export const paint = (t: string) => highlight(t).replace(/\((?=\w|<)/g, "$&<wbr>");
const Soft = ({ t }: { t: string }) => <span dangerouslySetInnerHTML={{ __html: paint(t) }} />;
/** فراغ واحد: يكبر مع الجواب، وإذا طال ينزل سطر بدل ما يختفي */
function Gap({ v, n, size, set }: { v: string; n: number; size: number; set: (v: string) => void }) {
  const at = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const e = at.current!,
      fit = () => {
        e.style.height = "";
        if (e.scrollHeight > e.clientHeight + 1)
          e.style.height = `${e.scrollHeight + e.offsetHeight - e.clientHeight}px`;
      };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [v]);
  return (
    <textarea
      ref={at}
      rows={1}
      value={v}
      onChange={(e) => set(e.target.value.replace(/\s*\n\s*/g, " "))}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
        e.preventDefault();
        const l = [...(e.currentTarget.closest(".cb")?.querySelectorAll("textarea") ?? [])],
          next = l[l.indexOf(e.currentTarget) + 1];
        if (next) next.focus();
        else e.currentTarget.blur();
      }}
      style={{ width: `calc(${Math.max(size, v.length + 1)}ch + 16px)` }}
      maxLength={600}
      spellCheck={false}
      autoCapitalize="off"
      autoCorrect="off"
      autoComplete="off"
      enterKeyHint="next"
      aria-label={`الفراغ ${n}`}
      placeholder={String(n)}
    />
  );
}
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
          <span className="cbt" style={inset(l)}>
            {l.split(BLANK).map((t, j) => {
              if (!j) return <Soft key={j} t={t} />;
              const at = ++k,
                v = values[at] ?? "";
              return (
                <span key={j}>
                  {set ? (
                    <Gap v={v} n={at + 1} size={wide?.[at] ?? 7} set={(x) => set(at, x)} />
                  ) : (
                    <b className={marks?.[at] ? "good" : "badc"}>{v || "—"}</b>
                  )}
                  <Soft t={t} />
                </span>
              );
            })}
          </span>
        </div>
      ))}
    </div>
  );
}
