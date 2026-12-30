"use client";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** ظاهر فعلًا؟ المتصفح يعطي الصفحة ارتفاع حتى وقسمها مقفول */
const seen = (a: HTMLElement) => {
  const d = a.closest("details");
  return !!a.offsetHeight && (!d || (d.open && !d.classList.contains("closing")));
};
/**
 * شريط التحديد في القوائم: ينتقل بنعومة للصفحة المضغوطة ويخليها ظاهرة داخل القائمة.
 * الشريط يطلع وقت الانتقال بس. بعدها اللون خلفية السطر نفسه، فإذا انفتحت مجموعة أو انقفلت يمشي معه وما يروح لغيره
 */
export function useGlide(box: RefObject<HTMLElement | null>, to: string) {
  const last = useRef<{ to: string; a: HTMLElement | null; y: number } | null>(null);
  useLayoutEffect(() => {
    const b = box.current,
      g = b?.querySelector<HTMLElement>(":scope>.glide"),
      a = b?.querySelector<HTMLElement>("a.on") ?? null;
    if (!b || !g) return;
    const at = (e: HTMLElement) =>
        e.getBoundingClientRect().top - b.getBoundingClientRect().top - b.clientTop + b.scrollTop,
      was = last.current,
      from = !was?.a ? null : seen(was.a) ? at(was.a) : was.a.isConnected ? null : was.y;
    if (!a || !seen(a)) {
      last.current = { to, a: null, y: 0 };
      return;
    }
    const y = at(a),
      move = !!was && was.to !== to && !calm();
    last.current = { to, a, y };
    if (y < b.scrollTop + 8 || y + a.offsetHeight > b.scrollTop + b.clientHeight - 8)
      b.scrollTo({ top: y - b.clientHeight / 2, behavior: move ? "smooth" : "auto" });
    if (!move || from === null || Math.abs(from - y) < 1) return;
    g.style.transition = "none";
    g.style.height = `${a.offsetHeight}px`;
    g.style.transform = `translateY(${from}px)`;
    g.style.opacity = "1";
    b.classList.add("gl");
    void g.offsetHeight;
    g.style.transition = "";
    g.style.transform = `translateY(${y}px)`;
    const stop = () => {
      clearTimeout(t);
      b.classList.remove("gl");
      g.style.transition = "none";
      g.style.opacity = "0";
      b.removeEventListener("click", fold);
    };
    // فتح مجموعة والشريط لسا يتحرك: يوقف، واللون يبقى مع سطره
    const fold = (e: MouseEvent) => (e.target as Element).closest("summary") && stop();
    b.addEventListener("click", fold);
    const t = window.setTimeout(stop, 330);
    return stop;
  }, [box, to]);
  useEffect(
    () => () => {
      last.current = null;
    },
    [],
  );
}
