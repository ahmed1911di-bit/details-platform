"use client";
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE = "cubic-bezier(.3,.7,.2,1)";
/**
 * تبديل هادئ داخل نفس المكان: القديم يخفت والجديد يطلع فوقه، والارتفاع يتغير بنعومة.
 * from ارتفاع القديم، وx حركة بسيطة على الجنب، وshift كم نزلت الصفحة قبل التبديل. يرجّع دالة توقفه بدري
 */
export function swap(
  box: HTMLElement,
  old: HTMLElement,
  now: HTMLElement,
  { from, x = 0, shift = 0, end }: { from: number; x?: number; shift?: number; end: () => void },
) {
  old.classList.add("going"); // يطلع من الحساب قبل ما نقيس الجديد
  old.style.top = `${-shift}px`;
  const to = box.offsetHeight,
    seen = Math.max(120, innerHeight - box.getBoundingClientRect().top),
    h = [Math.min(Math.max(80, from - shift), seen), Math.min(to, seen)];
  box.classList.add("sliding");
  const l = [
    old.animate([{ opacity: 1 }, { opacity: 0, transform: `translateX(${-x * 0.6}px)` }], {
      duration: 150,
      easing: "ease-out",
      fill: "forwards",
    }),
    now.animate(
      [
        { opacity: 0, transform: `translateX(${x}px)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: 260, delay: 50, easing: EASE, fill: "backwards" },
    ),
    box.animate([{ height: `${h[0]}px` }, { height: `${h[1]}px` }], { duration: 310, easing: EASE }),
  ];
  let over = false;
  const stop = () => {
    if (over) return;
    over = true;
    l.forEach((a) => a.cancel());
    box.classList.remove("sliding");
    old.classList.remove("going");
    old.style.top = "";
    end();
  };
  l[2].onfinish = stop;
  return stop;
}
/** ينقل بين الأسئلة: إطار الكرت ثابت، والسؤال القديم يخفت والجديد يطلع مكانه */
export function Slide({ k, shift, children }: { k: number; shift?: RefObject<number>; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null),
    was = useRef<{ k: number; h: number; e: HTMLElement | null }>({ k, h: 0, e: null }),
    stop = useRef<() => void>(undefined);
  useLayoutEffect(() => {
    const e = ref.current!,
      a = was.current,
      now = e.querySelector<HTMLElement>(":scope>:not(.going)")!;
    if (a.k !== k) {
      stop.current?.();
      const old = a.e;
      if (a.h && old && !old.isConnected && !calm()) {
        // العنصر القديم طلع من الصفحة، نرجّعه لحظة بس عشان يخفت
        old.inert = true;
        old.setAttribute("aria-hidden", "true");
        old.querySelectorAll("[id],[name]").forEach((n) => {
          n.removeAttribute("id");
          n.removeAttribute("name");
        });
        e.append(old);
        stop.current = swap(e, old, now, {
          from: a.h,
          x: k > a.k ? -18 : 18,
          shift: shift?.current ?? 0,
          end: () => old.remove(),
        });
      }
    }
    was.current = { k, h: e.classList.contains("sliding") ? a.h : e.offsetHeight, e: now };
    if (shift) shift.current = 0;
  });
  useLayoutEffect(() => {
    const e = ref.current!,
      o = new ResizeObserver(() => {
        if (!e.classList.contains("sliding")) was.current.h = e.offsetHeight;
      });
    o.observe(e);
    return () => {
      o.disconnect();
      stop.current?.();
    };
  }, []);
  return (
    <div ref={ref} className="slide">
      <div key={k}>{children}</div>
    </div>
  );
}
