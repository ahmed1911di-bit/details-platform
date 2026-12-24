"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Ic } from "./ui";

export function CourseSearch({ q }: { q: string }) {
  const r = useRouter(), path = usePathname(), [v, setV] = useState(q), first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => r.replace(v.trim() ? `${path}?q=${encodeURIComponent(v.trim())}` : path, { scroll: false }), 250);
    return () => clearTimeout(t);
  }, [v, path, r]);
  return <div className="search" style={{ flex: "1 1 260px" }}><Ic n="search" /><input type="search" value={v} onChange={(e) => setV(e.target.value)} placeholder="ابحث في عناوين المادة… مثل Lab أو Generics" aria-label="بحث داخل المادة" /></div>;
}
/** اختصارات للأقسام: تفتح القسم وتنزل له */
export function Jump({ list }: { list: { id: string; label: string }[] }) {
  return <nav className="tabs jump" aria-label="اختصارات الأقسام">{list.map((x) => <a key={x.id} href={`#s-${x.id}`} onClick={(e) => { const d = document.getElementById(`s-${x.id}`) ; if (!d) return; e.preventDefault(); if (d instanceof HTMLDetailsElement) d.open = true; d.scrollIntoView({ behavior: "smooth", block: "start" }); }}><bdi>{x.label}</bdi></a>)}</nav>;
}
export function OpenAll() {
  return <button className="btn" onClick={() => { const l = [...document.querySelectorAll<HTMLDetailsElement>("#secs > details")], open = l.some((d) => !d.open); l.forEach((d) => (d.open = open)); }}>فتح/إغلاق الكل</button>;
}
/** فلاتر عن طريق الرابط: تنحفظ وتنشارك وتشتغل مع زر الرجوع */
export function Filters({ defs }: { defs: { key: string; label: string; value: string; options: [string, string][] }[] }) {
  const r = useRouter(), path = usePathname();
  const go = (k: string, v: string) => {
    const s = new URLSearchParams();
    defs.forEach((d) => { const x = d.key === k ? v : d.value; if (x) s.set(d.key, x); });
    r.replace(s.size ? `${path}?${s}` : path, { scroll: false });
  };
  return (
    <div className="card filters">{defs.map((d) => <label className="sm" key={d.key}><span className="mut">{d.label}</span><select value={d.value} onChange={(e) => go(d.key, e.target.value)}><option value="">الكل</option>{d.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>)}
      {defs.some((d) => d.value) && <button className="btn" style={{ alignSelf: "end" }} onClick={() => r.replace(path, { scroll: false })}>مسح الفلاتر</button>}</div>
  );
}
