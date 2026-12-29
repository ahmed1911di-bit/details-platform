"use client";
import { useEffect } from "react";
import { tween } from "./grow";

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
/** كل اللي تحت القسم وظاهر على الشاشة: يتحرك معه. الثابت على الشاشة (شريط الدرس) ما نلمسه */
const FIXED = ".lbar,.qbar,.abar,.pvbar,.rbb";
function under(d: Element, reach: number) {
  const l: HTMLElement[] = [];
  for (let n: Element | null = d; n && n !== document.body; n = n.parentElement)
    for (let s = n.nextElementSibling; s; s = s.nextElementSibling) {
      if (!(s instanceof HTMLElement) || s.matches("script,style,dialog") || s.matches(FIXED)) continue;
      const r = s.getBoundingClientRect();
      if (!r.height || r.top > innerHeight + reach || r.bottom < -reach) continue;
      if (getComputedStyle(s).position === "fixed" || s.querySelector(FIXED)) continue;
      l.push(s);
    }
  return l;
}
const pageTop = (e: Element) => e.getBoundingClientRect().top + scrollY;
/**
 * حركة ناعمة بدقة شاشة الجوال (ثلث بكسل)، وكل بطاقة تحت القسم تتحرك كقطعة وحدة.
 * لو غيّرنا الارتفاع بكسور وبس، الآيفون يقرّب النص لحاله والأيقونة لحالها فتهتز. فالتخطيط يتغير ببكسل
 * كامل، والكسر الباقي نحركه بـ transform. وآخر الصفحة (الفوتر) يمشي من أول الحركة لآخرها، حتى لو
 * الصفحة قصيرة وفيها فراغ كان بيخليه واقف ثم ينط
 */
function glide(d: HTMLElement, from: number, to: number, ms: number, foot0: number | null, done: () => void) {
  const dpr = Math.max(1, Math.round(devicePixelRatio)),
    snap = (x: number) => Math.round(x * dpr) / dpr,
    foot = d.closest("dialog") ? null : document.querySelector<HTMLElement>("body>.foot"),
    size = (h: number) => (d.style.height = `${h}px`),
    gap = parseFloat(getComputedStyle(d).marginBottom) || 0;
  size(to);
  const f1 = foot ? pageTop(foot) : 0;
  // الهامش يزيح اللي تحته فعلًا؟ (في بعض الأماكن يندمج مع هامش اللي بعده)
  const next = d.nextElementSibling ?? under(d, 1e5).find((e) => e !== foot),
    y = next ? pageTop(next) : 0;
  d.style.marginBottom = `${gap + 1}px`;
  const loose = !next || Math.abs(pageTop(next) - y - 1) < 0.1;
  d.style.marginBottom = "";
  size(from);
  const f0 = foot0 ?? (foot ? pageTop(foot) : 0),
    l = under(d, Math.abs(to - from)).filter((e) => e !== foot);
  for (const e of l) e.style.willChange = "transform";
  if (foot) foot.style.willChange = "transform";
  let ft = 0;
  const halt = tween(
    ms,
    (p) => {
      const off = snap((from - to) * (1 - p)),
        whole = Math.ceil(off - 0.001),
        rest = off - whole;
      size(to + (loose ? off : whole));
      if (loose) d.style.marginBottom = `${gap - rest}px`;
      for (const e of l) e.style.transform = rest ? `translateY(${rest}px)` : "";
      if (foot) {
        const at = pageTop(foot) - ft;
        ft = snap(f0 + (f1 - f0) * p - at);
        foot.style.transform = `translateY(${ft}px)`;
      }
    },
    () => end(done),
  );
  const end = (f?: () => void) => {
    halt();
    f?.();
    d.style.height = d.style.marginBottom = "";
    for (const e of foot ? [...l, foot] : l) e.style.transform = e.style.willChange = "";
  };
  return () => end();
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
  // ضغط وهي تتحرك: نكمل من نفس المكان
  const foot = LIVE.has(d) ? document.querySelector("body>.foot") : null,
    foot0 = foot && pageTop(foot);
  LIVE.get(d)?.();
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
  const ms = Math.min(500, 300 + dist * 0.35);
  // السهم يلف بنفس مدة القسم
  d.style.setProperty("--fold", `${ms}ms`);
  LIVE.set(
    d,
    glide(d, from, to, ms, foot0, () => {
      if (!open) {
        d.open = false;
        inner();
      }
      d.classList.remove("closing");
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
