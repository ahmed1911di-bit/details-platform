"use client";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import type { PlanStep } from "@/db/schema";
import { count } from "@/lib/fmt";
import { PRI } from "@/lib/labels";
import { call, Confirm, useAct } from "../client";
import { swap } from "../motion";
import { PreviewBtn } from "../preview";
import { Bd, Ic } from "../ui";
import { useClose } from "./forms";
import { LessonPick } from "./quiz-options";
import { RichArea } from "./text-tools";

export function PlanNew({ courseId }: { courseId: string }) {
  const [t, setT] = useState(""),
    { busy, run } = useAct(),
    r = useRouter(),
    close = useClose();
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        const x = await run(() => call("planSave", { courseId, title: t }), undefined, false);
        if (x) {
          close?.();
          r.push(`/admin/plans/${x.id}`);
        }
      }}
    >
      <label>
        عنوان الخطة
        <input
          value={t}
          onChange={(e) => setT(e.target.value)}
          required
          maxLength={200}
          dir="auto"
          placeholder="خطة الميد"
          autoFocus
        />
      </label>
      <div>
        <button className={`btn pri ${busy ? "busy" : ""}`}>التالي: اكتب الخطوات</button>
      </div>
    </form>
  );
}
type P = {
  id: string;
  courseId: string;
  title: string;
  intro: string;
  steps: PlanStep[];
  sectionId: string | null;
};
/** محرر الخطة: مقدمة، ثم خطوات كل وحدة لها عنوان وشرح ودروس */
export function PlanEditor({
  p,
  sections,
  lessons,
}: {
  p: P;
  sections: { id: string; title: string }[];
  lessons: { id: string; title: string }[];
}) {
  const [v, setV] = useState(p),
    [open, setOpen] = useState<number | null>(null),
    [del, setDel] = useState(false),
    { busy, run } = useAct(),
    r = useRouter(),
    list = useRef<HTMLFormElement>(null),
    way = useRef<[number, number] | null>(null);
  const put = (k: number, x: Partial<PlanStep>) =>
    setV({ ...v, steps: v.steps.map((s, i) => (i === k ? { ...s, ...x } : s)) });
  const move = (k: number, d: number) => {
    const l = [...v.steps];
    [l[k], l[k + d]] = [l[k + d], l[k]];
    setV({ ...v, steps: l });
    setOpen(null);
    way.current = [k, k + d];
  };
  useLayoutEffect(() => {
    const w = way.current,
      l = list.current?.querySelectorAll<HTMLElement>(":scope>.stpc");
    way.current = null;
    if (w && l?.[w[0]] && l[w[1]]) swap(l[w[0]], l[w[1]]);
  }, [v.steps]);
  return (
    <form
      className="stackg"
      ref={list}
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () =>
            call("planSave", {
              id: v.id,
              courseId: v.courseId,
              title: v.title,
              body: v.intro,
              steps: v.steps,
              sectionId: v.sectionId,
            }),
          "تم حفظ الخطة",
        );
      }}
    >
      <div className="card form">
        <div className="grid g2" style={{ gap: 12 }}>
          <label>
            عنوان الخطة
            <input
              value={v.title}
              onChange={(e) => setV({ ...v, title: e.target.value })}
              required
              maxLength={200}
              dir="auto"
            />
          </label>
          <label>
            تطلع داخل قسم
            <select
              value={v.sectionId ?? ""}
              onChange={(e) => setV({ ...v, sectionId: e.target.value || null })}
            >
              <option value="">ما تطلع في قسم، بس مع الموعد</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div>
          <b>مقدمة (اختيارية)</b>
          <p className="sm mut" style={{ margin: "2px 0 8px" }}>
            وش داخل في الاختبار، والاستثناءات، وأي ملاحظة عامة.
          </p>
          <RichArea label="مقدمة الخطة" value={v.intro} set={(intro) => setV({ ...v, intro })} rows={5} />
        </div>
      </div>
      <div className="row">
        <h2 style={{ fontSize: 20, margin: 0 }}>الخطوات</h2>
        <span className="sp" />
        <span className="sm mut">الطالب يأشر على كل خطوة يخلصها</span>
      </div>
      {v.steps.map((s, k) => (
        <div className="card stpc" key={k} style={{ padding: 0 }}>
          <div className="stph">
            <button
              type="button"
              className="stpt"
              aria-expanded={open === k}
              onClick={() => setOpen(open === k ? null : k)}
            >
              <span className="secn">{k + 1}</span>
              <span>
                <b>
                  <Bd>{s.title || "خطوة بدون عنوان"}</Bd>
                </b>
                <small>
                  {[
                    s.pri && PRI[s.pri],
                    s.text && "فيها شرح",
                    s.itemIds.length > 0 &&
                      `${count(s.itemIds.length, "درس مرتبط", "درسان", "دروس مرتبطة", "درسًا مرتبطًا")}`,
                  ]
                    .filter(Boolean)
                    .join("، ") || "فاضية، تطلع كعنوان يجمع اللي تحته"}
                </small>
              </span>
              <span className="chev">
                <Ic n="chev" />
              </span>
            </button>
            <button
              type="button"
              data-dirty="1"
              className="btn icon"
              disabled={!k}
              onClick={() => move(k, -1)}
              aria-label="لأعلى"
            >
              <Ic n="up" />
            </button>
            <button
              type="button"
              data-dirty="1"
              className="btn icon"
              disabled={k === v.steps.length - 1}
              onClick={() => move(k, 1)}
              aria-label="لأسفل"
            >
              <Ic n="down" />
            </button>
            <button
              type="button"
              data-dirty="1"
              className="btn icon danger"
              onClick={() => {
                setV({ ...v, steps: v.steps.filter((_, i) => i !== k) });
                setOpen(null);
              }}
              aria-label="حذف الخطوة"
            >
              <Ic n="trash" />
            </button>
          </div>
          {open === k && (
            <div className="form" data-grow="" style={{ padding: "4px 16px 18px" }}>
              <label>
                عنوان الخطوة
                <input
                  value={s.title}
                  onChange={(e) => put(k, { title: e.target.value })}
                  maxLength={200}
                  dir="auto"
                  placeholder="Chapter 3"
                />
                <span className="xs mut">إذا كتبت رقم التشابتر يطلع له زر يفتحه ومعه نسبة إنجازه.</span>
              </label>
              <div>
                <span style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>أولويتها</span>
                <div className="row" style={{ gap: 6 }}>
                  {([1, 2, 3] as const).map((n) => (
                    <button
                      type="button"
                      key={n}
                      className="btn pick"
                      data-dirty="1"
                      aria-pressed={s.pri === n}
                      onClick={() => put(k, { pri: s.pri === n ? undefined : n })}
                    >
                      {PRI[n]}
                    </button>
                  ))}
                </div>
                <span className="xs mut">
                  ليلة الاختبار يطلع للطالب الأساسي بس، و3 أيام الأساسي والمهم، وأسبوع كل شيء.
                </span>
              </div>
              <RichArea
                label="شرح الخطوة"
                value={s.text}
                set={(text) => put(k, { text })}
                rows={6}
                hint="وش يذاكر، ووش يترك، وكم ياخذ وقت"
              />
              <LessonPick
                list={lessons}
                on={s.itemIds}
                set={(itemIds) => put(k, { itemIds })}
                title="دروس الخطوة (اختياري)"
              />
            </div>
          )}
        </div>
      ))}
      <div>
        <button
          type="button"
          data-dirty="1"
          className="btn"
          onClick={() => {
            setV({ ...v, steps: [...v.steps, { title: "", text: "", itemIds: [] }] });
            setOpen(v.steps.length);
          }}
        >
          <Ic n="plus" /> خطوة جديدة
        </button>
      </div>
      <div className="row">
        <button className={`btn pri ${busy ? "busy" : ""}`}>حفظ الخطة</button>
        <PreviewBtn to={`/plan/${v.id}`}>شوفها كطالب</PreviewBtn>
        <span className="sp" />
        <button type="button" className="btn danger" onClick={() => setDel(true)}>
          <Ic n="trash" /> حذف الخطة
        </button>
      </div>
      {del && (
        <Confirm
          title="حذف الخطة"
          text="تنحذف الخطة وعلامات الطلاب عليها. الدروس والموعد ما يتأثرون."
          yes="احذف الخطة"
          busy={busy}
          onClose={() => setDel(false)}
          onYes={async () => {
            if (await run(() => call("planDelete", { id: v.id }), "انحذفت الخطة", false)) {
              r.push("/admin/plans");
              r.refresh();
            }
          }}
        />
      )}
    </form>
  );
}
