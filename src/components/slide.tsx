"use client";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { cascade } from "./grow";

/**
 * ينقل بين الأسئلة بدون أي حركة في المكان: السؤال الجديد ينرسم على طول في مكانه النهائي، ونصه يبين بهدوء.
 * ما نحرك الارتفاع ولا نزلّق، لأن الطالب يختبر، وأي تحريك للصفحة تحت عينه يحسه اهتزاز.
 * home: الصفحة كلها سؤال واحد، فنرجع لأولها. وإلا نرفع أول السؤال لو كان مخفي فوق
 */
export function Slide({ k, home, children }: { k: number; home?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null),
    was = useRef(k);
  useLayoutEffect(() => {
    if (was.current === k) return;
    was.current = k;
    const e = ref.current!,
      y = e.getBoundingClientRect().top;
    // قبل ما ترسم الشاشة، فما يشوف نزول ولا طلوع
    if (home) scrollTo({ top: 0, behavior: "instant" });
    else if (y < 150) scrollBy({ top: y - 170, behavior: "instant" });
    cascade([e.firstElementChild!], { inside: true, gap: 30, ms: 240, y: 0 });
  }, [k, home]);
  return (
    <div ref={ref} className="slide">
      <div key={k}>{children}</div>
    </div>
  );
}
