"use client";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { below, shownBelow } from "./motion";

/** يخلي الزر المختار ظاهر إذا الشريط ينسحب يمين ويسار */
export const intoView = (e: HTMLElement | null | undefined, smooth = true) => {
  const box = e?.parentElement;
  if (!e || !box || box.scrollWidth <= box.clientWidth) return;
  const a = e.getBoundingClientRect(),
    b = box.getBoundingClientRect();
  box.scrollBy({ left: a.left + a.width / 2 - (b.left + b.width / 2), behavior: smooth ? "smooth" : "auto" });
};
/** تبويبات تتلون لحظة الضغط، والضغط على المختار ما يسوي شيء */
export function TabLinks({
  list,
  cls = "tabs",
  label,
}: {
  list: { href: string; label: ReactNode; on: boolean }[];
  cls?: "tabs" | "fchips" | "bktabs";
  label?: string;
}) {
  const cur = list.find((x) => x.on)?.href ?? "",
    [to, setTo] = useState(cur),
    box = useRef<HTMLElement>(null),
    first = useRef(true);
  useEffect(() => setTo(cur), [cur]);
  // وصل محتوى التبويب الجديد: يطلع سطر بعد سطر
  const was = useRef(cur),
    seen = useRef<Map<Element, string | null>>(undefined);
  useLayoutEffect(() => {
    if (was.current === cur) return;
    was.current = cur;
    below(box.current!, seen.current);
    seen.current = undefined;
  }, [cur]);
  // لو ما انفتحت الصفحة (انقطع النت مثلًا) يرجع اللون لمكانه
  useEffect(() => {
    if (to === cur) return;
    const t = setTimeout(() => setTo(cur), 12_000);
    return () => clearTimeout(t);
  }, [to, cur]);
  useEffect(() => {
    intoView(box.current?.querySelector<HTMLElement>(".on"), !first.current);
    first.current = false;
  }, [to]);
  return (
    <nav className={cls} ref={box} aria-label={label}>
      {list.map((x) => (
        <Link
          key={x.href}
          href={x.href}
          prefetch
          scroll={false}
          className={x.href === to ? "on" : ""}
          aria-current={x.on ? "page" : undefined}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey) return;
            if (x.on) {
              e.preventDefault();
              setTo(cur);
            } else {
              seen.current = shownBelow(box.current!);
              setTo(x.href);
            }
          }}
        >
          {typeof x.label === "string" ? <bdi>{x.label}</bdi> : x.label}
        </Link>
      ))}
    </nav>
  );
}
