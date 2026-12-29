"use client";
import Link from "next/link";
import { useState } from "react";
import { CourseIcon } from "./cover";
import { Sheet } from "./sheet";
import { Bd, Ic } from "./ui";

export type FreeCourse = {
  slug: string;
  position: number;
  name: string;
  nameAr: string;
  note: string;
  has: boolean;
};

/** «جرّب درس مجاني»: يختار مادته أول، وبعدها يدخل على دروسها المجانية */
export function FreePick({
  list,
  play,
}: {
  list: FreeCourse[];
  /** زر التشغيل على رسمة الصفحة */ play?: boolean;
}) {
  const [on, setOn] = useState(false);
  return (
    <>
      {play ? (
        <button
          type="button"
          className="sc-p"
          aria-haspopup="dialog"
          aria-label="شغّل درسًا مجانيًا"
          onClick={() => setOn(true)}
        >
          <Ic n="play" />
        </button>
      ) : (
        <button type="button" className="btn big" aria-haspopup="dialog" onClick={() => setOn(true)}>
          جرّب درس مجاني
        </button>
      )}
      {on && (
        <Sheet label="اختر مادتك" tone="fit" onClose={() => setOn(false)}>
          <div className="fpick">
            {list.map((c) => (
              <Link key={c.slug} href={`/courses/${c.slug}?free=1#free`}>
                <CourseIcon c={c} />
                <span>
                  <b>
                    <Bd>{c.name}</Bd>
                  </b>
                  <span className="sm mut">
                    <Bd>{c.nameAr}</Bd>
                  </span>
                  <span className={`xs fp-n ${c.has ? "ok" : ""}`}>{c.note}</span>
                </span>
                <Ic n="next" />
              </Link>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
