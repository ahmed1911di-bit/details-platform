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
/**
 * يغيّر ارتفاع المربع بخطوات بكسل كاملة. لو كان الارتفاع بكسور (مثل ما يسوي المتصفح لحاله) فالآيفون يقرّب
 * الأيقونات لحالها والنصوص لحالها، فتهتز داخل البطاقات اللي تحته وهي تتحرك. يرجّع دالة توقفه بدري
 */
export function grow(e: HTMLElement, from: number, to: number, ms: number, done: () => void) {
  let id = 0,
    t0 = 0;
  const put = (k: number) => {
    e.style.height = `${to + Math.round((from - to) * (1 - ease(k)))}px`;
  };
  const step = (t: number) => {
    t0 ||= t;
    const k = Math.min(1, (t - t0) / ms);
    put(k);
    if (k < 1) id = requestAnimationFrame(step);
    else done();
  };
  put(0);
  id = requestAnimationFrame(step);
  return () => cancelAnimationFrame(id);
}

/** اللي يظهر لحاله كقطعة وحدة، ما ندخل داخله */
const WHOLE = ".card,.sec,details,form,table,nav,p,h1,h2,h3,a,button,.alert,.empty";
type Row = { e: HTMLElement; r: DOMRect };
const rows = (blocks: Iterable<Element>) => {
  const l: Row[] = [];
  const add = (e: Element, deep: number) => {
    if (!(e instanceof HTMLElement) || e.matches("dialog,script,style,.leave,.pill")) return;
    const r = e.getBoundingClientRect();
    if (!r.height || r.top > innerHeight || r.bottom < 0) return;
    const pos = getComputedStyle(e).position;
    if (pos === "fixed" || pos === "sticky") return;
    if (deep && e.children.length && !e.matches(WHOLE) && (e.children.length > 1 || r.height > 200))
      for (const c of e.children) add(c, deep - 1);
    else l.push({ e, r });
  };
  for (const b of blocks) add(b, 4);
  return l;
};
/** اللي ظاهر الحين ونصه، عشان ما نحرّك شيء ما تغيّر بعد التبديل */
export const shown = (blocks: Iterable<Element>) =>
  new Map<Element, string | null>(rows(blocks).map(({ e }) => [e, e.textContent]));
/** ظهور تدريجي: كل سطر يطلع بعد اللي فوقه. اللي تحت الشاشة ما يتحرك، لأن محد يشوفه */
export function cascade(blocks: Iterable<Element>, was?: Map<Element, string | null>) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const l = rows(blocks).filter(({ e }) => !was?.has(e) || was.get(e) !== e.textContent);
  // من فوق لتحت، واللي جنب بعض من اليمين
  l.sort((a, b) => (Math.abs(a.r.top - b.r.top) > 8 ? a.r.top - b.r.top : b.r.right - a.r.right));
  const gap = Math.min(75, 560 / l.length);
  l.forEach(({ e }, k) => {
    e.getAnimations().forEach((a) => a.cancel());
    e.animate(
      [
        { opacity: 0, transform: "translateY(16px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 480, delay: k * gap, easing: "cubic-bezier(.2,.7,.2,1)", fill: "backwards" },
    );
  });
}
