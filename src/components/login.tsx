"use client";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { call, CallError, toast } from "./client";
import { clock } from "@/lib/fmt";
import { passwordRules } from "@/lib/password-rules";
import { cascade } from "./grow";
import { Ic } from "./ui";

const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
export function OtpInput({
  value,
  set,
  onDone,
}: {
  value: string;
  set: (v: string) => void;
  onDone?: (v: string) => void;
}) {
  return (
    <input
      className="mono"
      dir="ltr"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="\d{4}"
      maxLength={4}
      value={value}
      autoFocus
      required
      aria-label="رمز التحقق من 4 أرقام"
      style={{
        fontSize: 30,
        letterSpacing: "0.6em",
        textAlign: "center",
        height: 64,
        paddingInlineStart: "0.9em",
      }}
      onChange={(e) => {
        const v = digits(e.target.value).replace(/\D/g, "").slice(0, 4);
        set(v);
        if (v.length === 4) onDone?.(v);
      }}
    />
  );
}
export function PassInput({
  label,
  value,
  set,
  fresh,
  bad,
}: {
  label: string;
  value: string;
  set: (v: string) => void;
  fresh?: boolean;
  bad?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw">
      <label>
        {label}
        <input
          dir="ltr"
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => set(e.target.value)}
          autoComplete={fresh ? "new-password" : "current-password"}
          name={fresh ? "new-password" : "password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          minLength={fresh ? 8 : 1}
          maxLength={200}
          aria-invalid={bad ? true : undefined}
        />
      </label>
      <button
        type="button"
        aria-pressed={show}
        aria-label={show ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
        onClick={() => setShow(!show)}
      >
        {show ? "إخفاء" : "إظهار"}
      </button>
      {bad && (
        <span className="ferr" role="alert">
          {bad}
        </span>
      )}
      {fresh && (
        <ul className="rules" aria-label="شروط كلمة المرور">
          {passwordRules(value).map((r) => (
            <li key={r.label} className={r.ok ? "ok" : ""}>
              <i aria-hidden>{r.ok ? "✓" : ""}</i>
              {r.label}
              <span className="sr">{r.ok ? "، تحقق" : "، ناقص"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
type Field = "name" | "phone" | "email" | "pass";
const MOBILE = /^(\+?966|00966|0)?5\d{8}$/;
type Via = "phone" | "email";
type CodeStep = { via: Via; to: string; other: Via | null; ticket: string };
type Res = {
  demo?: string;
  ok?: boolean;
  role?: string;
  needsName?: boolean;
  confirm?: { device: string; ticket: string };
  code?: CodeStep;
};
type Step =
  "in" | "up" | "upCode" | "newDevice" | "forgot" | "forgotCode" | "reset" | "device" | "name" | "locked";

/** مدة صلاحية الرمز بالثواني، نفسها في الخادم */
const LIFE = 300;
export type LoginSample = { step: Step; err?: string; life?: number };
export function LoginForm({
  next,
  start,
  trial,
  sample,
}: {
  /** لمعرض الحالات فقط: يبدأ من خطوة معيّنة */ sample?: LoginSample;
  next: string;
  start: "in" | "up";
  /** الرسائل ما ارتبطت: الرمز ما يوصل للأرقام الحقيقية */ trial?: boolean;
}) {
  const [step, setStep] = useState<Step>(sample?.step ?? start),
    [id, setId] = useState(""),
    [pass, setPass] = useState(""),
    [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [phone, setPhone] = useState(sample ? "0500000222" : "");
  const [code, setCode] = useState(""),
    [err, setErr] = useState(sample?.err ?? ""),
    [busy, setBusy] = useState(false),
    [wait, setWait] = useState(0),
    [life, setLife] = useState(sample?.life ?? 0),
    [dev, setDev] = useState<{ device: string; ticket: string } | null>(
      sample ? { device: "iPhone — Safari", ticket: "" } : null,
    ),
    [two, setTwo] = useState<CodeStep | null>(
      sample ? { via: "phone", to: "05••••••22", other: "email", ticket: "" } : null,
    ),
    [ticket, setTicket] = useState("");
  const role = useRef("student"),
    [demo, setDemo] = useState<string | undefined>();
  // نحسب من الساعة مو بالعد: الطالب يطلع لتطبيق الرسائل والمتصفح يوقف العد
  const sentAt = useRef(0);
  const coded = step === "upCode" || step === "newDevice" || step === "forgotCode";
  useEffect(() => {
    if (!coded || !sentAt.current) return;
    const f = () => {
        const s = Math.floor((Date.now() - sentAt.current) / 1000);
        setWait(Math.max(0, 45 - s));
        setLife(Math.max(0, LIFE - s));
      },
      t = setInterval(f, 1000);
    document.addEventListener("visibilitychange", f);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", f);
    };
  }, [coded]);
  // تحميل كامل: يمسح أي تحويل مخزّن من قبل الدخول، وإلا يدور المتصفح بين الدخول والشراء
  const leave = () => window.location.replace(next || (role.current === "student" ? "/my" : "/admin"));
  const card = useRef<HTMLDivElement>(null),
    seen = useRef(step);
  useLayoutEffect(() => {
    if (seen.current === step) return;
    seen.current = step;
    // خطوة جديدة = شاشة جديدة: من أولها. وإلا يبقى عند مكان الزر اللي ضغطه، والعنوان فوق مخفي
    if (card.current!.getBoundingClientRect().top < 76) scrollTo({ top: 0, behavior: "instant" });
    cascade(
      [...card.current!.children].filter((e) => !e.matches(".tabs")),
      { inside: true, gap: 55, y: 12 },
    );
  }, [step]);
  const to = (s: Step) => {
    setStep(s);
    setErr("");
    setCode("");
  };
  const sent = () => {
    sentAt.current = Date.now();
    setWait(45);
    setLife(LIFE);
  };
  const go = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr("");
    try {
      await fn();
    } catch (e) {
      const x = e as CallError;
      setCode("");
      if (x.data?.locked) setStep("locked");
      if (x.data?.restart) {
        setDev(null);
        setTwo(null);
        setStep("in");
      }
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };
  const after = (x: Res) => {
    if (x.code) {
      setDemo(x.demo);
      setTwo(x.code);
      sent();
      return to("newDevice");
    }
    if (x.confirm) {
      setDev(x.confirm);
      return to("device");
    }
    role.current = x.role ?? "student";
    if (x.needsName) {
      setName("");
      return to("name");
    }
    toast("أهلًا بك");
    leave();
  };
  const signIn = () =>
    go(async () => after((await call("login", { id: digits(id), password: pass })) as Res));
  const acct = { name, email, phone, password: pass };
  const upSend = () =>
    go(async () => {
      setDemo(((await call("registerSend", acct)) as Res).demo);
      to("upCode");
      sent();
    });
  const upDone = (c = code) => go(async () => after((await call("register", { ...acct, code: c })) as Res));
  const newDone = (c = code) =>
    two &&
    go(async () => after((await call("loginCode", { ticket: two.ticket, via: two.via, code: c })) as Res));
  const newSend = (via: Via) =>
    two &&
    go(async () => {
      const r = (await call("loginSend", { ticket: two.ticket, via })) as { to: string; demo?: string };
      setDemo(r.demo);
      setTwo({ ...two, via, to: r.to, other: via === two.via ? two.other : two.via });
      setCode("");
      sent();
    });
  const forgot = () =>
    go(async () => {
      setDemo(((await call("forgotSend", { id: digits(id) })) as Res).demo);
      to("forgotCode");
      sent();
    });
  const check = (c = code) =>
    go(async () => {
      const r = (await call("forgotCheck", { id: digits(id), code: c })) as { ticket: string };
      setTicket(r.ticket);
      setPass("");
      to("reset");
    });
  const reset = () => go(async () => after((await call("forgotSave", { ticket, password: pass })) as Res));
  const good = passwordRules(pass).every((r) => r.ok);
  /** حساب جديد: كل خانة ناقصة نقولها تحتها، والزر دائمًا ينضغط */
  const [tried, setTried] = useState<Partial<Record<Field, true>>>({});
  const wrong: Record<Field, string> = {
    name: name.trim().length < 2 ? "اكتب اسمك" : "",
    phone: !phone.trim()
      ? "اكتب رقم جوالك"
      : MOBILE.test(digits(phone).replace(/[\s-]/g, ""))
        ? ""
        : "الرقم ناقص أو غلط. لازم يبدأ بـ 05 وبعده 8 أرقام",
    email: !email.trim()
      ? "اكتب بريدك"
      : /^\S+@\S+\.\S{2,}$/.test(email.trim())
        ? ""
        : "البريد ناقص. مثال: name@example.com",
    pass: good ? "" : "كلمة المرور ناقصها شرط من الشروط تحت",
  };
  const told = (k: Field) => (tried[k] && wrong[k]) || "";
  const mark = (k: Field) => ({
    "aria-invalid": told(k) ? true : undefined,
    "aria-describedby": told(k) ? `up-${k}` : undefined,
    // طلع من الخانة وهي مكتوبة غلط: ننبهه، بعد لحظة عشان الزر ما يتحرك تحت إصبعه. والفاضية ننتظر لين يضغط الزر
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
      if (e.target.value.trim()) setTimeout(() => setTried((x) => ({ ...x, [k]: true })), 300);
    },
  });
  const Bad = (k: Field) =>
    told(k) && (
      <span className="ferr" id={`up-${k}`} role="alert">
        {told(k)}
      </span>
    );
  const tryUp = (form: HTMLFormElement) => {
    const first = (["name", "phone", "email", "pass"] as const).find((k) => wrong[k]);
    if (!first) return void upSend();
    setTried({ name: true, phone: true, email: true, pass: true });
    requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
  };

  const Err = err ? (
    <div className="alert bad sm" role="alert">
      {err}
    </div>
  ) : null;
  const Demo = demo ? (
    <div className="alert info sm">
      رقم تجريبي، رمزك:{" "}
      <b className="mono" dir="ltr" style={{ fontSize: 18 }}>
        {demo}
      </b>
    </div>
  ) : trial ? (
    <div className="alert warn sm">
      <Ic n="note" />
      <span style={{ flex: 1 }}>
        <b>نسخة تجربة:</b> رسائل الجوال ما ارتبطت للحين، والرمز ما يوصل. جرّب برقم يبدأ بـ{" "}
        <bdi className="mono" dir="ltr">
          0500000
        </bdi>{" "}
        وبعده 3 أرقام من اختيارك، ويطلع لك الرمز هنا.
      </span>
    </div>
  ) : null;
  /** كم باقي على الرمز، وإذا انتهى نقولها قبل ما يكتبه */
  const Life =
    life > 0 ? (
      <p className="sm mut" style={{ margin: 0, textAlign: "center" }}>
        الرمز صالح{" "}
        <bdi className="mono" dir="ltr">
          {clock(life)}
        </bdi>
      </p>
    ) : (
      <div className="alert warn sm" role="status">
        <Ic n="clock" /> انتهت صلاحية الرمز. اطلب رمزًا جديدًا.
      </div>
    );
  const Btn = (t: string, ok = true) => (
    <button disabled={!ok} className={`btn pri big ${busy ? "busy" : ""}`}>
      {t}
    </button>
  );
  const Again = (fn: () => void) => (
    <button type="button" className="btn" disabled={wait > 0 || busy} onClick={fn}>
      {wait > 0 ? `إعادة الإرسال بعد ${wait} ث` : "إعادة إرسال الرمز"}
    </button>
  );
  const Id = (
    <label>
      رقم الجوال أو البريد
      <input
        dir="ltr"
        type="text"
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder="05XXXXXXXX"
        value={id}
        onChange={(e) => setId(e.target.value)}
        required
        maxLength={200}
      />
    </label>
  );
  return (
    <div
      className="card"
      ref={card}
      style={{ padding: 26 }}
      onInput={() => {
        if (err) setErr("");
      }}
    >
      {next.startsWith("/checkout") && (step === "in" || step === "up") && (
        <div className="alert info sm" style={{ marginBottom: 14 }}>
          {step === "up" ? "أنشئ حسابك، وبعدها تكمل الدفع على طول." : "ادخل حسابك وترجع للدفع على طول."}
        </div>
      )}
      {(step === "in" || step === "up") && (
        <div className="tabs" style={{ marginBottom: 16 }}>
          {(
            [
              ["in", "دخول"],
              ["up", "حساب جديد"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              className={step === k ? "on" : ""}
              aria-pressed={step === k}
              onClick={() => to(k)}
            >
              {l}
            </button>
          ))}
        </div>
      )}

      {step === "in" && (
        <>
          <h1 style={{ fontSize: 28 }}>تسجيل الدخول</h1>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void signIn();
            }}
          >
            {Id}
            <PassInput label="كلمة المرور" value={pass} set={setPass} />
            {Err}
            {Btn("دخول")}
          </form>
          <div className="row" style={{ marginTop: 12 }}>
            <button type="button" className="btn" onClick={() => to("forgot")}>
              نسيت كلمة المرور
            </button>
          </div>
          <p className="sm mut" style={{ margin: "14px 0 0" }}>
            تبقى مسجلًا على هذا الجهاز لين تسجل خروج. مسموح بجهازين كحد أقصى لكل حساب.
          </p>
        </>
      )}

      {step === "up" && (
        <>
          <h1 style={{ fontSize: 28 }}>إنشاء حساب</h1>
          <form
            className="form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              tryUp(e.currentTarget);
            }}
          >
            <label>
              الاسم
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                required
                minLength={2}
                maxLength={80}
                {...mark("name")}
              />
              {Bad("name")}
            </label>
            <label>
              رقم الجوال
              <input
                dir="ltr"
                type="tel"
                autoComplete="tel"
                placeholder="05XXXXXXXX"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                {...mark("phone")}
              />
              {Bad("phone")}
            </label>
            <label>
              البريد الإلكتروني
              <input
                dir="ltr"
                type="email"
                autoComplete="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                maxLength={200}
                {...mark("email")}
              />
              {Bad("email")}
            </label>
            <PassInput label="كلمة المرور" value={pass} set={setPass} fresh bad={told("pass")} />
            {Err}
            {Btn("إنشاء الحساب")}
          </form>
          <p className="sm mut" style={{ margin: "14px 0 0" }}>
            نرسل رمزًا واحدًا لتأكيد جوالك. بالمتابعة توافق على <Link href="/legal/terms">الشروط والأحكام</Link>{" "}
            و<Link href="/legal/privacy">سياسة الخصوصية</Link>.
          </p>
        </>
      )}

      {step === "upCode" && (
        <>
          <h1 style={{ fontSize: 28 }}>أكّد رقم جوالك</h1>
          <p className="mut">
            أرسلنا رمزًا من 4 أرقام إلى <bdi dir="ltr">{digits(phone)}</bdi>.
          </p>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void upDone();
            }}
          >
            {Demo}
            <OtpInput value={code} set={setCode} onDone={upDone} />
            {Err}
            {Life}
            {Btn("تأكيد", life > 0)}
          </form>
          <div className="row" style={{ marginTop: 12 }}>
            {Again(() => void upSend())}
            <button type="button" className="btn" onClick={() => to("up")}>
              تعديل البيانات
            </button>
          </div>
        </>
      )}

      {step === "newDevice" && two && (
        <>
          <h1 style={{ fontSize: 28 }}>جهاز جديد</h1>
          <p className="mut">
            أول مرة تدخل من هذا الجهاز. أرسلنا رمزًا إلى <bdi dir="ltr">{two.to}</bdi>، والمرات الجاية تكفي
            كلمة المرور.
          </p>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void newDone();
            }}
          >
            {Demo}
            <OtpInput value={code} set={setCode} onDone={(c) => void newDone(c)} />
            {Err}
            {Life}
            {Btn("تأكيد", life > 0)}
          </form>
          <div className="row" style={{ marginTop: 12 }}>
            {Again(() => void newSend(two.via))}
            {two.other && (
              <button type="button" className="btn" disabled={busy} onClick={() => void newSend(two.other!)}>
                {two.other === "email" ? "أرسله على البريد" : "أرسله على الجوال"}
              </button>
            )}
            <button
              type="button"
              className="btn"
              onClick={() => {
                setTwo(null);
                to("in");
              }}
            >
              رجوع
            </button>
          </div>
        </>
      )}

      {step === "forgot" && (
        <>
          <h1 style={{ fontSize: 28 }}>نسيت كلمة المرور</h1>
          <p className="mut">اكتب بريدك أو جوالك ونرسل لك رمزًا.</p>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void forgot();
            }}
          >
            {Id}
            {Err}
            {Btn("إرسال الرمز")}
          </form>
          <div className="row" style={{ marginTop: 12 }}>
            <button type="button" className="btn" onClick={() => to("in")}>
              رجوع
            </button>
          </div>
        </>
      )}

      {step === "forgotCode" && (
        <>
          <h1 style={{ fontSize: 28 }}>أدخل الرمز</h1>
          <p className="mut">
            إذا كان <bdi dir="ltr">{digits(id)}</bdi> مسجلًا عندنا، بيوصله رمز من 4 أرقام.
          </p>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void check();
            }}
          >
            {Demo}
            <OtpInput value={code} set={setCode} onDone={(c) => void check(c)} />
            {Err}
            {Life}
            {Btn("تأكيد الرمز", life > 0)}
          </form>
          <div className="row" style={{ marginTop: 12 }}>
            {Again(() => void forgot())}
            <button type="button" className="btn" onClick={() => to("forgot")}>
              رجوع
            </button>
          </div>
        </>
      )}

      {step === "reset" && (
        <>
          <h1 style={{ fontSize: 28 }}>كلمة مرور جديدة</h1>
          <p className="mut">
            <b style={{ color: "var(--prit)" }}>✓</b> تأكدنا من الرمز. اختر كلمة مرور جديدة.
          </p>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void reset();
            }}
          >
            <input type="hidden" autoComplete="username" value={id} readOnly />
            <PassInput label="كلمة المرور الجديدة" value={pass} set={setPass} fresh />
            {Err}
            {Btn("حفظ ودخول", good)}
          </form>
          <p className="sm mut" style={{ margin: "12px 0 0" }}>
            حفظها يطلّع حسابك من الأجهزة الثانية.
          </p>
        </>
      )}

      {step === "locked" && (
        <>
          <h1 style={{ fontSize: 28 }}>تجاوزت عدد المحاولات</h1>
          <div className="alert bad" role="alert">
            <Ic n="lock" /> {err}
          </div>
          <div className="row" style={{ marginTop: 14 }}>
            <button type="button" className="btn" onClick={() => to("in")}>
              رجوع
            </button>
          </div>
        </>
      )}
      {step === "device" && dev && (
        <>
          <h1 style={{ fontSize: 26 }}>عندك جهازان مسجلان</h1>
          <div className="alert warn" style={{ display: "block" }}>
            الحد الأقصى جهازان. إذا كملت، بيطلع حسابك من أقدم جهاز:{" "}
            <b>
              <bdi>{dev.device}</bdi>
            </b>
            .
          </div>
          {err && <div style={{ marginTop: 10 }}>{Err}</div>}
          <div className="row" style={{ marginTop: 14 }}>
            <button
              type="button"
              className={`btn pri ${busy ? "busy" : ""}`}
              onClick={() =>
                go(async () => after((await call("confirmDevice", { ticket: dev.ticket })) as Res))
              }
            >
              كمّل وادخل من هذا الجهاز
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setDev(null);
                to("in");
              }}
            >
              إلغاء
            </button>
          </div>
        </>
      )}
      {step === "name" && (
        <>
          <h1 style={{ fontSize: 28 }}>وش اسمك؟</h1>
          <p className="mut">يظهر في لوحتك وفواتيرك.</p>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void go(async () => {
                await call("profile", { name });
                toast("أهلًا بك");
                leave();
              });
            }}
          >
            <label>
              الاسم
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                required
                minLength={2}
                maxLength={80}
                autoFocus
              />
            </label>
            {Err}
            {Btn("متابعة")}
          </form>
        </>
      )}
    </div>
  );
}
