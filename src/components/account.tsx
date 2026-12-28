"use client";
import { useEffect, useState, type ReactNode } from "react";
import { call, Modal, Switch, toast, useAct } from "./client";
import { OtpInput, PassInput } from "./login";
import { passwordRules } from "@/lib/password-rules";
import { lockAll } from "@/lib/offline";
import { Ic } from "./ui";

export function LogoutButton() {
  return (
    <button
      className="btn danger"
      onClick={async () => {
        await call("logout");
        await lockAll().catch(() => {});
        window.location.replace("/");
      }}
    >
      <Ic n="logout" /> تسجيل خروج
    </button>
  );
}
export function AccountForms({
  name,
  major,
  phone,
  email,
  prefs,
  student,
  hasPass,
  children,
}: {
  hasPass: boolean;
  name: string;
  major: string;
  phone: string | null;
  email: string | null;
  prefs: { content: boolean; ann: boolean; expiry: boolean };
  student: boolean;
  children: ReactNode;
}) {
  const [n, setN] = useState(name),
    [m, setM] = useState(major),
    [p, setP] = useState(prefs),
    [link, setLink] = useState<"phone" | "email" | null>(null),
    { busy, run } = useAct();
  const set = (k: keyof typeof p, v: boolean) => {
    const x = { ...p, [k]: v };
    setP(x);
    void run(() => call("prefs", x), "تم حفظ إعدادات الإشعارات").then((r) => r || setP(p));
  };
  return (
    <>
      <div className="card">
        <h2 style={{ fontSize: 18 }}>البيانات الشخصية</h2>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => call("profile", { name: n, major: m }), "تم حفظ التغييرات");
          }}
        >
          <div className="grid g2" style={{ gap: 12 }}>
            <label>
              الاسم
              <input
                value={n}
                onChange={(e) => setN(e.target.value)}
                required
                minLength={2}
                maxLength={80}
                autoComplete="name"
              />
            </label>
            {student && (
              <label>
                التخصص
                <input value={m} onChange={(e) => setM(e.target.value)} maxLength={80} />
              </label>
            )}
          </div>
          <div>
            <button className={`btn pri ${busy ? "busy" : ""}`}>حفظ التغييرات</button>
          </div>
        </form>
        {(
          [
            ["phone", "الجوال", phone],
            ["email", "البريد", email],
          ] as const
        ).map(([k, l, v]) => (
          <div className="uline" key={k}>
            <div style={{ flex: 1 }}>
              <b className="sm">{l}</b>
              <div className="sm mut">{v ? <bdi dir="ltr">{v}</bdi> : "غير مضاف"}</div>
            </div>
            <button className="btn" onClick={() => setLink(k)}>
              {v ? "تغيير" : "إضافة"}
            </button>
          </div>
        ))}
        <PasswordRow has={hasPass} />
      </div>
      {student && (
        <div className="card">
          <h2 style={{ fontSize: 18 }}>إعدادات الإشعارات</h2>
          {(
            [
              ["content", "محتوى جديد", "لما ينزل درس أو لاب في موادك"],
              ["ann", "الإعلانات", "إعلانات المادة وخطط المذاكرة"],
              ["expiry", "تذكير الصلاحية", "قبل انتهاء اشتراكك بأسبوع، داخل الموقع وبالبريد"],
            ] as const
          ).map(([k, l, d]) => (
            <div className="uline" key={k}>
              <div style={{ flex: 1 }}>
                <b className="sm">{l}</b>
                <div className="xs mut">{d}</div>
              </div>
              <Switch on={p[k]} set={(v) => set(k, v)} label={l} />
            </div>
          ))}
          {children}
        </div>
      )}
      {link && <LinkContact via={link} onClose={() => setLink(null)} />}
    </>
  );
}
function PasswordRow({ has }: { has: boolean }) {
  const [open, setOpen] = useState(false),
    [a, setA] = useState(""),
    [b, setB] = useState(""),
    { busy, run } = useAct();
  const close = () => {
    setOpen(false);
    setA("");
    setB("");
  };
  return (
    <div className="uline">
      <div style={{ flex: 1 }}>
        <b className="sm">كلمة المرور</b>
        <div className="sm mut">{has ? "تغييرها يطلّع حسابك من الأجهزة الثانية" : "غير معيّنة"}</div>
      </div>
      <button className="btn" onClick={() => setOpen(true)}>
        {has ? "تغيير" : "تعيين"}
      </button>
      {open && (
        <Modal title="كلمة المرور" onClose={close}>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run(() => call("passwordSave", { current: a, password: b }), "تم حفظ كلمة المرور"))
                close();
            }}
          >
            {has && <PassInput label="كلمة المرور الحالية" value={a} set={setA} />}
            <PassInput label="كلمة المرور الجديدة" value={b} set={setB} fresh />
            <button
              disabled={!passwordRules(b).every((r) => r.ok)}
              className={`btn pri ${busy ? "busy" : ""}`}
            >
              حفظ
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
function LinkContact({ via, onClose }: { via: "phone" | "email"; onClose: () => void }) {
  const [v, setV] = useState(""),
    [sent, setSent] = useState(false),
    [code, setCode] = useState(""),
    { busy, run } = useAct();
  const ok = async (c: string) => {
    if (
      await run(
        () => call("linkContact", { to: { via, value: v }, code: c }),
        via === "phone" ? "تم حفظ الجوال" : "تم حفظ البريد",
      )
    )
      onClose();
    else setCode("");
  };
  return (
    <Modal title={via === "phone" ? "رقم الجوال" : "البريد الإلكتروني"} onClose={onClose}>
      {!sent ? (
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run(() => call("linkSend", { via, value: v }), undefined, false)) setSent(true);
          }}
        >
          <label>
            {via === "phone" ? "الرقم الجديد" : "البريد الجديد"}
            <input
              dir="ltr"
              type={via === "phone" ? "tel" : "email"}
              placeholder={via === "phone" ? "05XXXXXXXX" : "name@example.com"}
              value={v}
              onChange={(e) => setV(e.target.value)}
              required
              autoFocus
            />
          </label>
          <button className={`btn pri ${busy ? "busy" : ""}`}>إرسال رمز التحقق</button>
        </form>
      ) : (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            void ok(code);
          }}
        >
          <p style={{ margin: 0 }}>
            أرسلنا رمزًا إلى <bdi dir="ltr">{v}</bdi>.
          </p>
          <OtpInput value={code} set={setCode} onDone={ok} />
          <button className={`btn pri ${busy ? "busy" : ""}`}>تأكيد</button>
        </form>
      )}
    </Modal>
  );
}
export function DeviceList({ list }: { list: { id: string; name: string; sub: string; cur: boolean }[] }) {
  const { busy, run } = useAct();
  return (
    <>
      {list.map((d) => (
        <div className="uline" key={d.id}>
          <span className="tic t-video">
            <Ic n={/iPhone|Android/.test(d.name) ? "phone" : "media"} />
          </span>
          <div style={{ flex: 1 }}>
            <b className="sm">
              <bdi>{d.name}</bdi>
            </b>
            <div className="xs mut">{d.sub}</div>
          </div>
          {d.cur ? (
            <span className="chip ok">هذا الجهاز</span>
          ) : (
            <button
              className={`btn danger ${busy ? "busy" : ""}`}
              onClick={() => void run(() => call("deviceRemove", { id: d.id }), "تمت إزالة الجهاز")}
            >
              إزالة
            </button>
          )}
        </div>
      ))}
    </>
  );
}
export function DeleteAccount() {
  const [open, setOpen] = useState(false),
    [t, setT] = useState(""),
    { busy, run } = useAct();
  return (
    <div className="card">
      <h2 style={{ fontSize: 18 }}>حذف الحساب</h2>
      <p className="sm mut">
        ينحذف اسمك وجوالك وبريدك وملاحظاتك وتقدّمك نهائيًا، وتنتهي صلاحية موادك بدون استرداد. سجل الفواتير يبقى
        بدون بياناتك.
      </p>
      <button className="btn danger" onClick={() => setOpen(true)}>
        حذف حسابي
      </button>
      {open && (
        <Modal title="حذف الحساب نهائيًا" onClose={() => setOpen(false)}>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run(() => call("deleteAccount", { confirm: t as "حذف" }), "انحذف حسابك", false))
                window.location.replace("/");
            }}
          >
            <p style={{ margin: 0 }}>ما نقدر نرجّع الحساب بعد الحذف. اكتب «حذف» للتأكيد.</p>
            <input value={t} onChange={(e) => setT(e.target.value)} aria-label="اكتب حذف" autoFocus />
            <div className="row">
              <button className={`btn danger ${busy ? "busy" : ""}`} disabled={t.trim() !== "حذف"}>
                احذف حسابي
              </button>
              <button type="button" className="btn" onClick={() => setOpen(false)}>
                إلغاء
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
export function PushToggle({ vapid }: { vapid: string }) {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    if (vapid && "serviceWorker" in navigator && "PushManager" in window)
      navigator.serviceWorker
        .getRegistration()
        .then(async (r) => r && setOn(!!(await r.pushManager.getSubscription())))
        .catch(() => {});
  }, [vapid]);
  if (on === null) return null;
  const set = async (v: boolean) => {
    try {
      const reg = await navigator.serviceWorker.ready,
        old = await reg.pushManager.getSubscription();
      if (!v) {
        if (old) {
          await call("pushOff", { endpoint: old.endpoint });
          await old.unsubscribe();
        }
        setOn(false);
        return toast("أوقفنا إشعارات المتصفح");
      }
      if ((await Notification.requestPermission()) !== "granted")
        return toast("فعّل الإشعارات من إعدادات المتصفح أولًا", true);
      const key = Uint8Array.from(atob(vapid.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
      const s = (
        await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
      ).toJSON();
      await call("pushOn", { endpoint: s.endpoint!, p256dh: s.keys!.p256dh, auth: s.keys!.auth });
      setOn(true);
      toast("تم تفعيل إشعارات المتصفح");
    } catch (e) {
      toast((e as Error).message || "تعذّر تفعيل الإشعارات", true);
    }
  };
  return (
    <div className="uline">
      <div style={{ flex: 1 }}>
        <b className="sm">إشعارات المتصفح</b>
        <div className="xs mut">توصلك على هذا الجهاز حتى والموقع مقفل</div>
      </div>
      <Switch on={on} set={(v) => void set(v)} label="إشعارات المتصفح" />
    </div>
  );
}
