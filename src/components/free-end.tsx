"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { sar } from "@/lib/fmt";
import { Bd, Ic } from "./ui";

/** تحت الدرس المجاني لغير المشترك: وش الخطوة الجاية. إذا خلص الفيديو نطلعها قدامه */
export function FreeEnd({
  itemId,
  course,
  slug,
  price,
  next,
  guest,
}: {
  itemId: string;
  course: string;
  slug: string;
  /** null = المادة ما تنباع الحين */ price: number | null;
  next?: { href: string; title: string };
  guest: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null),
    [end, setEnd] = useState(false);
  useEffect(() => {
    const f = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== itemId) return;
      setEnd(true);
      if (!document.fullscreenElement)
        ref.current?.scrollIntoView({
          block: "center",
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        });
    };
    window.addEventListener("player-done", f);
    return () => window.removeEventListener("player-done", f);
  }, [itemId]);
  return (
    <div className={`card fend ${end ? "on" : ""}`} ref={ref}>
      <div>
        <h2 className="h3">
          {end ? (
            "خلصت الدرس. وش بعده؟"
          ) : (
            <>
              هذا درس مجاني من <Bd>{course}</Bd>
            </>
          )}
        </h2>
        <p className="mut">
          الاشتراك يفتح لك باقي دروس المادة لين نهاية الفصل، وتقدر تسأل المدرّس على كل درس.
        </p>
      </div>
      <div className="row">
        {price !== null && (
          <Link className="btn pri" href={`/checkout/${slug}`}>
            اشترك بـ {sar(price)}
          </Link>
        )}
        {next && (
          <Link className={`btn ${price === null ? "pri" : ""}`} href={next.href}>
            <Ic n="play" /> الدرس المجاني التالي
          </Link>
        )}
        {guest && (
          <Link className="btn" href={`/login?new=1&next=/lesson/${itemId}`}>
            سجّل واحفظ تقدّمك
          </Link>
        )}
      </div>
    </div>
  );
}
