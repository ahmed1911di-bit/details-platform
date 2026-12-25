"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { sar } from "@/lib/fmt";
import { call, Confirm, useAct } from "../client";
import { Ic } from "../ui";
import { useClose } from "./forms";
import { MediaPicker, type AssetLite } from "./upload";

export type CourseLite = {
  id: string;
  name: string;
  nameAr: string;
  code: string;
  description: string;
  price: number;
  groupUrl: string;
  alertsUrl: string;
  introMediaId: string | null;
  groupPrice: number | null;
  groupMin: number;
  salePrice: number | null;
  saleUntil: string | null;
};
const G = ({ t, children }: { t: string; children: React.ReactNode }) => (
  <fieldset className="svq">
    <legend>{t}</legend>
    <div className="form">{children}</div>
  </fieldset>
);
/** تفاصيل المادة: الاسم والوصف، ثم الأسعار، ثم المقطع والقروبات */
export function CourseForm({ c, assets }: { c: CourseLite; assets: AssetLite[] }) {
  const n = (x: number | null) => (x ? String(x / 100) : ""),
    [v, setV] = useState({
      ...c,
      p: String(c.price / 100),
      gp: n(c.groupPrice),
      gm: String(c.groupMin),
      sp: n(c.salePrice),
      su: c.saleUntil ?? "",
    }),
    { busy, run } = useAct(),
    close = useClose(),
    [ask, setAsk] = useState(false);
  const now = Number(v.sp) || Number(v.p),
    high = !!v.gp && Number(v.gp) >= now,
    wrong = !!v.sp && Number(v.sp) >= Number(v.p);
  const save = async () => {
    if (
      await run(
        () =>
          call("courseSave", {
            id: c.id,
            name: v.name,
            nameAr: v.nameAr,
            code: v.code,
            description: v.description,
            price: Number(v.p),
            groupUrl: v.groupUrl,
            alertsUrl: v.alertsUrl,
            introMediaId: v.introMediaId,
            groupPrice: v.gp ? Number(v.gp) : null,
            groupMin: Number(v.gm) || 5,
            salePrice: v.sp ? Number(v.sp) : null,
            saleUntil: v.sp && v.su ? v.su : null,
          }),
        "تم حفظ المادة",
      )
    )
      close?.();
  };
  const f = (
    k:
      "name" | "nameAr" | "code" | "description" | "p" | "gp" | "gm" | "sp" | "su" | "groupUrl" | "alertsUrl",
  ) => ({ value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }) });
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (Number(v.p) === 0 && c.price > 0) setAsk(true);
        else void save();
      }}
    >
      <G t="المادة">
        <div className="grid g3" style={{ gap: 12 }}>
          <label>
            الاسم
            <input {...f("name")} required maxLength={80} dir="auto" />
          </label>
          <label>
            الاسم بالعربي
            <input {...f("nameAr")} maxLength={120} />
          </label>
          <label>
            الرمز
            <input {...f("code")} dir="ltr" maxLength={20} />
          </label>
        </div>
        <label>
          الوصف
          <textarea {...f("description")} rows={2} maxLength={600} dir="auto" />
        </label>
      </G>
      <G t="السعر">
        <div className="grid g2" style={{ gap: 12 }}>
          <label>
            سعر الفرد
            <input type="number" min={0} step="0.01" {...f("p")} required />
          </label>
          <label>
            سعر مخفض (فاضي = بدون)
            <input type="number" min={1} step="0.01" {...f("sp")} />
          </label>
          {v.sp && (
            <label>
              آخر يوم للتخفيض (اختياري)
              <input type="date" {...f("su")} />
            </label>
          )}
        </div>
        {v.sp && (
          <p className="xs mut" style={{ margin: 0 }}>
            السعر الأساسي ينشطب والمخفض يطلع جنبه.{" "}
            {v.su ? "بعد هذا اليوم يرجع السعر لحاله." : "يبقى لين تمسحه وتحفظ."}
          </p>
        )}
        {wrong && (
          <div className="alert bad sm" role="alert">
            السعر المخفض لازم يكون أقل من سعر الفرد.
          </div>
        )}
        {v.p !== "" && Number(v.p) === 0 && (
          <div className="alert warn sm" role="status">
            <Ic n="note" />
            <span style={{ flex: 1 }}>السعر صفر: أي طالب يفتح المادة كاملة مجانًا.</span>
          </div>
        )}
      </G>
      <G t="سعر المجموعة">
        <div className="grid g2" style={{ gap: 12 }}>
          <label>
            سعر الشخص (فاضي = بدون مجموعات)
            <input type="number" min={1} step="0.01" {...f("gp")} />
          </label>
          <label>
            كم شخص تكتمل فيه المجموعة؟
            <input type="number" min={2} max={50} {...f("gm")} />
          </label>
        </div>
        <p className="xs mut" style={{ margin: 0 }}>
          تنفتح المادة أول ما يكتمل العدد، واللي يجي بعدهم ينضم بنفس السعر.
        </p>
        {high && (
          <div className="alert warn sm" role="status">
            <Ic n="note" />
            <span style={{ flex: 1 }}>
              سعر المجموعة مو أقل من سعر الفرد ({sar(now * 100)})، فما راح يظهر للطلاب.
            </span>
          </div>
        )}
      </G>
      <G t="المقطع التعريفي">
        <MediaPicker
          kind="video"
          label="المقطع التعريفي (يطلع أول صفحة المادة)"
          value={v.introMediaId}
          onChange={(introMediaId) => setV({ ...v, introMediaId })}
          assets={assets}
        />
      </G>
      <G t="قروبات المادة">
        <label>
          رابط قروب المناقشة
          <input type="url" {...f("groupUrl")} dir="ltr" placeholder="https://t.me/" />
        </label>
        <label>
          رابط قروب التنبيهات
          <input type="url" {...f("alertsUrl")} dir="ltr" placeholder="https://t.me/" />
        </label>
        <p className="xs mut" style={{ margin: 0 }}>
          تطلع للمشتركين في المادة بس. اللي تتركه فاضي ما يظهر.
        </p>
      </G>
      <div>
        <button className={`btn pri ${busy ? "busy" : ""}`} disabled={wrong}>
          حفظ المادة
        </button>
      </div>
      {ask && (
        <Confirm
          title="المادة بتصير مجانية"
          text="السعر صفر، يعني أي طالب مسجّل يفتحها كاملة بدون دفع. متأكد؟"
          yes="احفظها مجانية"
          busy={busy}
          onClose={() => setAsk(false)}
          onYes={() => {
            setAsk(false);
            void save();
          }}
        />
      )}
    </form>
  );
}
export function CourseNew() {
  const [v, setV] = useState({ name: "", nameAr: "", code: "", price: "199", ch: "" }),
    { busy, run } = useAct(),
    r = useRouter(),
    close = useClose(),
    f = (k: keyof typeof v) => ({
      value: v[k],
      onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }),
    });
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        const x = await run(
          () =>
            call("courseAdd", {
              name: v.name,
              nameAr: v.nameAr,
              code: v.code,
              price: Number(v.price),
              chapters: v.ch
                .split("\n")
                .map((t) => t.trim())
                .filter(Boolean),
            }),
          "انضافت المادة، وهي مخفية لين تظهرها",
        );
        if (x) {
          close?.();
          r.push(`/admin/content?course=${x.slug}`);
        }
      }}
    >
      <div className="grid g2" style={{ gap: 12 }}>
        <label>
          اسم المادة
          <input {...f("name")} required maxLength={80} dir="auto" placeholder="Java 4" />
        </label>
        <label>
          الاسم بالعربي
          <input {...f("nameAr")} maxLength={120} />
        </label>
        <label>
          الرمز
          <input {...f("code")} dir="ltr" maxLength={20} placeholder="CS1140" />
        </label>
        <label>
          السعر
          <input type="number" min={0} step="0.01" {...f("price")} required />
        </label>
      </div>
      <label>
        أسماء التشابترز، كل واحد في سطر (اختياري)
        <textarea {...f("ch")} rows={6} dir="auto" placeholder={"Introduction\nVariables\nLoops"} />
      </label>
      <p className="sm mut" style={{ margin: 0 }}>
        نجهز لك أقسامها، وتبقى مخفية عن الطلاب لين تضغط «إظهار».
      </p>
      <div>
        <button className={`btn pri ${busy ? "busy" : ""}`}>إضافة المادة</button>
      </div>
    </form>
  );
}
