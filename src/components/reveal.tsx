"use client";
import { useEffect } from "react";

/** الرئيسية: كل جزء يظهر لما توصله وأنت نازل، والعناصر جنب بعض تطلع وحدة ورا الثانية */
const PICK = ".hsec h2,.ccard,.path li,.join li,.faq,.meet p,.meet .btn,.says h2,.says .mq";
export function Reveal() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const l = [...document.querySelectorAll<HTMLElement>("#main " + PICK.split(",").join(",#main "))].filter((e) => e.getBoundingClientRect().top > innerHeight * 0.92);
    for (const e of l) { const k = [...e.parentElement!.children].filter((x) => l.includes(x as HTMLElement)).indexOf(e); e.style.setProperty("--d", `${Math.min(k, 6) * 90}ms`); e.classList.add("rv"); }
    const io = new IntersectionObserver((es) => { for (const x of es) if (x.isIntersecting || x.boundingClientRect.top < 0) { x.target.classList.add("in"); io.unobserve(x.target); } }, { rootMargin: "0px 0px -8% 0px" });
    l.forEach((e) => io.observe(e));
    return () => { io.disconnect(); l.forEach((e) => e.classList.remove("rv", "in")); };
  }, []);
  return null;
}
