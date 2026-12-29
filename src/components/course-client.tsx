"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { navStart, returned } from "./nav";
import { Ic } from "./ui";

export function CourseSearch({
  q,
  hint = "ابحث في عناوين المادة… مثل Lab أو Generics",
  label = "بحث داخل المادة",
}: {
  q: string;
  hint?: string;
  label?: string;
}) {
  const r = useRouter(),
    path = usePathname(),
    [v, setV] = useState(q),
    first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => {
      navStart();
      r.replace(v.trim() ? `${path}?q=${encodeURIComponent(v.trim())}` : path, { scroll: false });
    }, 250);
    return () => clearTimeout(t);
  }, [v, path, r]);
  return (
    <div className="search" style={{ flex: "1 1 260px" }}>
      <Ic n="search" />
      <input
        type="search"
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder={hint}
        aria-label={label}
      />
    </div>
  );
}
/** جاي من خطة المذاكرة لتشابتر معين: ننزل له بهدوء */
export function OpenAt({ id }: { id: string }) {
  useEffect(() => {
    if (returned()) return;
    const t = setTimeout(
      () =>
        document.getElementById(`s-${id}`)?.scrollIntoView({
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
          block: "start",
        }),
      350,
    );
    return () => clearTimeout(t);
  }, [id]);
  return null;
}
/** فلاتر عن طريق الرابط: تنحفظ وتنشارك وتشتغل مع زر الرجوع */
export function Filters({
  defs,
}: {
  defs: { key: string; label: string; value: string; all?: string; options: [string, string][] }[];
}) {
  const r = useRouter(),
    path = usePathname();
  const go = (k: string, v: string) => {
    const s = new URLSearchParams();
    defs.forEach((d) => {
      const x = d.key === k ? v : d.value;
      if (x) s.set(d.key, x);
    });
    navStart();
    r.replace(s.size ? `${path}?${s}` : path, { scroll: false });
  };
  return (
    <div className="card filters">
      {defs
        .filter((d) => d.label)
        .map((d) => (
          <label className="sm" key={d.key}>
            <span className="mut">{d.label}</span>
            <select value={d.value} onChange={(e) => go(d.key, e.target.value)}>
              <option value="">{d.all ?? "الكل"}</option>
              {d.options.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        ))}
      {defs.some((d) => d.label && d.value) && (
        <button
          type="button"
          className="btn"
          style={{ alignSelf: "end" }}
          onClick={() => {
            const s = new URLSearchParams(
              defs.filter((d) => !d.label && d.value).map((d) => [d.key, d.value]),
            );
            navStart();
            r.replace(s.size ? `${path}?${s}` : path, { scroll: false });
          }}
        >
          مسح الفلاتر
        </button>
      )}
    </div>
  );
}
