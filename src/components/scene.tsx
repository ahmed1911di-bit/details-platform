import type { ReactNode } from "react";
import { Ic } from "./ui";

/** شكل الدرس من داخل المنصة. play: زر تشغيل حقيقي يفتح درسًا مجانيًا. بدونه ما نرسم زرًا */
export const Scene = ({ play }: { play?: ReactNode }) => (
  <div className="scene">
    <div className="sc-m">
      <div className="sc-v">
        <span className="sc-t" dir="ltr" aria-hidden="true">
          Overriding Methods
        </span>
        {play}
        <span className="sc-b" aria-hidden="true">
          <b />
        </span>
      </div>
      <div className="sc-l" aria-hidden="true">
        <p className="sc-h" dir="ltr">
          Java 2 | Chapter 3
        </p>
        {[
          ["1- Superclass and Subclass", "done"],
          ["2- The super Keyword", "done"],
          ["3- Overriding Methods", "now"],
          ["4- Method Overloading", ""],
        ].map(([t, s]) => (
          <div key={t} className={`sc-r ${s}`}>
            <Ic n={s === "done" ? "check" : "video"} />
            <span dir="ltr">{t}</span>
            {s === "now" && <em>أنت هنا</em>}
          </div>
        ))}
      </div>
    </div>
    <div className="sc-f sc-q" aria-hidden="true">
      <b dir="ltr">9/10</b>
      <span>درجتك في اختبار التشابتر</span>
    </div>
    <div className="sc-f sc-e" aria-hidden="true">
      <Ic n="timer" />
      <span>
        الميد بعد 3 أيام<small>خطة المذاكرة جاهزة</small>
      </span>
    </div>
  </div>
);
