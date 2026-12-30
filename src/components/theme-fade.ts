const PROPS = [
  "color",
  "backgroundColor",
  "borderTopColor",
  "borderBottomColor",
  "borderLeftColor",
  "borderRightColor",
  "boxShadow",
  "stroke",
  "fill",
] as const;
const FADE = { duration: 300, easing: "ease" };
/**
 * تبديل الفاتح والداكن في الجوال: كل عنصر ظاهر يتدرج من لونه القديم للجديد.
 * المتصفح عنده طريقة جاهزة (يصور الصفحة ويبدل بين الصورتين)، بس صورته في الآيفون ما تشمل مكان الساعة ولا الزجاج،
 * فيرمش اللي فوق وقت التبديل
 */
export function themeFade(set: () => void) {
  const root = document.documentElement,
    seen: [Element, string | undefined, Record<string, string>][] = [],
    read = (s: CSSStyleDeclaration) => Object.fromEntries(PROPS.map((p) => [p, s[p]]));
  const pg = () => getComputedStyle(document.body).getPropertyValue("--pg"),
    was = pg();
  // حركات الألوان العادية نوقفها، وإلا نقرأ اللون القديم على إنه الجديد
  root.dataset.thm = "";
  for (const e of [root, document.body, ...document.body.querySelectorAll("*")]) {
    const r = e.getBoundingClientRect();
    if (e !== root && e !== document.body && (!r.width || r.bottom < -120 || r.top > innerHeight + 120))
      continue;
    if (e.closest("dialog:not([open]),video,iframe")) continue;
    seen.push([e, undefined, read(getComputedStyle(e))]);
    for (const w of ["::before", "::after"]) {
      const s = getComputedStyle(e, w);
      if (s.content !== "none" && s.content !== "normal") seen.push([e, w, read(s)]);
    }
  }
  set();
  const news = seen.map(([e, w]) => read(getComputedStyle(e, w))),
    page = pg();
  if (page !== was) document.body.animate({ "--pg": [was, page] } as PropertyIndexedKeyframes, FADE);
  seen.forEach(([e, pseudoElement, a], i) => {
    const b = news[i],
      k: Record<string, string[]> = {};
    for (const p of PROPS) if (a[p] !== b[p]) k[p] = [a[p], b[p]];
    if (Object.keys(k).length) e.animate(k, { ...FADE, pseudoElement });
  });
  setTimeout(() => delete root.dataset.thm, 340);
}
