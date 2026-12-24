"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { highlight, lineCount } from "@/lib/java";
import { copyText, toast } from "./client";
import { enter } from "./motion";
import { Ic } from "./ui";

const Lines = ({ n }: { n: number }) => <pre className="lnum" aria-hidden="true">{Array.from({ length: n }, (_, i) => i + 1).join("\n")}</pre>;
export type JFile = { id: string; name: string; exercise: string; code: string };

/** عارض ملفات Java بألوان VS Code: تبويب لكل ملف، نسخ، تكبير، وتحميل إذا سمح المدرّس */
export function CodeView({ files, download, by = "" }: { files: JFile[]; download: boolean; by?: string }) {
  const [tab, setTab] = useState(0), [size, setSize] = useState(14);
  useEffect(() => {
    const f = (e: Event) => { const k = files.findIndex((x) => x.exercise === (e as CustomEvent).detail); if (k >= 0) { setTab(k); toast(`فتحنا ${files[k].name}`); } };
    window.addEventListener("java-file", f);
    return () => window.removeEventListener("java-file", f);
  }, [files]);
  const f = files[Math.min(tab, files.length - 1)];
  const body = useRef<HTMLDivElement>(null), was = useRef(tab);
  useLayoutEffect(() => { if (was.current === tab) return; const d = tab > was.current ? 24 : -24; was.current = tab; if (body.current) { body.current.scrollTop = 0; enter(body.current.children, d); } }, [tab]);
  const html = useMemo(() => (f ? highlight(f.code) : ""), [f]);
  if (!f) return <div className="empty card">ما فيه ملفات منشورة للحين.</div>;
  const n = lineCount(f.code);
  const save = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([by ? `// ${by}\n${f.code}` : f.code], { type: "text/x-java;charset=utf-8" })); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  return (
    <div className="cv" dir="ltr">
      <div className="cvbar"><div className="cvtabs" role="tablist" aria-label="ملفات الحل">{files.map((x, i) => <button key={x.id} role="tab" aria-selected={x === f} className={x === f ? "on" : ""} onClick={() => setTab(i)}><Ic n="code" />{x.name}</button>)}</div>
        <div className="cvtools" dir="rtl"><button className="pri" onClick={() => copyText(f.code, `تم نسخ ${f.name}`)}><Ic n="copy" /> نسخ</button>
          {files.length > 1 && <button onClick={() => copyText(files.map((x) => `// ===== ${x.name} =====\n${x.code}`).join("\n\n"), "تم نسخ كل الملفات")}>نسخ الكل</button>}
          {download && <button onClick={save} aria-label={`تحميل ${f.name}`}><Ic n="dl" /></button>}
          <button onClick={() => setSize((s) => Math.min(24, s + 2))} aria-label="تكبير الخط">A+</button><button onClick={() => setSize((s) => Math.max(10, s - 2))} aria-label="تصغير الخط">A−</button></div></div>
      <div className="cvbody" ref={body} style={{ fontSize: size }} tabIndex={0} role="tabpanel" aria-label={f.name}><Lines n={n} /><pre className="src" tabIndex={0}><code dangerouslySetInnerHTML={{ __html: html }} /></pre></div>
      <div className="cvfoot" dir="rtl"><span><bdi>{f.name}</bdi> · {n} سطر</span>{f.exercise && <span>مرتبط بـ <bdi>{f.exercise}</bdi> في فيديو الحل</span>}</div>
    </div>
  );
}
export function CodeBlock({ code }: { code: string }) {
  return <div className="code"><button className="cp" onClick={() => copyText(code, "تم نسخ الكود")}>نسخ</button><pre tabIndex={0}><code dangerouslySetInnerHTML={{ __html: highlight(code) }} /></pre></div>;
}
export function Numbered({ code }: { code: string }) {
  return <div className="cv mini" dir="ltr"><div className="cvbody" tabIndex={0} role="region" aria-label="كود السؤال"><Lines n={lineCount(code)} /><pre className="src" tabIndex={0}><code dangerouslySetInnerHTML={{ __html: highlight(code) }} /></pre></div></div>;
}
