/** منحنى cubic-bezier(.4,0,.2,1): بداية هادية ونهاية هادية */
const ease = (x: number) => {
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 18; i++) {
    const m = (lo + hi) / 2;
    if (at(0.4, 0.2, m) < x) lo = m;
    else hi = m;
  }
  return at(0, 1, (lo + hi) / 2);
};
/** يستدعي put بنسبة الحركة (0 إلى 1) كل إطار. يرجّع دالة توقفها بدري */
export function tween(ms: number, put: (p: number) => void, done: () => void) {
  let id = 0,
    t0 = 0;
  const step = (t: number) => {
    t0 ||= t;
    const k = Math.min(1, (t - t0) / ms);
    put(ease(k));
    if (k < 1) id = requestAnimationFrame(step);
    else done();
  };
  put(0);
  id = requestAnimationFrame(step);
  return () => cancelAnimationFrame(id);
}
/**
 * يغيّر ارتفاع المربع بخطوات بكسل كاملة. لو كان الارتفاع بكسور (مثل ما يسوي المتصفح لحاله) فالآيفون يقرّب
 * الأيقونات لحالها والنصوص لحالها، فتهتز داخل البطاقات اللي تحته وهي تتحرك. يرجّع دالة توقفه بدري
 */
export const grow = (e: HTMLElement, from: number, to: number, ms: number, done: () => void) =>
  tween(ms, (p) => (e.style.height = `${to + Math.round((from - to) * (1 - p))}px`), done);

/** اللي يظهر لحاله كقطعة وحدة، ما ندخل داخله */
const BLOCK = ".card,.sec",
  WHOLE =
    "details,table,nav,p,h1,h2,h3,h4,a,button,label,li,pre,iframe,.row,.alert,.empty,.pstep,.it,.cb,.cv,.code,.player,.pdfv,.uline,.trow",
  NOT = "dialog,script,style,.sr,.leave,.pill,.glide,.abar,.pvbar";
type Row = { e: HTMLElement; r: DOMRect };
type Kept = Map<Element, string | null>;
type Opt = {
  /** اللي كان ظاهر قبل التبديل: ما تغيّر منه يبقى ثابت */
  was?: Kept;
  /** الشفافية في البداية */
  from?: number;
  gap?: number;
  ms?: number;
  y?: number;
  /** يدخل داخل البطاقات ويطلّع محتواها سطر بعد سطر */
  inside?: boolean;
  /** العناصر نفسها هي السطور */
  flat?: boolean;
  skip?: (x: Row) => boolean;
};
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const rows = (blocks: Iterable<Element>, { inside, flat }: Opt = {}) => {
  const l: Row[] = [];
  const add = (e: Element, deep: number) => {
    if (!(e instanceof HTMLElement) || e.matches(NOT)) return;
    const r = e.getBoundingClientRect();
    if (!r.height || r.top > innerHeight || r.bottom < 0) return;
    const pos = getComputedStyle(e).position;
    if (pos === "fixed" || pos === "sticky") return;
    const n = e.children.length,
      // أيقونة جنب نص (مثل خانة البحث): تطلع معه
      icon = [...e.children].some((c) => c.matches("svg.i"));
    if (
      deep &&
      n &&
      !icon &&
      !e.matches(WHOLE) &&
      (inside || !e.matches(BLOCK)) &&
      (n > 1 || inside || r.height > 200)
    )
      for (const c of e.children) add(c, deep - 1);
    else l.push({ e, r });
  };
  for (const b of blocks) add(b, flat ? 0 : 5);
  return l;
};
/** اللي ظاهر الحين ونصه، عشان ما نحرّك شيء ما تغيّر بعد التبديل */
export const shown = (blocks: Iterable<Element>): Kept =>
  new Map(rows(blocks).map(({ e }) => [e, e.textContent]));
/** ظهور تدريجي: كل سطر يطلع بعد اللي فوقه. اللي تحت الشاشة ما يتحرك، لأن محد يشوفه */
export function cascade(blocks: Iterable<Element>, o: Opt = {}) {
  if (calm()) return;
  const l = rows(blocks, o).filter(
    (x) => (!o.was?.has(x.e) || o.was.get(x.e) !== x.e.textContent) && !o.skip?.(x),
  );
  // من فوق لتحت، واللي جنب بعض من اليمين
  l.sort((a, b) => (Math.abs(a.r.top - b.r.top) > 8 ? a.r.top - b.r.top : b.r.right - a.r.right));
  const gap = Math.min(o.gap ?? 75, 560 / l.length);
  l.forEach(({ e }, k) => {
    e.getAnimations().forEach((a) => a.cancel());
    e.animate(
      [
        { opacity: o.from ?? 0, transform: `translateY(${o.y ?? 16}px)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: o.ms ?? 480, delay: k * gap, easing: "cubic-bezier(.2,.7,.2,1)", fill: "backwards" },
    );
  });
}
