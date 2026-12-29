"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** كل جزء يظهر لما توصله وأنت نازل، والعناصر جنب بعض تطلع وحدة ورا الثانية. الدرس والدفع ولوحة التحكم ثابتة عشان التركيز */
const PICK = [
  "h2",
  ".card",
  ".crow",
  ".steps li",
  ".path li",
  ".join li",
  ".faq",
  ".meet p",
  ".meet .btn",
  ".mq",
  ".fin",
  ".doc section",
  "#secs:not(.seen) .sec",
]
  .map((x) => `#main ${x}`)
  .join(",");
const OFF = /^\/(admin|lesson|quiz|pay|checkout|login|invoice|mistakes)(\/|$)/;
/** نزول ناعم يبدأ بهدوء ويوقف بهدوء، وينلغي لو سحب المستخدم بنفسه */
function glide(to: HTMLElement) {
  const from = scrollY,
    dy = () =>
      Math.min(
        to.getBoundingClientRect().top + scrollY - 84,
        document.documentElement.scrollHeight - innerHeight,
      ) - from,
    ms = Math.min(760, 380 + Math.abs(dy()) * 0.22),
    t0 = performance.now();
  let stop = false;
  const end = () => {
    stop = true;
  };
  for (const k of ["wheel", "touchstart", "keydown"]) addEventListener(k, end, { once: true, passive: true });
  const step = (t: number) => {
    if (stop) return;
    const x = Math.min(1, (t - t0) / ms),
      y = x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
    scrollTo(0, from + dy() * y);
    if (x < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
export function Reveal() {
  const path = usePathname();
  // أي زر يودي لمكان في نفس الصفحة ينزل له بنعومة
  useEffect(() => {
    const go = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="#"]:not(.skip)'),
        to = a && a.hash.length > 1 ? document.getElementById(decodeURIComponent(a.hash.slice(1))) : null;
      if (
        !to ||
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        matchMedia("(prefers-reduced-motion: reduce)").matches
      )
        return;
      e.preventDefault();
      history.replaceState(history.state, "", a!.hash);
      glide(to);
    };
    document.addEventListener("click", go);
    return () => document.removeEventListener("click", go);
  }, []);
  useEffect(() => {
    if (
      OFF.test(path) ||
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window) ||
      document.querySelector(".drawer")
    )
      return;
    const all = [...document.querySelectorAll<HTMLElement>(PICK)].filter(
        (e) =>
          !e.parentElement!.closest(".card,.sec,.fin,dialog,[role=dialog]") &&
          e.getBoundingClientRect().top > innerHeight * 0.92,
      ),
      set = new Set<Element>(all);
    for (const e of all) {
      let k = 0;
      for (let p = e.previousElementSibling; p && k < 5; p = p.previousElementSibling) if (set.has(p)) k++;
      e.style.setProperty("--d", `${k * 55}ms`);
      e.classList.add("rv");
    }
    const io = new IntersectionObserver(
      (es) => {
        // التشابترز تطلع بالترتيب: اللي ظهر منها مع بعض، كل واحد بعد اللي فوقه
        let n = 0;
        for (const x of es)
          if (x.isIntersecting || x.boundingClientRect.top < 0) {
            if (x.isIntersecting && x.target.classList.contains("sec"))
              (x.target as HTMLElement).style.setProperty("--d", `${n++ * 55}ms`);
            x.target.classList.add("in");
            io.unobserve(x.target);
          }
      },
      // يبدأ قبل ما توصله شوي، عشان ما يشوف مكان فاضي وهو نازل بسرعة
      { rootMargin: "0px 0px 6% 0px" },
    );
    all.forEach((e) => io.observe(e));
    return () => {
      io.disconnect();
      all.forEach((e) => e.classList.remove("rv", "in"));
    };
  }, [path]);
  return null;
}
