"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** كل جزء يظهر لما توصله وأنت نازل، والعناصر جنب بعض تطلع وحدة ورا الثانية. الدرس والدفع ولوحة التحكم ثابتة عشان التركيز */
const PICK = ["h2", ".card", ".sec", ".crow", ".steps li", ".path li", ".join li", ".faq", ".meet p", ".meet .btn", ".mq", ".fin", ".doc section"].map((x) => `#main ${x}`).join(",");
const OFF = /^\/(admin|lesson|quiz|pay|checkout|login|invoice|mistakes)(\/|$)/;
export function Reveal() {
  const path = usePathname();
  useEffect(() => {
    if (OFF.test(path) || matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const all = [...document.querySelectorAll<HTMLElement>(PICK)].filter((e) => !e.parentElement!.closest(".card,.sec,.fin,dialog,[role=dialog]") && e.getBoundingClientRect().top > innerHeight * 0.92), set = new Set<Element>(all);
    for (const e of all) { let k = 0; for (let p = e.previousElementSibling; p && k < 5; p = p.previousElementSibling) if (set.has(p)) k++; e.style.setProperty("--d", `${(e.classList.contains("sec") ? k % 3 : k) * 80}ms`); e.classList.add("rv"); }
    const io = new IntersectionObserver((es) => { for (const x of es) if (x.isIntersecting || x.boundingClientRect.top < 0) { x.target.classList.add("in"); io.unobserve(x.target); } }, { rootMargin: "0px 0px -7% 0px" });
    all.forEach((e) => io.observe(e));
    return () => { io.disconnect(); all.forEach((e) => e.classList.remove("rv", "in")); };
  }, [path]);
  return null;
}
