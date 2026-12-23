"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { call, CallError, toast } from "./client";
import { Ic } from "./ui";

export function OtpInput({ value, set, onDone }: { value: string; set: (v: string) => void; onDone?: (v: string) => void }) {
  return <input className="mono" dir="ltr" inputMode="numeric" autoComplete="one-time-code" pattern="\d{4}" maxLength={4} value={value} autoFocus required aria-label="رمز التحقق من 4 أرقام"
    style={{ fontSize: 30, letterSpacing: "0.6em", textAlign: "center", height: 64, paddingInlineStart: "0.9em" }}
    onChange={(e) => { const v = e.target.value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, "").slice(0, 4); set(v); if (v.length === 4) onDone?.(v); }} />;
}
type Res = { ok?: boolean; role?: string; needsName?: boolean; confirm?: { device: string; ticket: string } };

export function LoginForm({ next }: { next: string }) {
  const [via, setVia] = useState<"phone" | "email">("phone"), [value, setValue] = useState(""), [step, setStep] = useState<"id" | "code" | "device" | "name" | "locked">("id");
  const [code, setCode] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [wait, setWait] = useState(0), [dev, setDev] = useState<{ device: string; ticket: string } | null>(null), [name, setName] = useState("");
  const role = useRef("student");
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);
  // تحميل كامل: يمسح أي تحويل مخزّن من قبل الدخول، وإلا يدور المتصفح بين الدخول والشراء
  const leave = () => window.location.replace(next || (role.current === "student" ? "/my" : "/admin"));
  const go = async (fn: () => Promise<void>) => {
    setBusy(true); setErr("");
    try { await fn(); } catch (e) { const x = e as CallError; setErr(x.message); setCode(""); if (x.data?.locked) setStep("locked"); if (x.data?.expired) setStep("id"); } finally { setBusy(false); }
  };
  const send = () => go(async () => { await call("otpSend", { via, value }); setStep("code"); setCode(""); setWait(45); });
  const after = (x: Res) => {
    if (x.confirm) { setDev(x.confirm); return setStep("device"); }
    role.current = x.role ?? "student";
    if (x.needsName) return setStep("name");
    toast("أهلًا بك"); leave();
  };
  const verify = (c = code) => go(async () => after(await call("otpVerify", { to: { via, value }, code: c }) as Res));
  return (
    <div className="card" style={{ padding: 26 }}>
      {next.startsWith("/checkout") && step !== "name" && <div className="alert info sm" style={{ marginBottom: 14 }}>سجّل دخولك وبترجع لخطوة الدفع تلقائيًا.</div>}
      {step === "id" && <><h1 style={{ fontSize: 28 }}>تسجيل / دخول</h1><p className="mut">ما تحتاج كلمة مرور. نرسل لك رمز تحقق.</p>
        <div className="tabs" style={{ marginBottom: 14 }}>{(["phone", "email"] as const).map((k) => <button key={k} className={via === k ? "on" : ""} aria-pressed={via === k} onClick={() => { setVia(k); setValue(""); setErr(""); }}><Ic n={k === "phone" ? "phone" : "mail"} />&nbsp;{k === "phone" ? "الجوال" : "البريد"}</button>)}</div>
        <form className="form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <label>{via === "phone" ? "رقم الجوال" : "البريد الإلكتروني"}<input key={via} dir="ltr" type={via === "phone" ? "tel" : "email"} inputMode={via === "phone" ? "tel" : "email"} autoComplete={via === "phone" ? "tel" : "email"} placeholder={via === "phone" ? "05XXXXXXXX" : "name@example.com"} value={value} onChange={(e) => setValue(e.target.value)} required autoFocus /></label>
          {err && <div className="alert bad sm" role="alert">{err}</div>}<button className={`btn pri big ${busy ? "busy" : ""}`}>إرسال رمز التحقق</button></form>
        <p className="sm mut" style={{ margin: "14px 0 0" }}>بالمتابعة توافق على <Link href="/legal/terms">الشروط والأحكام</Link> و<Link href="/legal/privacy">سياسة الخصوصية</Link>. مسموح بجهازين كحد أقصى لكل حساب.</p></>}
      {step === "code" && <><h1 style={{ fontSize: 28 }}>أدخل رمز التحقق</h1><p className="mut">أرسلنا رمزًا من 4 أرقام إلى <bdi dir="ltr">{value}</bdi>. صالح 5 دقائق.</p>
        <form className="form" onSubmit={(e) => { e.preventDefault(); void verify(); }}><OtpInput value={code} set={setCode} onDone={verify} />{err && <div className="alert bad sm" role="alert">{err}</div>}<button className={`btn pri big ${busy ? "busy" : ""}`}>تأكيد</button></form>
        <div className="row" style={{ marginTop: 12 }}><button className="btn" disabled={wait > 0 || busy} onClick={() => void send()}>{wait > 0 ? `إعادة الإرسال بعد ${wait} ث` : "إعادة إرسال الرمز"}</button><button className="btn" onClick={() => { setStep("id"); setErr(""); }}>تغيير {via === "phone" ? "الرقم" : "البريد"}</button></div></>}
      {step === "locked" && <><h1 style={{ fontSize: 28 }}>تجاوزت عدد المحاولات</h1><div className="alert bad" role="alert"><Ic n="lock" /> {err}</div><button className="btn" style={{ marginTop: 14 }} onClick={() => { setStep("id"); setErr(""); }}>رجوع</button></>}
      {step === "device" && dev && <><h1 style={{ fontSize: 26 }}>عندك جهازان مسجلان</h1><div className="alert warn" style={{ display: "block" }}>الحد الأقصى جهازان. إذا كملت، بيطلع حسابك من أقدم جهاز: <b><bdi>{dev.device}</bdi></b>.</div>{err && <div className="alert bad sm" role="alert" style={{ marginTop: 10 }}>{err}</div>}
        <div className="row" style={{ marginTop: 14 }}><button className={`btn pri ${busy ? "busy" : ""}`} onClick={() => go(async () => after(await call("confirmDevice", { ticket: dev.ticket }) as Res))}>كمّل وادخل من هذا الجهاز</button><button className="btn" onClick={() => { setDev(null); setStep("id"); }}>إلغاء</button></div></>}
      {step === "name" && <><h1 style={{ fontSize: 28 }}>وش اسمك؟</h1><p className="mut">يظهر في لوحتك وفواتيرك.</p><form className="form" onSubmit={(e) => { e.preventDefault(); void go(async () => { await call("profile", { name, major: "" }); toast("أهلًا بك"); leave(); }); }}><label>الاسم<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required minLength={2} maxLength={80} autoFocus /></label>{err && <div className="alert bad sm" role="alert">{err}</div>}<button className={`btn pri big ${busy ? "busy" : ""}`}>متابعة</button></form></>}
    </div>
  );
}
