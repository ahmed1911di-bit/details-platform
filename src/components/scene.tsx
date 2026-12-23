import { Ic } from "./ui";

/** رسمة أول الصفحة: شكل الدرس من داخل المنصة */
export const Scene = () => (
  <div className="scene" aria-hidden="true">
    <div className="sc-m"><div className="sc-v"><span className="sc-t" dir="ltr">Overriding Methods</span><i className="sc-p"><Ic n="play" /></i><span className="sc-b"><b /></span></div>
      <div className="sc-l"><p className="sc-h" dir="ltr">Chapter 3 | Inheritance</p>
        {[["1- Superclass and Subclass", "done"], ["2- The super Keyword", "done"], ["3- Overriding Methods", "now"], ["4- Method Overloading", ""]].map(([t, s]) => <div key={t} className={`sc-r ${s}`}><Ic n={s === "done" ? "check" : "video"} /><span dir="ltr">{t}</span>{s === "now" && <em>أنت هنا</em>}</div>)}</div></div>
    <div className="sc-f sc-q"><b dir="ltr">9/10</b><span>درجتك في اختبار التشابتر</span></div>
    <div className="sc-f sc-e"><Ic n="timer" /><span>الميدترم بعد 3 أيام<small>خطة المذاكرة جاهزة</small></span></div>
  </div>
);
