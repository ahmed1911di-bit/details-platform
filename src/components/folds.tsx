"use client";
import { useEffect } from "react";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE = "cubic-bezier(.25,.75,.25,1)";
const LIVE = new WeakMap<HTMLDetailsElement, Animation>();
/** العناصر اللي تطلع وحدة ورا الثانية داخل القسم المفتوح */
const rows = (d: HTMLElement) => {
  let l = [...d.children].filter((e) => e.tagName !== "SUMMARY") as HTMLElement[];
  while (l.length === 1 && l[0].children.length > 1 && !l[0].matches("table,form,p,a")) l = [...l[0].children] as HTMLElement[];
  return l.slice(0, 12);
};
export const stagger = (l: HTMLElement[], step = 45, x = 0) => {
  if (calm()) return;
  l.forEach((e, i) => e.animate([{ opacity: 0, transform: `translate(${x}px,14px)` }, { opacity: 1, transform: "none" }], { duration: 460, delay: i * step, easing: "cubic-bezier(.2,.75,.2,1)", fill: "backwards" }));
};
/** يفتح أو يقفل بارتفاع يتغير بنعومة. نستخدم سكربت لأن متصفح الآيفون ما يدعم هالحركة من الستايل */
export function slideTo(d: HTMLDetailsElement, open: boolean) {
  if (calm() || !d.offsetParent) { d.open = open; return; }
  const from = d.offsetHeight, was = LIVE.get(d);
  was?.cancel();
  d.classList.toggle("closing", !open);
  if (open) d.open = true;
  const sum = d.querySelector<HTMLElement>(":scope>summary")!, box = getComputedStyle(d), edge = d.offsetHeight - d.clientHeight + parseFloat(box.paddingTop) + parseFloat(box.paddingBottom);
  const to = open ? d.offsetHeight : sum.offsetHeight + edge, dist = Math.abs(to - from);
  d.style.overflow = "hidden"; d.style.boxSizing = "border-box";
  const a = d.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: Math.min(open ? 520 : 380, 260 + dist * 0.35), easing: EASE });
  LIVE.set(d, a);
  if (open && !was) stagger(rows(d));
  a.onfinish = () => { if (!open) d.open = false; d.classList.remove("closing"); d.style.overflow = ""; d.style.boxSizing = ""; LIVE.delete(d); };
}
/** كل الأقسام القابلة للفتح في الموقع تستخدم نفس الحركة */
export function Folds() {
  useEffect(() => {
    const f = (e: MouseEvent) => {
      const t = e.target as Element, s = t.closest?.("summary"), d = s?.parentElement;
      if (!s || !(d instanceof HTMLDetailsElement) || e.defaultPrevented || t.closest("a,button,input,select,label") && s.contains(t.closest("a,button,input,select,label"))) return;
      e.preventDefault(); slideTo(d, d.classList.contains("closing") || !d.open);
    };
    document.addEventListener("click", f);
    return () => document.removeEventListener("click", f);
  }, []);
  return null;
}
