"use client";
import { addDays, today } from "@/lib/fmt";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Registry } from "@/actions";
import { call, Confirm, Modal, Switch, useAct } from "../client";
import type { IconName } from "../icons";
import { navStart } from "../nav";
import { Bd, Ic } from "../ui";

type Name = keyof Registry;
const Close = createContext<(() => void) | null>(null);
/** زر يفتح نموذج في نافذة، وتنقفل لحالها بعد الحفظ. كذا الصفحة تبدأ بالقائمة مو بالنموذج */
export function Pop({
  label,
  title,
  icon = "plus",
  cls = "btn pri",
  wide = true,
  children,
}: {
  label: ReactNode;
  title: ReactNode;
  icon?: IconName | null;
  cls?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const [o, setO] = useState(false);
  return (
    <>
      <button type="button" className={cls} onClick={() => setO(true)}>
        {icon && <Ic n={icon} />} {label}
      </button>
      {o && (
        <Modal wide={wide} title={title} onClose={() => setO(false)}>
          <Close value={() => setO(false)}>{children}</Close>
        </Modal>
      )}
    </>
  );
}
export const useClose = () => useContext(Close);
/** زر ينفذ عملية، مع تأكيد اختياري */
export function Do({
  name,
  input,
  ok,
  children,
  cls = "btn",
  confirm,
  disabled,
  label,
}: {
  name: Name;
  input: unknown;
  ok: string;
  children: ReactNode;
  cls?: string;
  confirm?: { t: string; m: string };
  disabled?: boolean;
  label?: string;
}) {
  const { busy, run } = useAct(),
    [ask, setAsk] = useState(false);
  const go = async () => {
    await run(() => call(name, input), ok);
    setAsk(false);
  };
  return (
    <>
      <button
        type="button"
        className={`${cls} ${busy ? "busy" : ""}`}
        disabled={disabled}
        aria-label={label}
        onClick={() => (confirm ? setAsk(true) : void go())}
      >
        {children}
      </button>
      {ask && confirm && (
        <Confirm
          title={confirm.t}
          text={confirm.m}
          yes={confirm.t}
          busy={busy}
          onClose={() => setAsk(false)}
          onYes={() => void go()}
        />
      )}
    </>
  );
}
export function Search({ placeholder }: { placeholder: string }) {
  const sp = useSearchParams(),
    p = usePathname(),
    r = useRouter(),
    [v, setV] = useState(sp.get("q") ?? ""),
    first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => {
      const s = new URLSearchParams(sp);
      if (v.trim()) s.set("q", v.trim());
      else s.delete("q");
      s.delete("page");
      navStart();
      r.replace(`${p}?${s}`, { scroll: false });
    }, 300);
    return () => clearTimeout(t); /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [v]);
  return (
    <div className="search">
      <Ic n="search" />
      <input
        type="search"
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        dir={v ? "auto" : undefined}
      />
    </div>
  );
}
type C = { id: string; name: string };
const S = ({ list, name = "courseId", all }: { list: C[]; name?: string; all?: string }) => (
  <select name={name} aria-label="المادة">
    {all && <option value="">{all}</option>}
    {list.map((c) => (
      <option key={c.id} value={c.id}>
        {c.name}
      </option>
    ))}
  </select>
);
/** نموذج عام: يجمع الحقول ويرسلها */
export function F({
  name,
  map,
  ok,
  children,
  submit,
  onDone,
  cls = "card form",
}: {
  name: Name;
  map: (f: Record<string, string>, d: FormData) => unknown;
  ok: string | ((r: never) => string);
  children: ReactNode;
  submit: string;
  onDone?: () => void;
  cls?: string;
}) {
  const { busy, run } = useAct(),
    ref = useRef<HTMLFormElement>(null),
    close = useContext(Close);
  return (
    <form
      ref={ref}
      data-new="1"
      className={cls}
      onSubmit={async (e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        if (
          await run(() => call(name, map(Object.fromEntries(d) as Record<string, string>, d)), ok as string)
        ) {
          ref.current?.reset();
          onDone?.();
          close?.();
        }
      }}
    >
      {children}
      <div>
        <button className={`btn pri ${busy ? "busy" : ""}`}>{submit}</button>
      </div>
    </form>
  );
}
const Tick = ({ name, l, on }: { name: string; l: string; on?: boolean }) => (
  <label className="chkrow">
    <input type="checkbox" name={name} defaultChecked={on} /> {l}
  </label>
);

export const AnnForm = ({ courses }: { courses: C[] }) => (
  <F
    cls="form"
    name="annAdd"
    submit="نشر الإعلان"
    ok={
      ((r: { sent: number }) =>
        r.sent ? `انتشر الإعلان ووصل الإشعار إلى ${r.sent}` : "انتشر الإعلان") as never
    }
    map={(f) => ({
      courseId: f.courseId || null,
      title: f.title,
      body: f.body,
      pinned: !!f.pinned,
      membersOnly: !!f.members,
      notify: !!f.notify,
    })}
  >
    <label>
      المادة
      <S list={courses} all="عام لكل الطلاب" />
    </label>
    <label>
      العنوان
      <input name="title" required maxLength={200} dir="auto" />
    </label>
    <label>
      النص
      <textarea name="body" required maxLength={5000} dir="auto" />
    </label>
    <div className="row">
      <Tick name="notify" l="أرسل إشعارًا للطلاب" on />
      <Tick name="pinned" l="تثبيت" />
      <Tick name="members" l="التفاصيل للمشتركين فقط" />
    </div>
  </F>
);

export const AnnEdit = ({ a }: { a: { id: string; title: string; body: string } }) => (
  <F
    cls="form"
    name="annSave"
    submit="حفظ"
    ok="تم حفظ الإعلان"
    map={(f) => ({ id: a.id, title: f.title, body: f.body })}
  >
    <label>
      العنوان
      <input name="title" defaultValue={a.title} required maxLength={200} dir="auto" />
    </label>
    <label>
      النص
      <textarea name="body" defaultValue={a.body} required maxLength={5000} rows={7} dir="auto" />
    </label>
  </F>
);

/** موعد اختبار بيومه ووقته */
export function ExamDateForm({
  courseId,
  plans,
  e,
}: {
  courseId: string;
  plans: { id: string; title: string }[];
  e?: { id: string; name: string; day: string; time: string | null; planId: string | null };
}) {
  return (
    <F
      cls="form"
      name="examDateSave"
      submit={e ? "حفظ الموعد" : "إضافة الموعد"}
      ok="تم حفظ الموعد"
      map={(f) => ({
        ...(e && { id: e.id }),
        courseId,
        name: f.exam,
        day: f.day,
        time: f.time || null,
        planId: f.plan || null,
      })}
    >
      <label>
        الاختبار
        <input name="exam" list="exs" required maxLength={80} placeholder="الميد" defaultValue={e?.name} />
        <datalist id="exs">
          {["الميد", "الفاينل", "الكويز الأول", "اختبار اللاب"].map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      </label>
      <div className="grid g2" style={{ gap: 12 }}>
        <label>
          اليوم
          <input name="day" type="date" required defaultValue={e?.day} />
        </label>
        <label>
          وقت البداية
          <input name="time" type="time" defaultValue={e?.time ?? ""} />
          <span className="xs mut">معه يطلع للطالب «باقي 10 ساعات» في آخر يوم. بدونه يطلع «اليوم».</span>
        </label>
      </div>
      <label>
        خطة المذاكرة
        <select name="plan" defaultValue={e?.planId ?? ""}>
          <option value="">بدون خطة</option>
          {plans.map((x) => (
            <option key={x.id} value={x.id}>
              {x.title}
            </option>
          ))}
        </select>
      </label>
    </F>
  );
}
export const AcceptForm = ({ questionId }: { questionId: string }) => (
  <F
    cls="form"
    name="answerAdd"
    submit="إضافة إجابة مقبولة"
    ok={((r: { fixed: number }) => `انضافت الإجابة${r.fixed ? ` واعتمدنا ${r.fixed} معلّقة` : ""}`) as never}
    map={(f) => ({ questionId, text: f.t })}
  >
    <textarea
      name="t"
      className="mono"
      dir="ltr"
      rows={2}
      style={{ minHeight: 52 }}
      required
      aria-label="إجابة مقبولة جديدة"
    />
  </F>
);
export function CaseSwitch({ questionId, on }: { questionId: string; on: boolean }) {
  const [v, setV] = useState(on),
    { run } = useAct();
  return (
    <span className="row sm">
      حالة الأحرف تفرق{" "}
      <Switch
        on={v}
        set={(x) => {
          setV(x);
          void run(() => call("answerCase", { questionId, caseSensitive: x }), "تم الحفظ وإعادة التصحيح");
        }}
        label="حالة الأحرف تفرق"
      />
    </span>
  );
}
export function SurveyQ({ courseId }: { courseId: string }) {
  const [t, setT] = useState("rating");
  return (
    <F
      cls="form"
      name="surveyAdd"
      submit="إضافة السؤال"
      ok="انضاف السؤال"
      map={(f) => ({
        courseId,
        type: t,
        prompt: f.q,
        options:
          t === "choice"
            ? f.o
                .split("\n")
                .map((x) => x.trim())
                .filter(Boolean)
            : [],
      })}
    >
      <label>
        النوع
        <select value={t} onChange={(e) => setT(e.target.value)}>
          <option value="rating">تقييم من 5</option>
          <option value="choice">اختيار</option>
          <option value="text">نص حر</option>
        </select>
      </label>
      <label>
        السؤال
        <input name="q" required maxLength={500} />
      </label>
      {t === "choice" && (
        <label>
          الخيارات، سطر لكل خيار
          <textarea name="o" required rows={4} />
        </label>
      )}
    </F>
  );
}
export function Rename({
  name,
  id,
  value,
  field,
  title,
}: {
  name: Name;
  id: string;
  value: string;
  field: string;
  title: string;
}) {
  const [o, setO] = useState(false);
  return (
    <>
      <button type="button" className="btn icon" onClick={() => setO(true)} aria-label={title}>
        <Ic n="edit" />
      </button>
      {o && (
        <Modal title={title} onClose={() => setO(false)}>
          <F
            cls="form"
            name={name}
            submit="حفظ"
            ok="تم الحفظ"
            map={(f) => ({ id, [field]: f.v })}
            onDone={() => setO(false)}
          >
            <input name="v" defaultValue={value} required aria-label={title} />
          </F>
        </Modal>
      )}
    </>
  );
}
export const GrantForm = ({ userId, courses, until }: { userId: string; courses: C[]; until: string }) => (
  <F
    cls="form"
    name="grant"
    submit="منح صلاحية"
    ok="انفتحت المادة للطالب"
    map={(f) => ({ userId, courseId: f.courseId, until: f.until })}
  >
    <div className="grid g2" style={{ gap: 10 }}>
      <label>
        المادة
        <S list={courses} />
      </label>
      <label>
        حتى تاريخ
        <input type="date" name="until" defaultValue={until} required />
      </label>
    </div>
  </F>
);
const TermFields = ({ t }: { t?: { name: string; startsOn: string; endsOn: string } }) => (
  <div className="grid g3" style={{ gap: 12 }}>
    <label>
      اسم الفصل
      <input name="name" defaultValue={t?.name} required placeholder="الفصل الثاني 2027" maxLength={80} />
    </label>
    <label>
      البداية
      <input name="startsOn" type="date" defaultValue={t?.startsOn} required />
    </label>
    <label>
      النهاية
      <input name="endsOn" type="date" defaultValue={t?.endsOn} required />
    </label>
  </div>
);
export const TermForm = () => (
  <F cls="form" name="termAdd" submit="إضافة الفصل" ok="انضاف الفصل" map={(f) => f}>
    <TermFields />
  </F>
);
export function TermEdit({ t }: { t: { id: string; name: string; startsOn: string; endsOn: string } }) {
  const [o, setO] = useState(false);
  return (
    <>
      <button type="button" className="btn" onClick={() => setO(true)}>
        تعديل
      </button>
      {o && (
        <Modal wide title="تعديل الفصل" onClose={() => setO(false)}>
          <F
            cls="form"
            name="termSave"
            submit="حفظ"
            ok="تم حفظ الفصل"
            map={(f) => ({ ...f, id: t.id })}
            onDone={() => setO(false)}
          >
            <TermFields t={t} />
            <p className="mut sm" style={{ margin: 0 }}>
              التعديل ينطبق على المشتريات الجاية. لتمديد المشتركين الحاليين استخدم «تمديد جماعي».
            </p>
          </F>
        </Modal>
      )}
    </>
  );
}
export const ExtendAll = ({ courses }: { courses: C[] }) => (
  <F
    name="extendAll"
    submit="تمديد لكل المشتركين"
    ok={((r: { count: number }) => `تمددت صلاحية ${r.count} طالب`) as never}
    map={(f) => f}
  >
    <h2 style={{ fontSize: 18, margin: 0 }}>تمديد جماعي</h2>
    <p className="mut sm" style={{ margin: 0 }}>
      عند تأجيل الاختبارات مثلًا. ما يقصّر صلاحية أحد.
    </p>
    <label>
      المادة
      <S list={courses} />
    </label>
    <label>
      الصلاحية حتى
      <input type="date" name="until" required />
    </label>
  </F>
);
export const ExtendOne = ({ courses }: { courses: C[] }) => (
  <F
    name="extendOne"
    submit="تمديد"
    ok={((r: { name: string }) => `تمددت صلاحية ${r.name}`) as never}
    map={(f) => f}
  >
    <h2 style={{ fontSize: 18, margin: 0 }}>تمديد فردي</h2>
    <label>
      جوال الطالب أو بريده
      <input name="contact" dir="ltr" required />
    </label>
    <label>
      المادة
      <S list={courses} />
    </label>
    <label>
      الصلاحية حتى
      <input type="date" name="until" required />
    </label>
  </F>
);
type M = { id: string; name: string };
/** اختيار أكثر من شيء كأزرار، وينرسل مع النموذج */
export function Picks({
  name,
  list,
  on = [],
  all,
  onChange,
}: {
  name: string;
  list: C[];
  on?: string[];
  all?: string;
  onChange?: (ids: string[]) => void;
}) {
  const [v, setV] = useState(on),
    put = (x: string[]) => {
      setV(x);
      onChange?.(x);
    };
  return (
    <div className="picks">
      {all && (
        <button type="button" data-dirty="1" aria-pressed={!v.length} onClick={() => put([])}>
          {all}
        </button>
      )}
      {list.map((c) => {
        const k = v.includes(c.id);
        return (
          <button
            type="button"
            data-dirty="1"
            key={c.id}
            aria-pressed={k}
            onClick={() => put(k ? v.filter((x) => x !== c.id) : [...v, c.id])}
          >
            <Ic n={k ? "check" : "plus"} /> <Bd>{c.name}</Bd>
          </button>
        );
      })}
      {v.map((x) => (
        <input key={x} type="hidden" name={name} value={x} />
      ))}
    </div>
  );
}
type Cp = {
  id: string;
  code: string;
  expiresOn: string;
  maxUses: number;
  marketerId: string | null;
  courseIds: string[];
};
const CouponBits = ({ marketers, courses, c, on }: { marketers: M[]; courses: C[]; c?: Cp; on?: string }) => (
  <>
    <div>
      <b>على أي مادة؟</b>
      <p className="xs mut" style={{ margin: "0 0 8px" }}>
        اختر مادة أو أكثر، أو خله لكل المواد.
      </p>
      <Picks name="cid" list={courses} on={c?.courseIds} all="كل المواد" />
    </div>
    <div className="grid g2" style={{ gap: 12 }}>
      <label>
        آخر يوم
        <input name="expiresOn" type="date" required defaultValue={c?.expiresOn} />
      </label>
      <label>
        كم مرة ينستخدم؟
        <input name="maxUses" type="number" min="1" required defaultValue={c?.maxUses ?? 100} />
      </label>
      <label>
        لمسوّق معيّن؟ (اختياري)
        <select name="marketerId" defaultValue={c?.marketerId ?? on ?? ""}>
          <option value="">لا</option>
          {marketers.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  </>
);
const bits = (f: Record<string, string>, d: FormData) => ({
  expiresOn: f.expiresOn,
  maxUses: Number(f.maxUses),
  marketerId: f.marketerId || null,
  courseIds: d.getAll("cid"),
});
export const CouponForm = (p: { marketers: M[]; courses: C[]; on?: string }) => (
  <F
    cls="form"
    name="couponAdd"
    submit="إنشاء الكوبون"
    ok="انضاف الكوبون"
    map={(f, d) => ({ code: f.code, type: f.type, value: Number(f.value), ...bits(f, d) })}
  >
    <div className="grid g3" style={{ gap: 12 }}>
      <label>
        الكود
        <input
          name="code"
          dir="ltr"
          required
          placeholder="FINAL15"
          autoCapitalize="characters"
          autoComplete="off"
        />
      </label>
      <label>
        نوع الخصم
        <select name="type">
          <option value="pct">نسبة %</option>
          <option value="amt">مبلغ بالريال</option>
        </select>
      </label>
      <label>
        القيمة
        <input name="value" type="number" min="1" step="any" required />
      </label>
    </div>
    <CouponBits {...p} />
  </F>
);
export const CouponEdit = ({ c, ...p }: { c: Cp; marketers: M[]; courses: C[] }) => (
  <F
    cls="form"
    name="couponSave"
    submit="حفظ"
    ok="تم حفظ الكوبون"
    map={(f, d) => ({ id: c.id, ...bits(f, d) })}
  >
    <CouponBits {...p} c={c} />
  </F>
);
export const MarketerForm = ({
  m,
}: {
  m?: M & { contact: string; rate: number; note: string; active: boolean };
}) => (
  <F
    cls="form"
    name="marketerSave"
    submit={m ? "حفظ" : "إضافة المسوّق"}
    ok={m ? "تم الحفظ" : "انضاف المسوّق. أضف له كوبون"}
    map={(f) => ({
      ...(m && { id: m.id }),
      name: f.name,
      contact: f.contact,
      rate: Number(f.rate) || 0,
      note: f.note,
      active: m ? !!f.active : true,
    })}
  >
    <div className="grid g2" style={{ gap: 12 }}>
      <label>
        الاسم
        <input name="name" required maxLength={80} defaultValue={m?.name} />
      </label>
      <label>
        جواله أو حسابه (اختياري)
        <input name="contact" dir="ltr" maxLength={120} defaultValue={m?.contact} />
      </label>
      <label>
        عمولته من كل بيعة %<input name="rate" type="number" min={0} max={100} defaultValue={m?.rate ?? 0} />
      </label>
    </div>
    <label>
      ملاحظات لك (ما تظهر لأحد)
      <textarea name="note" rows={2} style={{ minHeight: 60 }} maxLength={500} defaultValue={m?.note} />
    </label>
    {m && <Tick name="active" l="شغّال معنا" on={m.active} />}
  </F>
);
export function RefundButton({
  orderId,
  text,
  provider,
}: {
  orderId: string;
  text: string;
  provider: string;
}) {
  const [o, setO] = useState(false);
  return (
    <>
      <button type="button" className="btn danger" onClick={() => setO(true)}>
        استرداد
      </button>
      {o && (
        <Modal title="تأكيد الاسترداد" onClose={() => setO(false)}>
          <F
            cls="form"
            name="refund"
            submit="تأكيد الاسترداد"
            ok="تم الاسترداد وانسحبت الصلاحية"
            map={(f) => ({ orderId, reason: f.r })}
            onDone={() => setO(false)}
          >
            <p style={{ margin: 0 }}>
              <b>{text}</b>
            </p>
            <div className="alert warn sm">
              {provider === "moyasar" || provider === "stream"
                ? "يرجع المبلغ كامل من بوابة الدفع، وتنسحب صلاحية المادة. ما نقدر نتراجع بعدها."
                : "تنسحب صلاحية المادة. ما نقدر نتراجع بعدها."}
            </div>
            <label>
              السبب
              <select name="r">
                <option>طلب خلال فترة الاسترجاع</option>
                <option>خطأ في الدفع</option>
                <option>دفع مكرر</option>
                <option>سبب آخر</option>
              </select>
            </label>
          </F>
        </Modal>
      )}
    </>
  );
}
type PL = { key: string; label: string }[];
const Boxes = ({ list, on }: { list: PL; on: string[] }) => (
  <div className="grid g4" style={{ gap: 0 }}>
    {list.map((p) => (
      <label className="chkrow" key={p.key}>
        <input type="checkbox" name="perm" value={p.key} defaultChecked={on.includes(p.key)} /> {p.label}
      </label>
    ))}
  </div>
);
export const AssistantForm = ({ list, def }: { list: PL; def: string[] }) => (
  <F
    cls="form"
    name="assistantAdd"
    submit="إضافة المساعد"
    ok="انضاف المساعد. يعيّن كلمة مروره من «نسيت كلمة المرور»"
    map={(f, d) => ({ name: f.name, contact: f.contact, perms: d.getAll("perm") })}
  >
    <div className="grid g2" style={{ gap: 12 }}>
      <label>
        الاسم
        <input name="name" required maxLength={80} />
      </label>
      <label>
        البريد أو الجوال
        <input name="contact" dir="ltr" required />
      </label>
    </div>
    <b>وش يقدر يسوي؟</b>
    <Boxes list={list} on={def} />
  </F>
);
export const PermsForm = ({ userId, list, on }: { userId: string; list: PL; on: string[] }) => (
  <F
    key={on.join()}
    cls="form"
    name="assistantPerms"
    submit="حفظ الصلاحيات"
    ok="تم حفظ الصلاحيات"
    map={(_, d) => ({ userId, perms: d.getAll("perm") })}
  >
    <Boxes list={list} on={on} />
  </F>
);
export const SayForm = () => (
  <F cls="form" name="testimonialAdd" submit="إضافة الرأي" ok="انضاف الرأي" map={(f) => f}>
    <label>
      الرأي (بدون اسم الطالب)
      <textarea name="text" required maxLength={600} />
    </label>
  </F>
);

export function CodeGrade({ id, max, was }: { id: string; max: number; was?: number }) {
  const [n, setN] = useState<number | null>(was ?? null),
    [t, setT] = useState(""),
    { busy, run } = useAct();
  return (
    <form
      data-new="1"
      className="form"
      style={{ marginTop: 14 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (n !== null)
          void run(
            () => call("codeGrade", { id, points: n, feedback: t }),
            "انحفظت الدرجة ووصل الطالب إشعار",
          );
      }}
    >
      <fieldset className="svq">
        <legend>الدرجة من {max}</legend>
        {max <= 10 ? (
          <div className="row" style={{ gap: 8 }}>
            {Array.from({ length: max + 1 }, (_, k) => (
              <button
                key={k}
                type="button"
                className="btn pick"
                aria-pressed={n === k}
                onClick={() => setN(k)}
              >
                {k}
              </button>
            ))}
          </div>
        ) : (
          <input
            type="number"
            min={0}
            max={max}
            value={n ?? ""}
            onChange={(e) => setN(e.target.value === "" ? null : +e.target.value)}
            required
            style={{ width: 120 }}
            aria-label="الدرجة"
          />
        )}
      </fieldset>
      <label>
        ملاحظة للطالب (اختياري)
        <textarea value={t} onChange={(e) => setT(e.target.value)} rows={2} maxLength={5000} dir="auto" />
      </label>
      <div>
        <button className={`btn pri ${busy ? "busy" : ""}`} disabled={n === null}>
          {was !== undefined && n === was ? "اعتمد الدرجة" : "حفظ الدرجة"}
        </button>
      </div>
    </form>
  );
}
/** من تاريخ لين تاريخ، ومعها اختصارات */
export function DateRange({ from, to }: { from: string; to: string }) {
  const sp = useSearchParams(),
    p = usePathname(),
    r = useRouter();
  const go = (a: string, b: string) => {
    const s = new URLSearchParams(sp);
    for (const [k, v] of [
      ["from", a],
      ["to", b],
    ])
      if (v) s.set(k, v);
      else s.delete(k);
    s.delete("page");
    navStart();
    r.replace(`${p}?${s}`, { scroll: false });
  };
  const d = (back: number) => addDays(today(), -back),
    quick: [string, string, string][] = [
      ["اليوم", d(0), ""],
      ["آخر 7 أيام", d(6), ""],
      ["هذا الشهر", `${today().slice(0, 8)}01`, ""],
      ["كل الوقت", "", ""],
    ];
  return (
    <div className="stackg" style={{ gap: 10 }}>
      <div className="fchips" role="group" aria-label="الفترة">
        {quick.map(([t, a, b]) => (
          <button
            type="button"
            key={t}
            className={a === from && b === to ? "on" : ""}
            aria-pressed={a === from && b === to}
            onClick={() => go(a, b)}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="grid g2" style={{ gap: 12 }}>
        <label className="fl">
          من يوم
          <input type="date" value={from} max={to || undefined} onChange={(e) => go(e.target.value, to)} />
        </label>
        <label className="fl">
          لين يوم
          <input type="date" value={to} min={from || undefined} onChange={(e) => go(from, e.target.value)} />
        </label>
      </div>
    </div>
  );
}
