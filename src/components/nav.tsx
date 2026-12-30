"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** أي انتقال بالكود (فلتر، تبويب، زر) يشغّل شريط التحميل */
export const navStart = (msg = "") => window.dispatchEvent(new CustomEvent("nav-start", { detail: msg }));
const LAST = { path: "", now: "" };
const before = () => (LAST.now === location.pathname ? LAST.path : LAST.now);
/** الدرس اللي جاي منه. فاضي: أول فتحة للموقع. null: جاي من صفحة ما هي درس */
export const cameFrom = () =>
  !LAST.now
    ? ""
    : (/^\/(lesson|quiz)\/[\w-]+/.exec(before())?.[0] ??
      // حل اختبار كامل: قائمته هي اللي فيها رابط البداية
      before()
        .match(/^(\/exams\/[\w-]+)\/(start|run)/)?.[1]
        .concat("/start") ??
      null);
/**
 * رجع لصفحة: متى نوقفه عند نفس المكان؟ إذا كان فاتح منها درس أو اختبار أو عنصر في لوحة التحكم، لأنه بيكمل من بعده.
 * غير كذا تنفتح من أولها، مثل أي صفحة جديدة. والرئيسية ولوحة الطالب دائمًا من أولها
 */
const INSIDE = /^\/(lesson|quiz)\/|^\/exams\/[\w-]+\/(start|run)|^\/admin\/[\w-]+\/[\w-]+/;
const resume = (to: string) => {
  const from = before();
  return from === to || (INSIDE.test(from) && to !== "/" && to !== "/my");
};
/** لوحة التحكم: رجع من صفحة عنصر كان فاتحه، أو بزر الرجوع: القائمة اللي طلع منها تبقى مفتوحة. غير كذا تنفتح الصفحة وكل شيء مقفل */
export const keepLists = () =>
  !LAST.now || returned() || /^\/(lesson|quiz|admin\/[\w-]+\/[\w-]+)/.test(before());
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
/** مكان النزول في كل صفحة طلع منها، بالترتيب. المتصفح يحفظه بنفسه، بس يضيّعه إذا الصفحة اللي راح لها حدّثت نفسها */
const SPOTS: { url: string; y: number }[] = [];
// لازم نعرف إنه «رجوع» قبل ما Next يرسم الصفحة، فننتظره من أول ما ينقرأ الملف، قبل ما يبدأ Next. 1: للحين ما رجعناه لمكانه
if (typeof window !== "undefined")
  window.addEventListener("popstate", () => (document.documentElement.dataset.back = "1"));
/** الصفحة انفتحت الحين بزر الرجوع: لا تنزّله لمكان ثاني */
export const returned = () => document.documentElement.dataset.back !== undefined;
const here = () => location.pathname + location.search;
/** يرجّعه لمكانه أول ما يطول المحتوى كفاية. لو لمس الشاشة نتركه */
const returnTo = (y: number) => {
  const off = new AbortController(),
    t0 = performance.now(),
    end = t0 + 1500;
  for (const k of ["touchstart", "wheel", "keydown", "pointerdown"])
    addEventListener(k, () => off.abort(), { passive: true, signal: off.signal });
  let ok = 0;
  const step = () => {
    if (off.signal.aborted) return;
    if (Math.abs(scrollY - y) < 3) ok++;
    else if (document.documentElement.scrollHeight - innerHeight >= y - 2) {
      ok = 0;
      window.scrollTo({ top: y, behavior: "instant" });
    }
    // سفاري يرجّع مكانه القديم متأخر شوي، فما نوقف بدري
    if ((ok < 3 || performance.now() < t0 + 350) && performance.now() < end) requestAnimationFrame(step);
    else off.abort();
  };
  step();
};
/** شريط تحميل يطلع لحظة الضغط، ومع الدروس يطلع معه تنبيه صغير إذا طوّل */
export function NavProgress() {
  const path = usePathname(),
    q = useSearchParams().toString(),
    [st, setSt] = useState<"" | "on" | "end">(""),
    [msg, setMsg] = useState(""),
    live = useRef(false),
    // ضغط تبويب: المكان يبقى
    tab = useRef(false),
    from = useRef<{ url: string; y: number }>(undefined),
    r = useRouter();
  /* كل صفحة جديدة تنفتح من أولها. Next يسويها بنفسه، بس في سفاري تفوته إذا الصفحة حوّلت لغيرها
     (مثل «اشترك الآن» لغير المسجل)، فيبقى واقف بنصها. «رجوع» والتبويبات مكانها يبقى */
  useLayoutEffect(() => {
    const stay = tab.current,
      was = from.current;
    tab.current = false;
    from.current = undefined;
    const root = document.documentElement;
    if (root.dataset.back === "1") {
      root.dataset.back = "0";
      const i = SPOTS.findLastIndex((s) => s.url === here());
      const y = i < 0 ? null : SPOTS[i].y;
      if (i >= 0) SPOTS.length = i;
      if (LAST.now !== path && !resume(path)) return returnTo(0);
      return y === null ? undefined : returnTo(y);
    }
    if (was && was.url !== here()) SPOTS.push(was);
    if (SPOTS.length > 60) SPOTS.shift();
    if (!LAST.now || LAST.now === path || (stay && scrollY < 240) || location.hash) return;
    returnTo(0);
  }, [path, q]);
  useEffect(() => {
    if (LAST.now !== path) {
      LAST.path = LAST.now;
      LAST.now = path;
    }
  }, [path]);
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
    const f = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a");
      delete document.documentElement.dataset.back;
      // القائمة الجانبية تنزّل الصفحة شوي وهي مفتوحة في أولها، فما نحسبها
      from.current = { url: here(), y: scrollY - (Number(document.documentElement.dataset.up) || 0) };
      tab.current = !!a?.closest(".tabs,.fchips,.ptabs,.bktabs");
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
    window.addEventListener("nav-start", go);
    window.addEventListener("pageshow", back);
    return () => {
      document.removeEventListener("click", f, true);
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
