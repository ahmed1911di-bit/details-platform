"use client";
import { useState } from "react";

const WORDS = {
  implements: "implements تجي مع interface، وAnimal هنا class. جرّب كلمة ثانية.",
  extends: "صح. الكلاس Dog ورث name من Animal، فقدر يطبعه.",
  inherits: "ما فيه كلمة inherits في Java. جرّب كلمة ثانية.",
} as const;
type W = keyof typeof WORDS;
const K = ({ children }: { children: string }) => <span className="k">{children}</span>, T = ({ children }: { children: string }) => <span className="t">{children}</span>;

/** سؤال «أكمل الكود» مصغّر: الزائر يجرّب طريقة الموقع قبل ما يسجّل */
export function TryIt() {
  const [w, setW] = useState<W | null>(null), ok = w === "extends";
  return (
    <div className="try"><div className="cv" dir="ltr"><div className="cvbar"><span>Dog.java</span></div>
      <pre><K>class</K> <T>Animal</T> {"{\n"}  <T>String</T> name = <span className="s">&quot;Rex&quot;</span>;{"\n}\n"}<K>class</K> <T>Dog</T> <span className={`gap ${w ? (ok ? "ok" : "no") : ""}`}>{w ?? "      "}</span> <T>Animal</T> {"{\n"}  <K>void</K> <span className="f">bark</span>() {"{\n"}    System.out.println(name);{"\n  }\n}"}</pre>
      <div className="out"><span>Console</span><b>{ok ? "Rex" : w ? "error" : " "}</b></div></div>
      <div className="tryq"><p>وش الكلمة الناقصة؟</p><div className="row" dir="ltr">{(Object.keys(WORDS) as W[]).map((x) => <button key={x} type="button" className="btn mono" aria-pressed={w === x} onClick={() => setW(x)}>{x}</button>)}</div>
        <p className="sm" aria-live="polite">{w ? WORDS[w].split(/([A-Za-z]+)/).map((p, i) => (i % 2 ? <bdi key={i}>{p}</bdi> : p)) : "اختر كلمة وشوف النتيجة."}</p></div></div>
  );
}
