"use client";
import { useEffect } from "react";
import { grow } from "./grow";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const tall = (e: Element) => e.getBoundingClientRect().height;
/** الآيفون أحيانًا يعرض الكود مسحوب لآخره أول ما ينفتح قسمه: نحركه ونرجعه لأول السطر */
function settle(d: HTMLElement) {
  const l = [...d.querySelectorAll<HTMLElement>("[dir=ltr], pre")].filter(
    (x) => x.scrollWidth > x.clientWidth + 1 && x.scrollLeft <= 0,
  );
  if (!l.length) return;
  l.forEach((x) => (x.scrollLeft = 1));
  requestAnimationFrame(() => l.forEach((x) => (x.scrollLeft = 0)));
}
const LIVE = new WeakMap<HTMLDetailsElement, () => void>();
/** يفتح أو يقفل بارتفاع يتغير بنعومة: المحتوى ثابت مكانه والقسم ينزل لتحت، والقفل نفس الحركة بالعكس. نستخدم سكربت لأن متصفح الآيفون ما يدعم هالحركة من الستايل */
export function slideTo(d: HTMLDetailsElement, open: boolean) {
  // إذا انقفل القسم يتقفل معه كل اللي مفتوح داخله، بعد ما تخلص الحركة عشان ما ينط
  const inner = () =>
    d.querySelectorAll<HTMLDetailsElement>("details[open]").forEach((x) => {
      x.open = false;
    });
  if (calm() || !d.offsetParent) {
    d.open = open;
    if (!open) inner();
    return;
  }
  let from = tall(d);
  LIVE.get(d)?.();
  d.style.height = "";
  d.classList.toggle("closing", !open);
  if (open) {
    d.open = true;
    settle(d);
  }
  const sum = d.querySelector<HTMLElement>(":scope>summary")!,
    box = getComputedStyle(d),
    px = (...k: string[]) => k.reduce((n, x) => n + (parseFloat(box.getPropertyValue(x)) || 0), 0),
    shut = tall(sum) + px("border-top-width", "border-bottom-width", "padding-top", "padding-bottom"),
    // القسم الطويل: نحرك اللي يشوفه بس. اللي تحت الشاشة ما يبان، ولو حركناه كله صارت الحركة قفزة
    seen = Math.max(shut, innerHeight - d.getBoundingClientRect().top + 60);
  let to = shut;
  if (open) to = Math.min(tall(d), Math.max(from, seen));
  else from = Math.min(from, seen);
  const dist = Math.abs(to - from);
  d.style.overflow = "hidden";
  d.style.boxSizing = "border-box";
  LIVE.set(
    d,
    grow(d, from, to, Math.min(480, 280 + dist * 0.3), () => {
      if (!open) {
        d.open = false;
        inner();
      }
      d.classList.remove("closing");
      d.style.height = "";
      d.style.overflow = "";
      d.style.boxSizing = "";
      LIVE.delete(d);
    }),
  );
}
/** كل الأقسام القابلة للفتح في الموقع تستخدم نفس الحركة */
export function Folds() {
  useEffect(() => {
    const f = (e: MouseEvent) => {
      const t = e.target as Element,
        s = t.closest?.("summary"),
        d = s?.parentElement;
      if (
        !s ||
        !(d instanceof HTMLDetailsElement) ||
        e.defaultPrevented ||
        (t.closest("a,button,input,select,label") && s.contains(t.closest("a,button,input,select,label")))
      )
        return;
      e.preventDefault();
      slideTo(d, d.classList.contains("closing") || !d.open);
    };
    document.addEventListener("click", f);
    return () => document.removeEventListener("click", f);
  }, []);
  return null;
}
