"use client";
import { useEffect, useState } from "react";
import { examLeft } from "@/lib/fmt";
/** الباقي على الاختبار: أيام، وبعدين ساعات. يتحدّث بهدوء وبدون عدّاد ثواني */
export function Left({ day, time }: { day: string; time: string | null }) {
  const [t, set] = useState(() => examLeft(day, time));
  useEffect(() => {
    const f = () => set(examLeft(day, time));
    f();
    const k = setInterval(f, 60_000);
    return () => clearInterval(k);
  }, [day, time]);
  return <span suppressHydrationWarning>{t}</span>;
}
