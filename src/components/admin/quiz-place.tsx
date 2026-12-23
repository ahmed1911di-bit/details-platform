"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call, Switch, useAct } from "../client";

export type Places = { course: string; sections: { id: string; title: string; folders: { id: string; name: string }[] }[] }[];
/** مكان الاختبار: التشابتر، ثم المجلد إذا كان فيه مجلدات */
function Where({ places, value, onChange }: { places: Places; value: string; onChange: (v: string) => void }) {
  const [sec, fold] = value.split(":"), many = places.length > 1, fs = places.flatMap((c) => c.sections).find((s) => s.id === sec)?.folders ?? [];
  return <><label>وين يطلع للطلاب؟<select value={sec} onChange={(e) => onChange(`${e.target.value}:`)} required><option value="" disabled>اختر التشابتر أو القسم</option>{places.flatMap((c) => c.sections.map((s) => <option key={s.id} value={s.id}>{many ? `${c.course}، ${s.title}` : s.title}</option>))}</select></label>
    {fs.length > 0 && <label>المجلد<select value={fold ?? ""} onChange={(e) => onChange(`${sec}:${e.target.value}`)}><option value="">بدون مجلد</option>{fs.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}</>;
}
const cut = (v: string) => { const [sectionId, f] = v.split(":"); return { sectionId, folderId: f || null }; };

export function QuizNew({ places }: { places: Places }) {
  const [t, setT] = useState(""), [w, setW] = useState(""), [live, setLive] = useState(""), { busy, run } = useAct(), r = useRouter();
  return <form className="form" data-new="1" onSubmit={async (e) => { e.preventDefault(); const x = await run(() => call("quizAdd", { ...cut(w), title: t, interactive: !!live }), "انضاف الاختبار كمسودة. أضف أسئلته", false); if (x) r.push(`/admin/quizzes/${x.id}`); }}>
    <div className="grid g2" style={{ gap: 12 }}><label>عنوان الاختبار<input value={t} onChange={(e) => setT(e.target.value)} required maxLength={200} dir="auto" placeholder="كويز Inheritance" /></label><label>نوعه<select value={live} onChange={(e) => setLive(e.target.value)}><option value="">اختبار بوقت ودرجة</option><option value="1">تدريب تفاعلي بدون وقت</option></select></label><Where places={places} value={w} onChange={setW} /></div>
    <div><button className={`btn pri ${busy ? "busy" : ""}`}>إضافة وكتابة الأسئلة</button></div></form>;
}
type St = "draft" | "published" | "soon" | "scheduled";
export function QuizWhere({ itemId, title, status, at, places, isFree }: { isFree: boolean; itemId: string; title: string; status: St; at: string; places: Places }) {
  const [t, setT] = useState(title), [w, setW] = useState(at), [s, setS] = useState<St>(status), [fr, setFr] = useState(isFree), { busy, run } = useAct();
  return <form className="card form" onSubmit={(e) => { e.preventDefault(); void run(() => call("quizPlace", { itemId, ...cut(w), title: t, isFree: fr, status: s === "scheduled" ? "draft" : s }), "تم الحفظ"); }}>
    <div className="grid g2" style={{ gap: 12 }}><label>عنوان الاختبار<input value={t} onChange={(e) => setT(e.target.value)} required maxLength={200} dir="auto" /></label><Where places={places} value={w} onChange={setW} /><label>حالته<select value={s} onChange={(e) => setS(e.target.value as St)}><option value="draft">مسودة، ما يشوفها الطلاب</option><option value="published">منشور</option><option value="soon">قريبًا</option>{status === "scheduled" && <option value="scheduled">مجدول</option>}</select></label></div>
    <div className="row"><Switch on={fr} set={setFr} label="مفتوح لغير المشتركين" /> مفتوح لغير المشتركين</div>
    <div><button className={`btn pri ${busy ? "busy" : ""}`}>حفظ</button></div></form>;
}
