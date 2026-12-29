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
    "details,table,nav,p,h1,h2,h3,h4,a,button,label,li,pre,iframe,.row,.alert,.empty,.pstep,.pprog,.bkseg,.it,.cb,.cv,.code,.player,.pdfv,.uline,.trow,.ptabs",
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
  /** كم بكسل تحت الشاشة نحسبه معها، إذا المحتوى بينزلق لفوق وهو يطلع */
  more?: number;
  skip?: (x: Row) => boolean;
  /** ينتظر قبل ما يبدأ */
  wait?: number;
  /** تبديل قسم في نفس الصفحة: أهدى من فتح صفحة، عشان ياخذ باله إن المحتوى تغيّر */
  calm?: boolean;
};
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const rows = (blocks: Iterable<Element>, { inside, flat, more = 0 }: Opt = {}) => {
  const l: Row[] = [];
  const add = (e: Element, deep: number) => {
    if (!(e instanceof HTMLElement) || e.matches(NOT)) return;
    const r = e.getBoundingClientRect();
    if (!r.height || r.top > innerHeight + more || r.bottom < 0) return;
    const pos = getComputedStyle(e).position;
    if (pos === "fixed" || (pos === "sticky" && !e.matches(".pprog,.ptabs"))) return;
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
/** سفاري يقص نقط الياء والجيم من تحت وقت الحركة، لأنها تطلع عن السطر: نوسع السطر مؤقتًا بدون ما يتحرك شيء */
const roomy = (e: HTMLElement) => {
  const c = getComputedStyle(e),
    n = Math.ceil(parseFloat(c.fontSize) * 0.34);
  e.style.paddingBottom = `${parseFloat(c.paddingBottom) + n}px`;
  e.style.marginBottom = `${parseFloat(c.marginBottom) - n}px`;
  return () => {
    e.style.paddingBottom = e.style.marginBottom = "";
  };
};
/** ظهور تدريجي: كل سطر يطلع بعد اللي فوقه. اللي تحت الشاشة ما يتحرك، لأن محد يشوفه */
export function cascade(blocks: Iterable<Element>, o: Opt = {}) {
  if (calm()) return;
  const l = rows(blocks, o).filter(
    (x) => (!o.was?.has(x.e) || o.was.get(x.e) !== x.e.textContent) && !o.skip?.(x),
  );
  // من فوق لتحت، واللي جنب بعض من اليمين
  l.sort((a, b) => (Math.abs(a.r.top - b.r.top) > 8 ? a.r.top - b.r.top : b.r.right - a.r.right));
  // كل الصفحة تصير جاهزة بأقل من نص ثانية مهما كثرت سطورها، عشان ما ينتظر الحركة
  const gap = o.calm ? Math.min(60, 380 / l.length) : Math.min((o.gap ?? 60) * 0.6, 240 / l.length);
  l.forEach(({ e }, k) => {
    e.getAnimations().forEach((a) => a.cancel());
    const back = e.matches("h2,h3") ? roomy(e) : null;
    const a = e.animate(
      [
        { opacity: o.from ?? 0, transform: `translateY(${o.calm ? 16 : Math.min(10, o.y ?? 10)}px)` },
        { opacity: 1, transform: "none" },
      ],
      {
        duration: o.calm ? 480 : Math.min(340, o.ms ?? 340),
        delay: (o.wait ?? 0) + k * gap,
        easing: "cubic-bezier(.2,.7,.2,1)",
        fill: "backwards",
      },
    );
    if (back) a.onfinish = a.oncancel = back;
  });
}

/** أماكن العناصر اللي بتبقى بعد التبديل */
export const spots = (l: Iterable<Element>) => new Map([...l].map((e) => [e, e.getBoundingClientRect().top]));
/** تغيّر مكانها: تنزلق من مكانها القديم للجديد بدل ما تنط */
export function settle(was: Map<Element, number>, ms = 340) {
  if (calm()) return;
  const now = spots(was.keys());
  was.forEach((y, e) => {
    const top = now.get(e)!,
      h = innerHeight;
    if (!e.isConnected || Math.abs(y - top) < 1 || (y > h && top > h) || top < -h) return;
    e.animate([{ transform: `translateY(${Math.max(-h, Math.min(h, y - top))}px)` }, { transform: "none" }], {
      duration: ms,
      easing: "cubic-bezier(.4,0,.2,1)",
    });
  });
}
/** سطر أو سطرين تغيّر نصهم في مكانهم: الجديد يطلع بهدوء */
export const freshen = (l: Iterable<Element>) => {
  if (!calm())
    for (const e of l)
      e.animate(
        [
          { opacity: 0, transform: "translateY(6px)" },
          { opacity: 1, transform: "none" },
        ],
        {
          duration: 280,
          easing: "cubic-bezier(.2,.7,.2,1)",
        },
      );
};
/** اللي تحت الشاشة يطلع أول ما توصله وأنت نازل. ما نخفيه قبلها، فلو ما اشتغلت الحركة يبقى ظاهر */
export function onReach(l: Iterable<Element>) {
  if (calm() || !("IntersectionObserver" in window)) return () => {};
  const o = new IntersectionObserver((es) => {
    let k = 0;
    for (const { target: e, isIntersecting: on, boundingClientRect: r } of es) {
      if (!on) continue;
      o.unobserve(e);
      if (r.top > innerHeight * 0.6 && !e.getAnimations().length)
        e.animate(
          [
            { opacity: 0, transform: "translateY(10px)" },
            { opacity: 1, transform: "none" },
          ],
          {
            duration: 360,
            delay: k++ * 40,
            easing: "cubic-bezier(.2,.7,.2,1)",
            fill: "backwards",
          },
        );
    }
  });
  for (const e of l) if (e.getBoundingClientRect().top >= innerHeight) o.observe(e);
  return () => o.disconnect();
}
/** ينزل للعنصر بهدوء. لو لمس الشاشة أو حرّك الصفحة بنفسه نوقف ونتركه */
export function goDown(e: Element) {
  const y0 = scrollY,
    pad = parseFloat(getComputedStyle(e).scrollMarginTop) || 0,
    to = () =>
      Math.max(
        0,
        Math.min(
          e.getBoundingClientRect().top + scrollY - pad,
          document.documentElement.scrollHeight - innerHeight,
        ),
      ),
    put = (y: number) => scrollTo({ top: y, behavior: "instant" });
  if (calm()) return put(to());
  const off = new AbortController(),
    halt = tween(
      Math.min(680, 340 + Math.abs(to() - y0) * 0.3),
      (p) => put(y0 + (to() - y0) * p),
      () => off.abort(),
    );
  for (const k of ["touchstart", "wheel", "keydown", "pointerdown"])
    addEventListener(
      k,
      () => {
        halt();
        off.abort();
      },
      { passive: true, signal: off.signal },
    );
}
