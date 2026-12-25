"use client";
import { useLayoutEffect, useRef, type ReactNode } from "react";

/** ينقل بين الأسئلة بحركة: الجديد يدخل من جهته، والارتفاع يتغير بنعومة بدل ما تنقز الصفحة */
export function Slide({ k, children }: { k: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null),
    was = useRef({ k, h: 0 });
  useLayoutEffect(() => {
    const e = ref.current!,
      a = was.current;
    if (a.k !== k) {
      e.getAnimations().forEach((x) => x.cancel());
      const h = e.offsetHeight;
      if (a.h && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const ease = "cubic-bezier(.22,.8,.24,1)";
        e.classList.add("sliding");
        e.animate([{ height: `${a.h}px` }, { height: `${h}px` }], { duration: 420, easing: ease }).onfinish =
          () => e.classList.remove("sliding");
        e.firstElementChild?.animate(
          [
            { opacity: 0, transform: `translateX(${k > a.k ? -44 : 44}px)` },
            { opacity: 1, transform: "none" },
          ],
          { duration: 420, easing: ease },
        );
      }
      was.current = { k, h };
    }
  });
  useLayoutEffect(() => {
    const e = ref.current!,
      o = new ResizeObserver(() => {
        if (!e.classList.contains("sliding")) was.current.h = e.offsetHeight;
      });
    o.observe(e);
    return () => o.disconnect();
  }, []);
  return (
    <div ref={ref} className="slide">
      <div>{children}</div>
    </div>
  );
}
