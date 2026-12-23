"use client";
import { useState } from "react";
import { call, Confirm, useAct } from "../client";
import { Ic } from "../ui";

type S = "new" | "published" | "archived";
const OK: Record<S, string> = { new: "تم الحفظ", published: "انتشر السؤال تحت الدرس", archived: "انتقل للأرشيف" };
export function AskEdit({ q }: { q: { id: string; body: string; answer: string; status: S } }) {
  const [b, setB] = useState(q.body), [a, setA] = useState(q.answer), [del, setDel] = useState(false), { busy, run } = useAct();
  const save = (status: S) => run(() => call("askSave", { id: q.id, body: b, answer: a, status }), OK[status]);
  return (
    <form className="form" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); void save("published"); }}>
      <label>السؤال كما يظهر للطلاب<textarea value={b} onChange={(e) => setB(e.target.value)} rows={2} required maxLength={1500} dir="auto" /></label>
      <label>الجواب<textarea value={a} onChange={(e) => setA(e.target.value)} rows={3} maxLength={5000} dir="auto" placeholder="اكتبه إذا تبي تنشر السؤال تحت الدرس" /></label>
      <div className="row"><button className={`btn pri ${busy ? "busy" : ""}`} disabled={!a.trim() || !b.trim()}>{q.status === "published" ? "حفظ التعديل" : "انشره تحت الدرس"}</button>
        {q.status === "published" && <button type="button" className="btn" onClick={() => void save("archived")}>إلغاء النشر</button>}
        {q.status === "new" && <button type="button" className="btn" onClick={() => void save("archived")}>جاوبته، حوّله للأرشيف</button>}
        {q.status === "archived" && <button type="button" className="btn" onClick={() => void save("new")}>رجّعه للجديدة</button>}
        <span className="sp" /><button type="button" className="btn icon danger" onClick={() => setDel(true)} aria-label="حذف السؤال"><Ic n="trash" /></button></div>
      {del && <Confirm title="حذف السؤال" text="ينحذف نهائيًا، وينشال من تحت الدرس إذا كان منشور." yes="احذف السؤال" busy={busy} onClose={() => setDel(false)} onYes={() => void run(() => call("askDelete", { id: q.id }), "انحذف السؤال")} />}</form>
  );
}
