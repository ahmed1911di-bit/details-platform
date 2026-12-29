"use client";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cascade } from "./grow";
import { cameFrom } from "./nav";
import { intoView } from "./tabs";

/** أقسام المادة جنب بعض: كل زر يعرض اللي يخصه بس. إذا كثرت ينسحب الشريط، وتقدر تسحب المحتوى نفسه يمين ويسار */
export function Parts({
  list,
  start,
  param = "part",
  name = "أقسام المادة",
}: {
  /** key: اسم القسم في الرابط، ولو ما انكتب يصير رقمه. tag: رقم صغير فوق الأيقونة */
  list: { key?: string; label: string; icon: ReactNode; tag?: ReactNode; body: ReactNode }[];
  start: number;
  param?: string;
  name?: string;
}) {
  const [at, setAt] = useState(start),
    box = useRef<HTMLDivElement>(null),
    was = useRef(start),
    touch = useRef<{ x: number; y: number } | null>(null);
  // رجع من درس: المتصفح يعرض نسخة الصفحة القديمة، فنقرأ القسم من الرابط
  useLayoutEffect(() => {
    const q = new URLSearchParams(location.search),
      v = q.get(param),
      k = list.findIndex((x, i) => (x.key ?? String(i + 1)) === v);
    if (!q.get("open") && list[k] && k !== at) {
      was.current = k;
      setAt(k);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (k: number) => {
    if (k === at || !list[k]) return;
    setAt(k);
    // ينحفظ في الرابط: إذا دخل درس ورجع يلقى نفس القسم
    const u = new URL(location.href);
    u.searchParams.delete("open");
    if (k) u.searchParams.set(param, list[k].key ?? String(k + 1));
    else u.searchParams.delete(param);
    history.replaceState(history.state, "", u);
  };
  useLayoutEffect(() => {
    const e = box.current!;
    intoView(e.querySelector<HTMLElement>("[role=tab][aria-selected=true]"), was.current !== at);
    if (was.current === at) return;
    const now = e.querySelector<HTMLElement>(`#pp${at}`)!;
    was.current = at;
    for (const c of now.children) if (c.classList.contains("rv")) c.classList.add("in", "still");
    document.getElementById("secs")?.classList.add("seen");
    // كان نازل تحت: نرجع لأول القائمة، وشريط الأقسام يبقى مكانه
    const top = e.getBoundingClientRect().top;
    if (top < 0) window.scrollTo({ top: scrollY + top - 84, behavior: "auto" });
    // كل قسم يطلع بعد اللي فوقه
    cascade(now.children, { calm: true });
  }, [at]);
  useEffect(() => {
    const e = box.current!;
    const free = (t: EventTarget | null) => {
      for (let n = t as HTMLElement | null; n && n !== e; n = n.parentElement)
        if (n.scrollWidth > n.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(n).overflowX))
          return false;
      return true;
    };
    const s = (v: TouchEvent) => {
      const p = v.touches[0];
      touch.current =
        v.touches.length === 1 && p.clientX > 28 && p.clientX < innerWidth - 28 && free(v.target)
          ? { x: p.clientX, y: p.clientY }
          : null;
    };
    const f = (v: TouchEvent) => {
      const a = touch.current,
        p = v.changedTouches[0];
      touch.current = null;
      if (!a) return;
      const dx = p.clientX - a.x,
        dy = p.clientY - a.y;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) go(at + (dx > 0 ? 1 : -1));
    };
    e.addEventListener("touchstart", s, { passive: true });
    e.addEventListener("touchend", f, { passive: true });
    return () => {
      e.removeEventListener("touchstart", s);
      e.removeEventListener("touchend", f);
    };
  });
  return (
    <div className="parts" ref={box}>
      <div
        className="ptabs"
        role="tablist"
        aria-label={name}
        onKeyDown={(e) => {
          const d = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
          if (!d) return;
          e.preventDefault();
          const k = (at + d + list.length) % list.length;
          go(k);
          (e.currentTarget.children[k] as HTMLElement).focus({ preventScroll: true });
        }}
      >
        {list.map((x, k) => (
          <button
            type="button"
            key={k}
            id={`pt${k}`}
            role="tab"
            aria-selected={k === at}
            aria-controls={`pp${k}`}
            tabIndex={k === at ? 0 : -1}
            onClick={() => go(k)}
          >
            {x.icon}
            <bdi>{x.label}</bdi>
            {x.tag}
          </button>
        ))}
      </div>
      <div className="ppanels">
        {list.map((x, k) => (
          <div
            key={k}
            id={`pp${k}`}
            role="tabpanel"
            aria-labelledby={`pt${k}`}
            hidden={k !== at}
            className="ppanel"
          >
            {x.body}
          </div>
        ))}
      </div>
    </div>
  );
}

/** دخل صفحة ثانية: القوائم تتقفل. بس لو رجع من درس، القائمة اللي فيها هذا الدرس تبقى مفتوحة عشان يكمل من مكانه */
function keepOnly(set: Set<string>) {
  const from = cameFrom();
  if (from === "") return;
  for (const id of [...set])
    if (!from || !document.getElementById(id)?.querySelector(`a[href^="${from}"]`)) set.delete(id);
}
/** القائمة اللي طلع منها الطالب لدرس تبقى مفتوحة لما يرجع. والظهور التدريجي لأول فتحة للصفحة بس: مو إذا رجع من درس، ولا إذا فتح تشابتر */
const OPENED = new Set<string>();
export function KeepOpen() {
  useLayoutEffect(() => {
    const box = document.getElementById("secs");
    keepOnly(OPENED);
    OPENED.forEach((id) => {
      const d = document.getElementById(id);
      if (d instanceof HTMLDetailsElement) d.open = true;
    });
    const f = (e: Event) => {
      const d = e.target as HTMLDetailsElement;
      if (!d.id?.startsWith("s-") && !d.id?.startsWith("f-")) return;
      if (d.open) OPENED.add(d.id);
      else OPENED.delete(d.id);
    };
    box?.addEventListener("toggle", f, true);
    const seen = () => box?.classList.add("seen"),
      back = !!box?.querySelector("details.sec[open]") || new URLSearchParams(location.search).has("open");
    if (back) seen();
    const t = setTimeout(seen, 2000);
    // أول ما يفتح تشابتر: اللي تحته يصير ظاهر على طول، عشان ما يطلع مكانه فاضي
    const all = (e: Event) => {
      if ((e.target as Element).closest?.("summary"))
        box!.querySelectorAll(".sec.rv:not(.in)").forEach((x) => x.classList.add("in", "still"));
    };
    box?.addEventListener("click", all, true);
    return () => {
      clearTimeout(t);
      box?.removeEventListener("toggle", f, true);
      box?.removeEventListener("click", all, true);
    };
  }, []);
  return null;
}

/** الاختبار السابق اللي فتحه يبقى مفتوح لما يرجع من فيديو الحل */
const EXAMS = new Set<string>();
export function KeepExams({ id }: { id: string }) {
  useLayoutEffect(() => {
    const box = document.getElementById(id);
    keepOnly(EXAMS);
    EXAMS.forEach((id) => {
      const d = document.getElementById(id);
      if (d instanceof HTMLDetailsElement) d.open = true;
    });
    const f = (e: Event) => {
      const d = e.target as HTMLDetailsElement;
      if (!/^xg?-/.test(d.id ?? "")) return;
      if (d.open) EXAMS.add(d.id);
      else EXAMS.delete(d.id);
    };
    box?.addEventListener("toggle", f, true);
    return () => box?.removeEventListener("toggle", f, true);
  }, []);
  return null;
}
