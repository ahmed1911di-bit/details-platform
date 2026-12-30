"use client";
import { useEffect } from "react";
import { tween } from "./grow";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const tall = (e: Element) => e.getBoundingClientRect().height;
/** الآيفون أحيانًا يعرض الكود مسحوب لآخره أول ما ينفتح قسمه: نحركه ونرجعه لأول السطر */
function settle(d: HTMLElement) {
  const l = [...d.querySelectorAll<HTMLElement>("[dir=ltr], pre")].filter(
    // اللي داخل قائمة ثانية مقفلة ما نقيسه، لأن قياسه يأخر الفتح
    (x) => !x.closest("details:not([open])") && x.scrollWidth > x.clientWidth + 1 && x.scrollLeft <= 0,
  );
  if (!l.length) return;
  l.forEach((x) => (x.scrollLeft = 1));
  requestAnimationFrame(() => l.forEach((x) => (x.scrollLeft = 0)));
}
/**
 * كل اللي تحت القسم وظاهر على الشاشة: يتحرك معه. الثابت على الشاشة (شريط الدرس) ما نلمسه، ولا اللي جنبه
 * (المحتوى جنب قائمة الإدارة). والقائمة الجانبية ما تلمس الصفحة اللي وراها، وإلا تغيّر لون قلاس الهيدر في الآيفون
 */
const ALONE = ".drawer,.sidew";
const FIXED = ".lbar,.qbar,.abar,.pvbar,.rbb";
function under(d: Element, reach: number) {
  const l: HTMLElement[] = [],
    end = d.getBoundingClientRect().bottom - 2;
  for (let n: Element | null = d; n && n !== document.body && !n.matches(ALONE); n = n.parentElement)
    for (let s = n.nextElementSibling; s; s = s.nextElementSibling) {
      if (!(s instanceof HTMLElement) || s.matches("script,style,dialog") || s.matches(FIXED)) continue;
      const r = s.getBoundingClientRect();
      if (!r.height || r.top < end || r.top > innerHeight + reach || r.bottom < -reach) continue;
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
export function glide(
  d: HTMLElement,
  from: number,
  to: number,
  ms: number,
  foot0: number | null,
  done: () => void,
) {
  const dpr = Math.max(1, Math.round(devicePixelRatio)),
    snap = (x: number) => Math.round(x * dpr) / dpr,
    foot = d.closest(`dialog,${ALONE}`) ? null : document.querySelector<HTMLElement>("body>.foot"),
    c = getComputedStyle(d),
    num = (k: string) => parseFloat(c.getPropertyValue(k)) || 0,
    margin = num("margin-bottom"),
    pads = ["padding-top", "padding-bottom", "border-top-width", "border-bottom-width"].map(
      (k) => [k, num(k)] as const,
    ),
    pad = pads.reduce((n, [, v]) => n + v, 0);
  // أقل من صفر: المربع انطوى كله، والباقي ياكل من المسافة اللي بينه وبين اللي تحته
  const size = (h: number, more = 0) => {
    d.style.height = `${Math.max(0, h)}px`;
    d.style.marginBottom = `${margin + Math.min(0, h) + more}px`;
    if (Math.min(from, to) < pad)
      for (const [k, v] of pads) d.style.setProperty(k, `${v * Math.min(1, Math.max(0, h) / pad)}px`);
  };
  size(to);
  const f1 = foot ? pageTop(foot) : 0;
  // الهامش يزيح اللي تحته فعلًا؟ (في بعض الأماكن يندمج مع هامش اللي بعده)
  const next = d.nextElementSibling ?? under(d, 1e5).find((e) => e !== foot),
    y = next ? pageTop(next) : 0;
  size(to, 1);
  const loose = !next || Math.abs(pageTop(next) - y - 1) < 0.1;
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
      if (loose) size(to + off, -rest);
      else size(to + whole);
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
    for (const [k] of pads) d.style.removeProperty(k);
    for (const e of foot ? [...l, foot] : l) e.style.transform = e.style.willChange = "";
  };
  return () => end();
}
/** عنصر ينضاف أو ينشال: مكانه يتوسع أو ينطوي مع مسافته، واللي تحته يتحرك معه. بعد ما ينطوي يبقى مخفي لين ينشال */
export function fold(e: HTMLElement, open: boolean, done?: () => void) {
  const p = e.parentElement,
    h = tall(e);
  if (!h || !p || calm() || e.getAnimations().length || e.style.willChange === "height") {
    if (!open) e.style.display = "none";
    return done?.();
  }
  const c = getComputedStyle(e),
    box = getComputedStyle(p),
    col = box.display === "grid" || (box.display === "flex" && box.flexDirection === "column"),
    gap = col ? parseFloat(box.rowGap) || 0 : 0,
    n = (k: string) => parseFloat(c.getPropertyValue(k)) || 0,
    shut = -(gap + n("margin-bottom") + (col ? n("margin-top") : 0)),
    ms = Math.min(380, 230 + h * 0.25);
  e.style.overflow = "hidden";
  e.style.boxSizing = "border-box";
  e.style.willChange = "height";
  const a = e.animate([{ opacity: open ? 0 : 1 }, { opacity: open ? 1 : 0 }], { duration: ms, fill: "both" });
  glide(e, open ? shut : h, open ? h : shut, ms, null, () => {
    if (!open) e.style.display = "none";
    a.cancel();
    e.style.overflow = e.style.boxSizing = e.style.willChange = "";
    done?.();
  });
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
    d.dispatchEvent(new Event("folded", { bubbles: true }));
    return;
  }
  let from = tall(d);
  // ضغط وهي تتحرك: نكمل من نفس المكان
  const foot = LIVE.has(d) && !d.closest(ALONE) ? document.querySelector("body>.foot") : null,
    foot0 = foot && pageTop(foot);
  LIVE.get(d)?.();
  d.classList.toggle("closing", !open);
  d.classList.add("moving");
  if (open) {
    d.open = true;
    settle(d);
  }
  // ارتفاعه وهو مقفل فعلًا: بعض العناوين تنقص أزرارها إذا انقفلت، فلو حسبناها من شكلها المفتوح تنط آخر الحركة
  const sum = d.querySelector<HTMLElement>(":scope>summary")!;
  let shut = from;
  if (!open) {
    const y = scrollY;
    d.open = false;
    shut = tall(d);
    d.open = true;
    if (scrollY !== y) scrollTo({ top: y, behavior: "instant" });
  }
  const // القسم الطويل: نحرك اللي يشوفه بس. اللي تحت الشاشة ما يبان، ولو حركناه كله صارت الحركة قفزة
    seen = Math.max(shut, innerHeight - d.getBoundingClientRect().top + 60);
  let to = shut;
  if (open) to = Math.min(tall(d), Math.max(from, seen));
  else from = Math.min(from, seen);
  const dist = Math.abs(to - from);
  d.style.overflow = "hidden";
  d.style.boxSizing = "border-box";
  const ms = Math.min(420, 250 + dist * 0.25);
  // السهم يلف بنفس مدة القسم
  sum.style.setProperty("--fold", `${ms}ms`);
  LIVE.set(
    d,
    glide(d, from, to, ms, foot0, () => {
      if (!open) {
        d.open = false;
        inner();
      }
      d.classList.remove("closing", "moving");
      d.style.overflow = "";
      d.style.boxSizing = "";
      LIVE.delete(d);
      d.dispatchEvent(new Event("folded", { bubbles: true }));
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
