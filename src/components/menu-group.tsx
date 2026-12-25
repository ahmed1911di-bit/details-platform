"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { slideTo } from "./folds";
import { Ic } from "./ui";

/** قسم في قائمة لوحة التحكم: ينفتح وينقفل، وقسم الصفحة الحالية مفتوح دايمًا. الرقم يطلع على العنوان وهو مقفل */
export function MenuGroup({
  title,
  on,
  n,
  children,
}: {
  title: string;
  on: boolean;
  n: number;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null),
    first = useRef(on);
  useEffect(() => {
    const d = ref.current;
    if (on && d && !d.open) slideTo(d, true);
  }, [on]);
  return (
    <section>
      <details ref={ref} className="mgr" open={first.current}>
        <summary>
          <span>{title}</span>
          {n > 0 && <em className="badge">{n}</em>}
          <span className="chev">
            <Ic n="chev" />
          </span>
        </summary>
        <div>{children}</div>
      </details>
    </section>
  );
}
