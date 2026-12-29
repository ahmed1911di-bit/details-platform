"use client";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** شريط التحديد في القوائم: ينتقل بنعومة للصفحة المضغوطة ويخليها ظاهرة داخل القائمة */
export function useGlide(box: RefObject<HTMLElement | null>, to: string) {
  const was = useRef<string | null>(null);
  useLayoutEffect(() => {
    const b = box.current,
      g = b?.querySelector<HTMLElement>(":scope>.glide");
    if (!b || !g) return;
    const put = (move: boolean) => {
      const a = b.querySelector<HTMLElement>("a.on"),
        d = a?.closest("details");
      // قسمها مقفول أو قاعد ينفتح وينقفل: المتصفح يعطي الصفحة ارتفاع حتى وهي مخفية، فيبقى التظليل لحاله فوق الفراغ
      if (!a || !a.offsetHeight || (d && (!d.open || d.classList.contains("moving")))) {
        g.style.opacity = "0";
        return;
      }
      const fresh = g.style.opacity !== "1";
      g.style.transition = move && !fresh && !calm() ? "" : "none";
      g.style.height = `${a.offsetHeight}px`;
      g.style.transform = `translateY(${a.offsetTop}px)`;
      g.style.opacity = "1";
      b.classList.add("gl");
      if (a.offsetTop < b.scrollTop + 8 || a.offsetTop + a.offsetHeight > b.scrollTop + b.clientHeight - 8)
        b.scrollTo({ top: a.offsetTop - b.clientHeight / 2, behavior: move && !calm() ? "smooth" : "auto" });
    };
    put(was.current !== null && was.current !== to);
    was.current = to;
    let first = true;
    const o = new ResizeObserver(() => {
      if (first) first = false;
      else put(false);
    });
    b.querySelectorAll("section").forEach((s) => o.observe(s));
    const f = () => put(false);
    b.addEventListener("folded", f);
    return () => {
      o.disconnect();
      b.removeEventListener("folded", f);
    };
  }, [box, to]);
  useEffect(
    () => () => {
      was.current = null;
    },
    [],
  );
}
