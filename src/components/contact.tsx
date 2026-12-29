"use client";
import { useState } from "react";
import { sendContact } from "@/integrations/contact";
import type { Outcome } from "@/integrations/types";
import { Ic } from "./ui";
import { OutcomeNote } from "./waitlist";

const TOPICS = ["الاشتراك والدفع", "الدخول والحساب", "مشكلة في درس أو ملف", "استرجاع مبلغ", "شيء ثاني"];
/** رسالة للمدرّس: تنحفظ في لوحة التحكم. وإذا فيه واتساب في الإعدادات يقدر يرسلها منه بدل النموذج */
export function ContactForm({
  whatsapp,
  name: n0,
  contact,
}: {
  whatsapp: string;
  name: string;
  contact: string;
}) {
  const [topic, setTopic] = useState(TOPICS[0]),
    [name, setName] = useState(n0),
    [reply, setReply] = useState(contact),
    [text, setText] = useState(""),
    [bad, setBad] = useState(""),
    [busy, setBusy] = useState(false),
    [r, setR] = useState<Outcome | null>(null);
  const body = [`الموضوع: ${topic}`, ...(name.trim() ? [`الاسم: ${name.trim()}`] : []), "", text.trim()].join(
    "\n",
  );
  const ok = () => {
    if (text.trim().length >= 10) return true;
    setBad("اكتب رسالتك بتفصيل أكثر شوي");
    return false;
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ok()) return;
    if (!/^(\+?966|0)?5\d{8}$/.test(reply.replace(/[\s-]/g, "")) && !/^\S+@\S+\.\S+$/.test(reply.trim()))
      return setBad("اكتب جوالك أو بريدك عشان نرد عليك");
    setBusy(true);
    setR(null);
    setR(await sendContact({ topic, name: name.trim(), reply: reply.trim(), message: text.trim() }));
    setBusy(false);
  };
  if (r?.state === "done")
    return (
      <div className="card okbox">
        <span className="tic">
          <Ic n="check" />
        </span>
        <h2>وصلت رسالتك</h2>
        <p className="mut">
          نرد عليك على <bdi dir="ltr">{reply}</bdi>.
        </p>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setR(null);
            setText("");
          }}
        >
          أرسل رسالة ثانية
        </button>
      </div>
    );
  return (
    <form
      className="card form"
      noValidate
      onSubmit={(e) => void send(e)}
      onInput={() => {
        setBad("");
        setR(null);
      }}
    >
      <h2 style={{ fontSize: 20, margin: 0 }}>أرسل رسالة</h2>
      <fieldset className="topics">
        <legend>عن وش رسالتك؟</legend>
        {TOPICS.map((t) => (
          <label key={t} className={topic === t ? "on" : ""}>
            <input type="radio" name="topic" checked={topic === t} onChange={() => setTopic(t)} />
            {t}
          </label>
        ))}
      </fieldset>
      <div className="grid g2" style={{ gap: 12 }}>
        <label>
          الاسم
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} />
        </label>
        <label>
          جوالك أو بريدك
          <input
            dir="ltr"
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder="05XXXXXXXX"
            maxLength={200}
          />
        </label>
      </div>
      <label>
        الرسالة
        <textarea
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={2000}
          placeholder={
            topic === "الاشتراك والدفع" || topic === "استرجاع مبلغ"
              ? "اكتب المشكلة، ورقم الفاتورة إذا عندك."
              : "اكتب المشكلة، ووين طلعت لك."
          }
        />
      </label>
      {bad && (
        <div className="alert bad sm" role="alert">
          {bad}
        </div>
      )}
      <OutcomeNote r={r} />
      <button className={`btn pri big ${busy ? "busy" : ""}`}>إرسال</button>
      {whatsapp && (
        <button
          type="button"
          className="btn"
          onClick={() =>
            ok() &&
            window.open(`https://wa.me/${whatsapp}?text=${encodeURIComponent(body)}`, "_blank", "noopener")
          }
        >
          <Ic n="wa" /> أرسلها بالواتساب بدالها
        </button>
      )}
    </form>
  );
}
