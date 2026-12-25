"use client";
import { useRef } from "react";
import { Ic } from "../ui";

/** صندوق كتابة مع أزرار تنسيق: عنوان، نقاط، خط غامق، وكود */
export function RichArea({
  value,
  set,
  rows = 8,
  label,
  max = 10_000,
  hint,
}: {
  value: string;
  set: (v: string) => void;
  rows?: number;
  label: string;
  max?: number;
  hint?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const put = (f: (sel: string) => [text: string, from: number, len: number], line = false) => {
    const t = ref.current!;
    let [a, b] = [t.selectionStart, t.selectionEnd];
    if (line) {
      a = value.lastIndexOf("\n", a - 1) + 1;
      if (b < a) b = a;
    }
    const [x, from, len] = f(value.slice(a, b));
    set(value.slice(0, a) + x + value.slice(b));
    requestAnimationFrame(() => {
      t.focus();
      t.setSelectionRange(a + from, a + from + len);
    });
  };
  const wrap = (m: string, d: string) => put((s) => [`${m}${s || d}${m}`, m.length, (s || d).length]);
  const B = ({ t, go, children }: { t: string; go: () => void; children: React.ReactNode }) => (
    <button
      type="button"
      data-dirty="1"
      title={t}
      aria-label={t}
      onMouseDown={(e) => e.preventDefault()}
      onClick={go}
    >
      {children}
    </button>
  );
  return (
    <div className="ra">
      <div className="rat" role="toolbar" aria-label="تنسيق النص">
        <B t="عنوان" go={() => put((s) => [`## ${s || "عنوان"}`, 3, (s || "عنوان").length], true)}>
          <b>عنوان</b>
        </B>
        <B
          t="نقاط"
          go={() =>
            put((s) => {
              const x = (s || "نقطة")
                .split("\n")
                .map((l) => `- ${l.replace(/^- /, "")}`)
                .join("\n");
              return [x, x.length, 0];
            }, true)
          }
        >
          <Ic n="list" /> نقاط
        </B>
        <B t="خط غامق" go={() => wrap("**", "كلمة مهمة")}>
          <b>غامق</b>
        </B>
        <B t="كلمة كود داخل السطر" go={() => wrap("`", "extends")}>
          <code>كلمة كود</code>
        </B>
        <B
          t="كود Java في مربع لحاله"
          go={() =>
            put((s) => {
              const c = s || "int x = 5;";
              return [`\n\`\`\`\n${c}\n\`\`\`\n`, 5, c.length];
            })
          }
        >
          <Ic n="code" /> مربع كود
        </B>
        <B
          t="جدول"
          go={() =>
            put((s) => {
              const x = "\n| الجزء | الدرجة |\n| خيارات | 4 |\n| أوتبوت | 5 |\n";
              return [s + x, s.length + 3, 5];
            })
          }
        >
          <Ic n="survey" /> جدول
        </B>
      </div>
      <textarea
        ref={ref}
        value={value}
        onChange={(e) => set(e.target.value)}
        rows={rows}
        maxLength={max}
        dir="auto"
        aria-label={label}
        placeholder={hint}
      />
    </div>
  );
}
