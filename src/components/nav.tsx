"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { below } from "./motion";

/** أي انتقال بالكود (فلتر، تبويب، زر) يشغّل شريط التحميل */
export const navStart = (msg = "") => window.dispatchEvent(new CustomEvent("nav-start", { detail: msg }));
const LAST = { path: "", now: "" };
/** زر رجوع: إذا هو جاي من نفس الصفحة يرجعه لمكانه بالضبط، وإذا لا يفتحها من أولها */
export function BackLink({ href, cls, children }: { href: string; cls?: string; children: ReactNode }) {
  const r = useRouter();
  return (
    <Link
      href={href}
      className={cls}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || LAST.path !== new URL(href, location.origin).pathname)
          return;
        e.preventDefault();
        r.back();
      }}
    >
      {children}
    </Link>
  );
}
/** شريط تحميل يطلع لحظة الضغط، ومع الدروس يطلع معه تنبيه صغير إذا طوّل */
export function NavProgress() {
  const path = usePathname(),
    q = useSearchParams().toString(),
    [st, setSt] = useState<"" | "on" | "end">(""),
    [msg, setMsg] = useState(""),
    live = useRef(false),
    from = useRef<Element | null>(null),
    r = useRouter();
  useEffect(() => {
    if (LAST.now !== path) {
      LAST.path = LAST.now;
      LAST.now = path;
    }
  }, [path]);
  const was = useRef(path);
  useEffect(() => {
    const same = was.current === path,
      b =
        same && live.current
          ? [...document.querySelectorAll("#main :is(.tabs,.fchips,.filters)")].find(
              (x) =>
                x === from.current ||
                (from.current && !from.current.isConnected && x.className === from.current.className),
            )
          : null;
    was.current = path;
    from.current = null;
    if (b) below(b);
  }, [path, q]);
  useEffect(() => {
    if (!live.current) return;
    live.current = false;
    setSt("end");
    const t = setTimeout(() => setSt(""), 420);
    return () => clearTimeout(t);
  }, [path, q]);
  useEffect(() => {
    let k = 0;
    const show = (m: string) => {
      clearTimeout(k);
      live.current = true;
      setMsg(m);
      setSt("on");
      k = window.setTimeout(() => {
        live.current = false;
        setSt("");
      }, 15_000);
    };
    const go = (e: Event) => show((e as CustomEvent<string>).detail);
    const touch = (e: Event) => {
      from.current = (e.target as Element).closest?.(".tabs,.fchips,.filters") ?? null;
    };
    const f = (e: MouseEvent) => {
      touch(e);
      const a = (e.target as Element).closest?.("a");
      if (
        !a ||
        e.defaultPrevented ||
        e.button ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        a.target ||
        a.hasAttribute("download") ||
        a.origin !== location.origin ||
        a.pathname.startsWith("/api/")
      )
        return;
      if (a.pathname + a.search !== location.pathname + location.search) return show("");
      // ضغط على الصفحة اللي هو فيها: ما نعيد تحميلها، نرجعه لأولها
      if (a.hash || a.closest(".tabs,.fchips,.ptabs")) return;
      e.preventDefault();
      window.scrollTo({
        top: 0,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
    };
    const back = () => {
      live.current = false;
      setSt("");
    };
    document.addEventListener("click", f, true);
    document.addEventListener("change", touch, true);
    window.addEventListener("nav-start", go);
    window.addEventListener("pageshow", back);
    return () => {
      document.removeEventListener("click", f, true);
      document.removeEventListener("change", touch, true);
      window.removeEventListener("nav-start", go);
      window.removeEventListener("pageshow", back);
      clearTimeout(k);
    };
  }, [r]);
  return st ? (
    <>
      <div className={`navp ${st}`} role="progressbar" aria-label="جاري فتح الصفحة" />
      {st === "on" && msg && (
        <div className="navt" role="status">
          <i className="spin" />
          {msg}
        </div>
      )}
    </>
  ) : null;
}
