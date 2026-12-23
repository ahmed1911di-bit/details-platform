"use client";
import { useState } from "react";
import { call, Confirm, Modal, Switch, useAct } from "../client";
import { Numbered } from "../code";
import { QTYPE } from "@/lib/labels";
import { Rich } from "../quiz";
import { Empty, Ic } from "../ui";

type Q = { id?: string; type: "mcq" | "output" | "error"; prompt: string; code: string; options: string[]; correctIndex: number; errorLine: number; accepted: string[]; caseSensitive: boolean; explanation: string; lessonItemId: string | null };
const blank = (type: Q["type"]): Q => ({ type, prompt: type === "output" ? "اكتب مخرج الكود:" : type === "error" ? "في أي سطر الخطأ؟ واكتب السطر بعد التصحيح:" : "", code: "", options: ["", ""], correctIndex: 0, errorLine: 0, accepted: [""], caseSensitive: true, explanation: "", lessonItemId: null });

export function QuizBuilder({ itemId, minutes, pass, oneByOne, qs, lessons }: { oneByOne: boolean; itemId: string; minutes: number; pass: number; qs: Q[]; lessons: { id: string; title: string }[] }) {
  const [m, setM] = useState(minutes), [p, setP] = useState(pass), [one, setOne] = useState(oneByOne), [edit, setEdit] = useState<Q | null>(null), [del, setDel] = useState<Q | null>(null), { busy, run } = useAct();
  const move = (k: number, d: number) => { const ids = qs.map((q) => q.id!); [ids[k], ids[k + d]] = [ids[k + d], ids[k]]; void run(() => call("questionOrder", { itemId, ids }), "تم ترتيب الأسئلة"); };
  return (
    <><form className="card form" onSubmit={(e) => { e.preventDefault(); void run(() => call("quizSettings", { itemId, minutes: m, passPercent: p, oneByOne: one }), "تم حفظ الإعدادات"); }}><div className="grid g3" style={{ gap: 12, alignItems: "end" }}><label>المدة بالدقائق<input type="number" min={1} max={240} value={m} onChange={(e) => setM(+e.target.value)} required /></label><label>نسبة النجاح %<input type="number" min={1} max={100} value={p} onChange={(e) => setP(+e.target.value)} required /></label><label>طريقة عرض الأسئلة<select value={one ? "1" : ""} onChange={(e) => setOne(!!e.target.value)}><option value="">كل الأسئلة تحت بعض</option><option value="1">سؤال سؤال</option></select></label><button className={`btn pri ${busy ? "busy" : ""}`}>حفظ الإعدادات</button></div></form>
      <div className="row"><b>إضافة سؤال:</b>{(Object.keys(QTYPE) as Q["type"][]).map((t) => <button key={t} className="btn" onClick={() => setEdit(blank(t))}><Ic n="plus" /> {QTYPE[t]}</button>)}</div>
      {qs.map((q, k) => <div className="card" key={q.id}><div className="row" style={{ marginBottom: 6 }}><b>{k + 1}</b><span className="chip">{QTYPE[q.type]}</span><span className="sp" /><button className="btn icon" disabled={!k} onClick={() => move(k, -1)} aria-label="أعلى"><Ic n="up" /></button><button className="btn icon" disabled={k === qs.length - 1} onClick={() => move(k, 1)} aria-label="أسفل"><Ic n="down" /></button><button className="btn" onClick={() => setEdit(q)}><Ic n="edit" /> تعديل</button><button className="btn icon danger" onClick={() => setDel(q)} aria-label="حذف السؤال"><Ic n="trash" /></button></div>
        <div style={{ whiteSpace: "pre-wrap" }}><Rich>{q.prompt}</Rich></div>{q.code && <Numbered code={q.code} />}{q.type === "mcq" ? <ol>{q.options.map((o, i) => <li key={i} style={i === q.correctIndex ? { color: "var(--ok)", fontWeight: 700 } : undefined}><Rich>{o}</Rich>{i === q.correctIndex && " (الصحيحة)"}</li>)}</ol> : <div className="row sm"><span>المقبول{q.type === "error" && ` (السطر ${q.errorLine})`}:</span>{q.accepted.map((a) => <code className="acc" dir="ltr" key={a} style={{ whiteSpace: "pre-wrap" }}>{a}</code>)}</div>}</div>)}
      {!qs.length && <Empty>أضف أول سؤال من فوق. الاختبار ما ينتشر بدون أسئلة.</Empty>}
      {edit && <Editor q={edit} itemId={itemId} lessons={lessons} onClose={() => setEdit(null)} />}
      {del && <Confirm title="حذف السؤال" text="ينحذف من الاختبار للمحاولات الجاية. المحاولات السابقة ودرجاتها تبقى." yes="احذف السؤال" busy={busy} onClose={() => setDel(null)} onYes={async () => { await run(() => call("questionDelete", { id: del.id! }), "انحذف السؤال"); setDel(null); }} />}</>
  );
}
function Editor({ q, itemId, lessons, onClose }: { q: Q; itemId: string; lessons: { id: string; title: string }[]; onClose: () => void }) {
  const [v, setV] = useState(q), { busy, run } = useAct(), set = (x: Partial<Q>) => setV((o) => ({ ...o, ...x }));
  const put = (l: string[], i: number, x: string) => l.map((y, k) => (k === i ? x : y));
  return (
    <Modal wide title={`${q.id ? "تعديل" : "إضافة"} سؤال: ${QTYPE[v.type]}`} onClose={onClose}><form className="form" onSubmit={async (e) => { e.preventDefault(); if (await run(() => call("questionSave", { ...v, itemId }), "تم حفظ السؤال")) onClose(); }}>
      <label>نص السؤال<textarea value={v.prompt} onChange={(e) => set({ prompt: e.target.value })} rows={2} required dir="auto" /><span className="xs mut">اكتب الكود داخل النص بين علامتي ` مثل `extends`.</span></label>
      <label>الكود{v.type === "mcq" && " (اختياري)"}<textarea className="mono" dir="ltr" spellCheck={false} value={v.code} onChange={(e) => set({ code: e.target.value })} rows={7} required={v.type !== "mcq"} style={{ whiteSpace: "pre", overflowX: "auto" }} /></label>
      {v.type !== "mcq" && v.code && <Numbered code={v.code} />}
      {v.type === "mcq" ? <fieldset className="svq"><legend>الخيارات (حدد الصحيح)</legend>{v.options.map((o, i) => <div className="row" key={i} style={{ flexWrap: "nowrap", marginBottom: 8 }}><input type="radio" name="right" checked={v.correctIndex === i} onChange={() => set({ correctIndex: i })} aria-label={`الخيار ${i + 1} هو الصحيح`} style={{ width: 22, height: 22, minHeight: 0, flex: "none" }} /><input value={o} onChange={(e) => set({ options: put(v.options, i, e.target.value) })} required dir="auto" aria-label={`الخيار ${i + 1}`} />{v.options.length > 2 && <button type="button" className="btn icon" onClick={() => set({ options: v.options.filter((_, k) => k !== i), correctIndex: v.correctIndex > i ? v.correctIndex - 1 : v.correctIndex === i ? 0 : v.correctIndex })} aria-label="إزالة الخيار"><Ic n="x" /></button>}</div>)}{v.options.length < 8 && <button type="button" className="btn" onClick={() => set({ options: [...v.options, ""] })}><Ic n="plus" /> خيار</button>}</fieldset>
        : <>{v.type === "error" && <label>رقم سطر الخطأ<input type="number" min={1} value={v.errorLine || ""} onChange={(e) => set({ errorLine: +e.target.value })} required style={{ width: 120 }} /></label>}
          <fieldset className="svq"><legend>الإجابات المقبولة</legend>{v.accepted.map((a, i) => <div className="row" key={i} style={{ flexWrap: "nowrap", marginBottom: 8, alignItems: "flex-start" }}><textarea className="mono" dir="ltr" spellCheck={false} rows={v.type === "output" ? 3 : 1} style={{ minHeight: 48 }} value={a} onChange={(e) => set({ accepted: put(v.accepted, i, e.target.value) })} required={!i} aria-label={`إجابة مقبولة ${i + 1}`} />{v.accepted.length > 1 && <button type="button" className="btn icon" onClick={() => set({ accepted: v.accepted.filter((_, k) => k !== i) })} aria-label="إزالة"><Ic n="x" /></button>}</div>)}<button type="button" className="btn" onClick={() => set({ accepted: [...v.accepted, ""] })}><Ic n="plus" /> إجابة مقبولة ثانية</button><p className="xs mut" style={{ margin: "8px 0 0" }}>الفروقات في المسافات والفاصلة المنقوطة الأخيرة ما تحتاج إجابة مستقلة.</p></fieldset>
          <div className="row"><Switch on={v.caseSensitive} set={(x) => set({ caseSensitive: x })} label="حساسية الأحرف" /> الأحرف الكبيرة والصغيرة تفرق</div></>}
      <label>شرح الحل<textarea value={v.explanation} onChange={(e) => set({ explanation: e.target.value })} rows={3} dir="auto" /></label>
      <label>الدرس اللي يشرح الفكرة (يظهر في أخطائي)<select value={v.lessonItemId ?? ""} onChange={(e) => set({ lessonItemId: e.target.value || null })}><option value="">بدون</option>{lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</select></label>
      <div className="row"><button className={`btn pri ${busy ? "busy" : ""}`}>حفظ السؤال</button><button type="button" className="btn" onClick={onClose}>إلغاء</button></div></form></Modal>
  );
}
