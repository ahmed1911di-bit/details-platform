"use client";
import { useLayoutEffect, useState, type ReactNode } from "react";

/** أقسام المادة جنب بعض: كل زر يعرض اللي يخصه بس */
export function Parts({ list, start }: { list: { label: string; icon: ReactNode; body: ReactNode }[]; start: number }) {
  const [at, setAt] = useState(start);
  // رجع من درس: المتصفح يعرض نسخة الصفحة القديمة، فنقرأ القسم من الرابط
  useLayoutEffect(() => { const q = new URLSearchParams(location.search), k = Number(q.get("part")) - 1; if (!q.get("open") && list[k]) setAt(k); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (k: number) => {
    setAt(k);
    // ينحفظ في الرابط: إذا دخل درس ورجع يلقى نفس القسم
    const u = new URL(location.href); if (k) u.searchParams.set("part", String(k + 1)); else u.searchParams.delete("part");
    history.replaceState(history.state, "", u);
  };
  return (
    <div className="parts"><div className="ptabs" role="tablist" aria-label="أقسام المادة" onKeyDown={(e) => { const d = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0; if (!d) return; const k = (at + d + list.length) % list.length; go(k); (e.currentTarget.children[k] as HTMLElement).focus(); }}>
      {list.map((x, k) => <button key={k} id={`pt${k}`} role="tab" aria-selected={k === at} aria-controls={`pp${k}`} tabIndex={k === at ? 0 : -1} onClick={() => go(k)}>{x.icon}<bdi>{x.label}</bdi></button>)}</div>
      {list.map((x, k) => <div key={k} id={`pp${k}`} role="tabpanel" aria-labelledby={`pt${k}`} hidden={k !== at} className="ppanel">{x.body}</div>)}</div>
  );
}

/** الأقسام اللي فتحها الطالب تبقى مفتوحة لما يرجع من الدرس */
const OPENED = new Set<string>();
export function KeepOpen() {
  useLayoutEffect(() => {
    const box = document.getElementById("secs");
    OPENED.forEach((id) => { const d = document.getElementById(id); if (d instanceof HTMLDetailsElement) d.open = true; });
    const f = (e: Event) => { const d = e.target as HTMLDetailsElement; if (!d.id?.startsWith("s-") && !d.id?.startsWith("f-")) return; if (d.open) OPENED.add(d.id); else OPENED.delete(d.id); };
    box?.addEventListener("toggle", f, true);
    return () => box?.removeEventListener("toggle", f, true);
  }, []);
  return null;
}
