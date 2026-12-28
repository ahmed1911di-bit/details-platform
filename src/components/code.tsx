"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { highlight, lineCount } from "@/lib/java";
import { inset, paint } from "./blanks";
import { copyText } from "./client";
import { enter, fadeOver, resize } from "./motion";
import { Ic } from "./ui";

const Lines = ({ n }: { n: number }) => (
  <pre className="lnum" aria-hidden="true">
    {Array.from({ length: n }, (_, i) => i + 1).join("\n")}
  </pre>
);
export type JFile = { id: string; name: string; exercises: string[]; code: string };
/** ملفات اكسرسايز واحد: الخاصة فيه، ومعها المشتركة */
export const ofGroup = (files: JFile[], g: string) =>
  files.filter((f) => !f.exercises.length || f.exercises.includes(g));

/** عارض ملفات Java بألوان VS Code: تبويب لكل ملف، نسخ، تكبير، وتحميل إذا سمح المدرّس. groups: كل اكسرسايز لحاله */
export function CodeView({
  files: every,
  groups,
  download,
  by = "",
}: {
  files: JFile[];
  groups?: string[] | null;
  download: boolean;
  by?: string;
}) {
  const sets = useMemo(
    () => (groups ?? []).filter((g) => every.some((f) => f.exercises.includes(g))),
    [groups, every],
  );
  const [ex, setEx] = useState(0),
    [tab, setTab] = useState(0),
    [size, setSize] = useState(14);
  const g = sets[Math.min(ex, sets.length - 1)],
    files = useMemo(() => (g ? ofGroup(every, g) : every), [every, g]);
  const box = useRef<HTMLDivElement>(null),
    body = useRef<HTMLDivElement>(null),
    tall = useRef(0),
    old = useRef<{ e: HTMLElement; x: number; y: number } | null>(null);
  /** نحفظ الارتفاع قبل التبديل، عشان المربع يكبر ويصغر بنعومة بدل ما تنط الصفحة */
  const open = (e: number, t: number) => {
    const b = body.current;
    tall.current = box.current?.getBoundingClientRect().height ?? 0;
    box.current?.querySelectorAll(":scope>.leave").forEach((x) => x.remove());
    old.current = b && { e: b.cloneNode(true) as HTMLElement, x: b.scrollLeft, y: b.scrollTop };
    setEx(e);
    setTab(t);
  };
  useEffect(() => {
    const f = (e: Event) => {
      const want = (e as CustomEvent<string>).detail,
        s = sets.indexOf(want);
      if (s >= 0) return open(s, 0);
      const k = files.findIndex((x) => x.exercises.includes(want));
      if (k >= 0) open(ex, k);
    };
    window.addEventListener("java-file", f);
    return () => window.removeEventListener("java-file", f);
  }, [files, sets, ex]);
  const f = files[Math.min(tab, files.length - 1)];
  const key = `${g}/${f?.id}`,
    was = useRef({ key, g });
  useLayoutEffect(() => {
    const w = was.current,
      b = body.current,
      c = box.current;
    if (w.key === key) return;
    was.current = { key, g };
    if (!b || !c) return;
    if (old.current) fadeOver(b, old.current.e, old.current.x, old.current.y);
    old.current = null;
    if (w.g !== g) enter(c.querySelectorAll(".cvtabs>button"));
    resize(c, tall.current);
  }, [key, g]);
  const html = useMemo(() => (f ? highlight(f.code) : ""), [f]);
  if (!f) return <div className="empty card">ما فيه ملفات منشورة للحين.</div>;
  const n = lineCount(f.code);
  const save = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([by ? `// ${by}\n${f.code}` : f.code], { type: "text/x-java;charset=utf-8" }),
    );
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <>
      {sets.length > 0 && (
        <div className="tabs exs" role="group" aria-label="الاكسرسايزات">
          {sets.map((x, i) => (
            <button
              key={x}
              type="button"
              className={x === g ? "on" : ""}
              aria-pressed={x === g}
              onClick={() => x !== g && open(i, 0)}
            >
              <bdi>{x}</bdi>
            </button>
          ))}
        </div>
      )}
      <div className="cv" dir="ltr" ref={box}>
        <div className="cvbar">
          <div className="cvtabs" role="tablist" aria-label="ملفات الحل">
            {files.map((x, i) => (
              <button
                key={x.id}
                role="tab"
                aria-selected={x === f}
                className={x === f ? "on" : ""}
                onClick={() => x !== f && open(ex, i)}
              >
                <Ic n="code" />
                {x.name}
              </button>
            ))}
          </div>
          <div className="cvtools" dir="rtl">
            <button className="pri" onClick={() => copyText(f.code, `تم نسخ ${f.name}`)}>
              <Ic n="copy" /> نسخ
            </button>
            {files.length > 1 && (
              <button
                onClick={() =>
                  copyText(
                    files.map((x) => `// ===== ${x.name} =====\n${x.code}`).join("\n\n"),
                    g ? `تم نسخ ملفات ${g}` : "تم نسخ كل الملفات",
                  )
                }
              >
                نسخ الكل
              </button>
            )}
            {download && (
              <button onClick={save} aria-label={`تحميل ${f.name}`}>
                <Ic n="dl" />
              </button>
            )}
            <button onClick={() => setSize((s) => Math.min(24, s + 2))} aria-label="تكبير الخط">
              A+
            </button>
            <button onClick={() => setSize((s) => Math.max(10, s - 2))} aria-label="تصغير الخط">
              A−
            </button>
          </div>
        </div>
        <div
          className="cvbody"
          key={key}
          ref={body}
          style={{ fontSize: size }}
          tabIndex={0}
          role="tabpanel"
          aria-label={f.name}
        >
          <Lines n={n} />
          <pre className="src" tabIndex={0}>
            <code dangerouslySetInnerHTML={{ __html: html }} />
          </pre>
        </div>
        <div className="cvfoot" dir="rtl">
          <span>
            <bdi>{f.name}</bdi> · {n} سطر
          </span>
          {g
            ? !f.exercises.length && <span>مشترك بين الاكسرسايزات</span>
            : f.exercises.length > 0 && (
                <span>
                  حل <bdi>{f.exercises.join("، ")}</bdi>
                </span>
              )}
        </div>
      </div>
    </>
  );
}
export function CodeBlock({ code }: { code: string }) {
  return (
    <div className="code">
      <button className="cp" onClick={() => copyText(code, "تم نسخ الكود")}>
        نسخ
      </button>
      <pre tabIndex={0}>
        <code dangerouslySetInnerHTML={{ __html: highlight(code) }} />
      </pre>
    </div>
  );
}
/** كود السؤال: أسطره مرقمة، والسطر الطويل ينزل تحت بدايته */
export function Numbered({ code }: { code: string }) {
  return (
    <div className="cb" dir="ltr">
      {code.split("\n").map((l, i) => (
        <div className="cbl" key={i}>
          <span className="cbn" aria-hidden="true">
            {i + 1}
          </span>
          <span className="cbt" style={inset(l)} dangerouslySetInnerHTML={{ __html: paint(l) || " " }} />
        </div>
      ))}
    </div>
  );
}
