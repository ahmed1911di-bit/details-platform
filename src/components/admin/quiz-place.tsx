"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call, Modal, Switch, useAct } from "../client";
import { Bd, Ic } from "../ui";
import { QuizHow, type How } from "./quiz-options";

export type Places = {
  id: string;
  course: string;
  sections: { id: string; title: string; folders: { id: string; name: string }[] }[];
}[];
/** مكان الاختبار: التشابتر، ثم المجلد إذا كان فيه مجلدات */
function Where({
  places,
  value,
  onChange,
}: {
  places: Places;
  value: string;
  onChange: (v: string) => void;
}) {
  const [sec, fold] = value.split(":"),
    many = places.length > 1,
    fs = places.flatMap((c) => c.sections).find((s) => s.id === sec)?.folders ?? [];
  return (
    <>
      <label>
        وين يطلع للطلاب؟
        <select value={sec} onChange={(e) => onChange(`${e.target.value}:`)} required>
          <option value="" disabled>
            اختر التشابتر أو القسم
          </option>
          {places.flatMap((c) =>
            c.sections.map((s) => (
              <option key={s.id} value={s.id}>
                {many ? `${c.course}، ${s.title}` : s.title}
              </option>
            )),
          )}
        </select>
      </label>
      {fs.length > 0 && (
        <label>
          المجلد
          <select value={fold ?? ""} onChange={(e) => onChange(`${sec}:${e.target.value}`)}>
            <option value="">بدون مجلد</option>
            {fs.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}
const cut = (v: string) => {
  const [sectionId, f] = v.split(":");
  return { sectionId, folderId: f || null };
};

export function QuizNew({ places }: { places: Places }) {
  const [t, setT] = useState(""),
    [w, setW] = useState(""),
    [h, setH] = useState<How>({ interactive: false, timed: false, minutes: 10, oneByOne: true }),
    { busy, run } = useAct(),
    r = useRouter();
  return (
    <form
      className="form"
      data-new="1"
      onSubmit={async (e) => {
        e.preventDefault();
        const x = await run(
          () => call("quizAdd", { ...cut(w), title: t, ...h }),
          "انضاف الاختبار كمسودة. أضف أسئلته",
          false,
        );
        if (x) r.push(`/admin/quizzes/${x.id}`);
      }}
    >
      <div className="grid g2" style={{ gap: 12 }}>
        <label>
          عنوان الاختبار
          <input
            value={t}
            onChange={(e) => setT(e.target.value)}
            required
            maxLength={200}
            dir="auto"
            placeholder="كويز Inheritance"
          />
        </label>
        <Where places={places} value={w} onChange={setW} />
      </div>
      <QuizHow v={h} set={(x) => setH({ ...h, ...x })} />
      <div>
        <button className={`btn pri ${busy ? "busy" : ""}`}>إضافة وكتابة الأسئلة</button>
      </div>
    </form>
  );
}
/** زر «اختبار جديد»: النموذج ما يطلع إلا لما تطلبه */
export function QuizNewBtn({ places, course }: { places: Places; course: string }) {
  const [o, setO] = useState(false);
  return (
    <>
      <button type="button" className="btn pri" onClick={() => setO(true)}>
        <Ic n="plus" /> اختبار أو تدريب جديد
      </button>
      {o && (
        <Modal
          wide
          title={
            <>
              جديد في <Bd>{course}</Bd>
            </>
          }
          onClose={() => setO(false)}
        >
          <QuizNew places={places} />
        </Modal>
      )}
    </>
  );
}
type St = "draft" | "published" | "soon" | "scheduled";
export function QuizWhere({
  itemId,
  title,
  status,
  at,
  places,
  isFree,
}: {
  isFree: boolean;
  itemId: string;
  title: string;
  status: St;
  at: string;
  places: Places;
}) {
  const [t, setT] = useState(title),
    [w, setW] = useState(at),
    [s, setS] = useState<St>(status),
    [fr, setFr] = useState(isFree),
    { busy, run } = useAct();
  return (
    <details className="card fold1">
      <summary>
        <Ic n="edit" />
        <b>العنوان والمكان والنشر</b>
        <span className={`chip ${status === "published" ? "ok" : "warn"}`}>
          {{ draft: "مسودة", published: "منشور", soon: "قريبًا", scheduled: "مجدول" }[status]}
        </span>
        <span className="chev">
          <Ic n="chev" />
        </span>
      </summary>
      <form
        className="form"
        style={{ marginTop: 14 }}
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () =>
              call("quizPlace", {
                itemId,
                ...cut(w),
                title: t,
                isFree: fr,
                status: s === "scheduled" ? "draft" : s,
              }),
            "تم الحفظ",
          );
        }}
      >
        <div className="grid g2" style={{ gap: 12 }}>
          <label>
            عنوان الاختبار
            <input value={t} onChange={(e) => setT(e.target.value)} required maxLength={200} dir="auto" />
          </label>
          <Where places={places} value={w} onChange={setW} />
          <label>
            حالته
            <select value={s} onChange={(e) => setS(e.target.value as St)}>
              <option value="draft">مسودة، ما يشوفها الطلاب</option>
              <option value="published">منشور</option>
              <option value="soon">قريبًا</option>
              {status === "scheduled" && <option value="scheduled">مجدول</option>}
            </select>
          </label>
        </div>
        <div className="row">
          <Switch on={fr} set={setFr} label="مفتوح لغير المشتركين" /> مفتوح لغير المشتركين
        </div>
        <div>
          <button className={`btn pri ${busy ? "busy" : ""}`}>حفظ</button>
        </div>
      </form>
    </details>
  );
}
