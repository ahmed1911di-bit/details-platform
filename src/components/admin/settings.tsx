"use client";
import { useState } from "react";
import type { Faq, Legal, Site } from "@/lib/settings";
import { call, Switch, useAct } from "../client";
import { HERO } from "@/lib/labels";
import { Ic } from "../ui";
import { MediaPicker, type AssetLite } from "./upload";

/** نفس البيانات في تبويبين: بياناتك والتواصل، والصفحة الرئيسية */
export function SiteForm({ site, assets, part }: { site: Site; assets: AssetLite[]; part: "me" | "home" }) {
  const [v, setV] = useState({
      ...site,
      whatsapp: site.whatsapp ? "0" + site.whatsapp.slice(3) : "",
      askWhatsapp: site.askWhatsapp ? "0" + site.askWhatsapp.slice(3) : "",
    }),
    { busy, run } = useAct(),
    f = (k: keyof Site) => ({
      value: (v[k] as string) ?? "",
      onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }),
    });
  const box = (t: string, sub: string, x: React.ReactNode) => (
    <div className="card form">
      <div>
        <h2 style={{ fontSize: 18, margin: 0 }}>{t}</h2>
        {sub && (
          <p className="mut sm" style={{ margin: "2px 0 0" }}>
            {sub}
          </p>
        )}
      </div>
      {x}
    </div>
  );
  return (
    <form
      className="stackg"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => call("siteSave", v), "تم الحفظ");
      }}
    >
      {part === "me" ? (
        <>
          {box(
            "من أنا",
            "",
            <>
              <label>
                الاسم كما يظهر للطلاب
                <input {...f("teacher")} maxLength={80} />
              </label>
              <label>
                نص صفحة «من أنا»
                <textarea {...f("bio")} rows={7} maxLength={5000} />
              </label>
            </>,
          )}
          {box(
            "واتساب أسئلة الدروس",
            "يوصل للطلاب اللي الدرس مفتوح لهم فقط.",
            <label>
              الرقم
              <input {...f("askWhatsapp")} dir="ltr" type="tel" placeholder="05XXXXXXXX" />
            </label>,
          )}
          {box(
            "تواصل لكل الزوار",
            "تطلع في صفحة «تواصل». أي حقل فاضي ما يظهر.",
            <div className="grid g2" style={{ gap: 12 }}>
              <label>
                واتساب عام
                <input {...f("whatsapp")} dir="ltr" type="tel" placeholder="05XXXXXXXX" />
              </label>
              <label>
                البريد
                <input {...f("email")} dir="ltr" type="email" />
              </label>
              <label>
                رابط تيليجرام
                <input {...f("telegram")} dir="ltr" type="url" placeholder="https://t.me/" />
              </label>
              <label>
                رابط حساب إكس
                <input {...f("x")} dir="ltr" type="url" placeholder="https://x.com/" />
              </label>
            </div>,
          )}
        </>
      ) : (
        <>
          {box(
            "أول الصفحة",
            "اتركها فاضية ويبقى الكلام الأساسي.",
            <>
              <label>
                العنوان الكبير (السطر الثاني يطلع ملوّن)
                <textarea
                  {...f("heroTitle")}
                  rows={2}
                  style={{ minHeight: 0 }}
                  maxLength={80}
                  placeholder={HERO.title}
                />
              </label>
              <label>
                الكلام اللي تحته
                <textarea {...f("heroText")} rows={2} maxLength={300} placeholder={HERO.text} />
              </label>
              <MediaPicker
                kind="video"
                label="المقطع التعريفي"
                value={v.introMediaId}
                onChange={(introMediaId) => setV({ ...v, introMediaId })}
                assets={assets}
              />
              {v.introMediaId && (
                <div>
                  <b style={{ display: "block", marginBottom: 8 }}>وين يطلع؟</b>
                  <div className="opts2" role="radiogroup" aria-label="مكان المقطع">
                    {(
                      [
                        ["top", "مكان الصورة", "أول الصفحة بدل الصورة الزرقا"],
                        ["own", "قسم لحاله", "تبقى الصورة، والمقطع تحتها قبل المواد"],
                      ] as const
                    ).map(([k, t, d]) => (
                      <button
                        type="button"
                        role="radio"
                        data-dirty="1"
                        key={k}
                        aria-checked={v.introAt === k}
                        onClick={() => setV({ ...v, introAt: k })}
                      >
                        <b>{t}</b>
                        <small>{d}</small>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>,
          )}
          {box(
            "أقسام الصفحة",
            "",
            <>
              <div className="row">
                <Switch
                  on={v.showPath}
                  set={(showPath) => setV({ ...v, showPath })}
                  label="إظهار قسم وش تلقى في المواد"
                />{" "}
                إظهار قسم «وش تلقى في المواد»
              </div>
              <label>
                نبذة قصيرة عنك
                <textarea {...f("aboutShort")} rows={2} maxLength={500} />
              </label>
            </>,
          )}
        </>
      )}
      <div>
        <button className={`btn pri ${busy ? "busy" : ""}`}>حفظ</button>
      </div>
    </form>
  );
}
export function FaqForm({ faq }: { faq: Faq }) {
  const [l, setL] = useState(faq),
    { busy, run } = useAct(),
    put = (i: number, x: Partial<Faq[0]>) => setL(l.map((y, k) => (k === i ? { ...y, ...x } : y)));
  return (
    <form
      className="card form"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => call("faqSave", { faq: l }), "تم حفظ الأسئلة الشائعة");
      }}
    >
      <h2 style={{ fontSize: 18, margin: 0 }}>الأسئلة الشائعة</h2>
      {l.map((x, i) => (
        <fieldset className="svq" key={i}>
          <legend>سؤال {i + 1}</legend>
          <div className="form">
            <input value={x.q} onChange={(e) => put(i, { q: e.target.value })} required aria-label="السؤال" />
            <textarea
              value={x.a}
              onChange={(e) => put(i, { a: e.target.value })}
              required
              rows={2}
              aria-label="الجواب"
            />
            <div>
              <button
                type="button"
                className="btn danger"
                data-dirty="1"
                onClick={() => setL(l.filter((_, k) => k !== i))}
              >
                <Ic n="trash" /> إزالة
              </button>
            </div>
          </div>
        </fieldset>
      ))}
      <div className="row">
        <button type="button" className="btn" data-dirty="1" onClick={() => setL([...l, { q: "", a: "" }])}>
          <Ic n="plus" /> سؤال
        </button>
        <button className={`btn pri ${busy ? "busy" : ""}`}>حفظ الأسئلة</button>
      </div>
    </form>
  );
}
export function LegalForm({ legal }: { legal: Legal }) {
  const [v, setV] = useState(legal),
    { busy, run } = useAct();
  return (
    <form
      id="legal"
      className="card form"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => call("legalSave", v), v.approved ? "انحفظت النصوص وظهرت للزوار" : "انحفظت المسودة");
      }}
    >
      <h2 style={{ fontSize: 18, margin: 0 }}>النصوص القانونية</h2>
      <div className="alert warn sm">
        السطر اللي يبدأ بـ ## يطلع عنوان. النصوص مسودة مبنية على قواعد المنصة. راجعها مع مختص قبل ما تعتمدها،
        خصوصًا الاسترجاع والخصوصية.
      </div>
      {(
        [
          ["terms", "الشروط والأحكام"],
          ["privacy", "سياسة الخصوصية"],
          ["refund", "سياسة الاسترجاع"],
        ] as const
      ).map(([k, l]) => (
        <label key={k}>
          {l}
          <textarea value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} rows={8} />
        </label>
      ))}
      <div className="row">
        <Switch on={v.approved} set={(approved) => setV({ ...v, approved })} label="اعتماد النصوص" /> راجعت
        النصوص وأعتمد ظهورها للزوار
      </div>
      <div>
        <button className={`btn pri ${busy ? "busy" : ""}`}>حفظ النصوص</button>
      </div>
    </form>
  );
}

/** تشغيل وإيقاف تحميل المقاطع للطلاب */
export function OfflineSwitch({ on }: { on: boolean }) {
  const { run } = useAct();
  return (
    <div className="card row">
      <div style={{ flex: "1 1 240px" }}>
        <b>تحميل المقاطع ومشاهدتها بدون نت</b>
        <p className="sm mut" style={{ margin: 0 }}>
          المقاطع تنحفظ داخل الموقع في جهاز الطالب، وما تطلع كملفات. لو وقّفته تنحذف من أجهزتهم أول ما يفتحون
          الموقع بنت.
        </p>
      </div>
      <Switch
        on={on}
        set={(x) => void run(() => call("offlineSet", { on: x }), x ? "اشتغل التحميل للطلاب" : "وقف التحميل")}
        label="تحميل المقاطع"
      />
    </div>
  );
}
