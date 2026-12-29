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
    foot = d.closest("dialog") ? null : document.querySelector<HTMLElement>("body>.foot"),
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
    ms = Math.min(300, 180 + h * 0.2);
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
  const foot = LIVE.has(d) ? document.querySelector("body>.foot") : null,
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
  const ms = Math.min(320, 200 + dist * 0.2);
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
/** قائمة من نفس النوع والمستوى: نفس الصف، وداخل نفس القسم الأب */
const kind = (d: Element) =>
    d.matches(".sec") ? "sec" : `${d.classList[0] ?? ""}|${d.parentElement?.classList[0] ?? ""}`,
  above = (d: Element) => d.parentElement!.closest("details"),
  scroller = (d: Element) => {
    const w = d.closest("dialog");
    for (let n: Element | null = w && d.parentElement; n && n !== w; n = n.parentElement)
      if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return n;
    return document.scrollingElement!;
  };
/**
 * فتح قائمة ثانية: اللي كانت مفتوحة من نفس النوع تتقفل لحالها. العنوان اللي ضغطه يبقى تحت إصبعه، واللي
 * حوله ينزلق لمكانه الجديد. النماذج ما نلمسها، لأنه يعبي أكثر من جزء فيها
 */
function shutOthers(d: HTMLDetailsElement) {
  if (d.closest("form,[data-many]")) return;
  const up = above(d),
    box =
      up ??
      d.closest(d.matches(".sec") ? ".adm,dialog,#main" : ".ppanel,.adm,dialog,aside,#main") ??
      document.body,
    l = [...box.querySelectorAll<HTMLDetailsElement>("details[open]")].filter(
      (x) => x !== d && !x.contains(d) && above(x) === up && kind(x) === kind(d) && !x.closest("[data-many]"),
    );
  if (!l.length) return;
  const near: HTMLElement[] = [];
  for (let n: Element | null = d; n && n !== document.body; n = n.parentElement)
    for (const s of n.parentElement?.children ?? [])
      if (s instanceof HTMLElement && !s.contains(d) && !s.matches(`script,style,dialog,${FIXED}`))
        near.push(s);
  near.push(d);
  const seen = near.filter((e) => !/fixed|sticky/.test(getComputedStyle(e).position)),
    was = new Map(seen.map((e) => [e, e.getBoundingClientRect().top])),
    sc = scroller(d),
    root = document.documentElement;
  // كروم يعدّل النزول بنفسه أحيانًا، والآيفون لا: نوقفه ونعدّله حنا
  root.style.overflowAnchor = "none";
  for (const x of l) {
    LIVE.get(x)?.();
    LIVE.delete(x);
    x.classList.remove("closing", "moving");
    x.style.overflow = x.style.boxSizing = "";
    x.open = false;
    x.querySelectorAll<HTMLDetailsElement>("details[open]").forEach((y) => (y.open = false));
  }
  const off = d.getBoundingClientRect().top - was.get(d)!;
  if (Math.abs(off) > 0.5) sc.scrollBy({ top: off, behavior: "instant" });
  requestAnimationFrame(() => (root.style.overflowAnchor = ""));
  if (calm()) return;
  const h = innerHeight;
  for (const [e, y] of was) {
    const r = e.getBoundingClientRect(),
      by = Math.max(-h, Math.min(h, y - r.top));
    if (Math.abs(by) < 1 || !r.height || (r.top > h && y > h) || (r.bottom < 0 && y + r.height < 0)) continue;
    e.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], {
      duration: 260,
      easing: "cubic-bezier(.3,.8,.3,1)",
    });
  }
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
      const open = d.classList.contains("closing") || !d.open;
      if (open) shutOthers(d);
      slideTo(d, open);
    };
    document.addEventListener("click", f);
    return () => document.removeEventListener("click", f);
  }, []);
  return null;
}
