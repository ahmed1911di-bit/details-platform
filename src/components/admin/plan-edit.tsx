"use client";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import type { PlanStep } from "@/db/schema";
import { elements, minutesN } from "@/lib/fmt";
import { PRI, shortTitle, STEP_KINDS } from "@/lib/labels";
import { chapterIn, isHead } from "@/lib/plan";
import { call, Confirm, useAct } from "../client";
import { swap } from "../motion";
import { PreviewBtn } from "../preview";
import type { IconName } from "../icons";
import { Bd, Ic, TypeIcon } from "../ui";
import { useClose } from "./forms";
import { BankPick, fromTemplate, PlanAdd, TEMPLATES, TreePick, type PickSec, type Tpl } from "./plan-pick";
import { RichArea } from "./text-tools";

type Banks = { ch: number; n: number }[];
export function PlanNew({ courseId, secs, banks }: { courseId: string; secs: PickSec[]; banks: Banks }) {
  const [t, setT] = useState(""),
    [tpl, setTpl] = useState<Tpl>("blank"),
    { busy, run } = useAct(),
    r = useRouter(),
    close = useClose();
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        const x = await run(
          () => call("planSave", { courseId, title: t, steps: fromTemplate(tpl, secs, banks) }),
          undefined,
          false,
        );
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
      <fieldset className="svq">
        <legend>ابدأ من</legend>
        {(Object.keys(TEMPLATES) as Tpl[]).map((k) => {
          const n = fromTemplate(k, secs, banks).filter((s) => !isHead(s)).length;
          return (
            <label className="chkrow" key={k}>
              <input
                type="radio"
                name="tpl"
                checked={tpl === k}
                disabled={k !== "blank" && n < 2}
                onChange={() => setTpl(k)}
              />
              <span>
                <b>{TEMPLATES[k].label}</b>
                <small className="mut" style={{ display: "block" }}>
                  {TEMPLATES[k].d}
                </small>
              </span>
            </label>
          );
        })}
      </fieldset>
      <div>
        <button className={`btn pri ${busy ? "busy" : ""}`}>
          {tpl === "blank" ? "التالي: أضف الخطوات" : "سوّ الخطة وأعدلها"}
        </button>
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
  ordered: boolean;
};
/** محرر الخطة: مقدمة، ثم خطوات كل وحدة لها عنوان وشرح ودروس */
export function PlanEditor({
  p,
  sections,
  secs,
  banks,
}: {
  p: P;
  sections: { id: string; title: string }[];
  secs: PickSec[];
  banks: Banks;
}) {
  const [v, setV] = useState(p),
    [open, setOpen] = useState<number | null>(null),
    [del, setDel] = useState(false),
    [pick, setPick] = useState<number | null>(null),
    { busy, run } = useAct(),
    r = useRouter(),
    list = useRef<HTMLFormElement>(null),
    way = useRef<[number, number] | null>(null);
  const all = new Map(secs.flatMap((s) => s.groups.flatMap((g) => g.items.map((i) => [i.id, i] as const))));
  const about = (s: PlanStep) => {
    const sec = s.itemIds.reduce((a, x) => a + (all.get(x)?.sec ?? 0), 0),
      min = s.min ?? Math.round(sec / 60);
    return [
      s.pri && PRI[s.pri],
      s.itemIds.length > 0 && elements(s.itemIds.length),
      s.bank && `${s.bank.n} من بنك Chapter ${s.bank.ch}`,
      min > 0 && minutesN(min),
      s.text && "فيها شرح",
    ]
      .filter(Boolean)
      .join("، ");
  };
  const kind = (s: PlanStep) =>
    s.kind ??
    (isHead(s) ? "head" : s.itemIds.length ? "lessons" : chapterIn(s.title) !== null ? "chapter" : "task");
  let no = 0;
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
              ordered: v.ordered,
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
              <span className="tic" title={STEP_KINDS[kind(s)].label}>
                <Ic n={STEP_KINDS[kind(s)].icon as IconName} />
              </span>
              <span>
                <b>
                  {kind(s) !== "head" && `${++no}. `}
                  <Bd>{s.title || "بدون عنوان"}</Bd>
                </b>
                <small>{[STEP_KINDS[kind(s)].label, about(s)].filter(Boolean).join("، ")}</small>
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
                {kind(s) === "head" ? "العنوان" : "عنوان الخطوة"}
                <input
                  value={s.title}
                  onChange={(e) => put(k, { title: e.target.value })}
                  maxLength={200}
                  dir="auto"
                  placeholder={
                    kind(s) === "head" ? "اليوم الأول" : kind(s) === "task" ? "لخّص التشابتر" : "Chapter 3"
                  }
                />
                {kind(s) === "chapter" && (
                  <span className="xs mut">
                    رقم التشابتر في العنوان يطلع له زر يفتحه، ومعه نسبة إنجاز الطالب.
                  </span>
                )}
              </label>
              {kind(s) !== "head" && (
                <>
                  {s.bank && <BankPick banks={banks} v={s.bank} set={(bank) => put(k, { bank })} />}
                  <fieldset className="svq">
                    <legend>المحتوى</legend>
                    {s.itemIds.map((x) => {
                      const i = all.get(x);
                      return (
                        <div className="stpi" key={x}>
                          {i ? <TypeIcon t={i.type} /> : <Ic n="x" />}
                          <span>
                            <Bd>{i ? shortTitle(i.title) : "عنصر محذوف"}</Bd>
                            {i?.soon && <small>ما نزل للحين، يطلع للطالب «قريبًا»</small>}
                          </span>
                          <button
                            type="button"
                            className="btn icon"
                            data-dirty="1"
                            aria-label={`شيل ${i?.title ?? "العنصر"}`}
                            onClick={() => put(k, { itemIds: s.itemIds.filter((y) => y !== x) })}
                          >
                            <Ic n="x" />
                          </button>
                        </div>
                      );
                    })}
                    <button type="button" className="btn" onClick={() => setPick(k)}>
                      <Ic n="plus" /> {s.itemIds.length ? "غيّر المحتوى" : "اختر مقاطع أو لابات أو كويزات"}
                    </button>
                  </fieldset>
                  <RichArea
                    label="شرح الخطوة"
                    value={s.text}
                    set={(text) => put(k, { text })}
                    rows={5}
                    hint="وش يذاكر، ووش يترك"
                  />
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
                  <label>
                    كم تاخذ بالدقايق؟ (اختياري)
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={1000}
                      value={s.min ?? ""}
                      placeholder="من مدة المقاطع"
                      onChange={(e) =>
                        put(k, { min: Math.min(1000, Math.max(0, Math.round(+e.target.value))) || undefined })
                      }
                    />
                  </label>
                </>
              )}
            </div>
          )}
        </div>
      ))}
      {!v.steps.length && <div className="card empty">الخطة فاضية. اضغط «أضف للخطة» واختر وش أول خطوة.</div>}
      <div>
        <PlanAdd
          secs={secs}
          banks={banks}
          onAdd={(l, show) => {
            setV({ ...v, steps: [...v.steps, ...l].slice(0, 60) });
            setOpen(show ? v.steps.length : null);
          }}
        />
      </div>
      {pick !== null && (
        <TreePick
          title="محتوى الخطوة"
          secs={secs}
          on={v.steps[pick].itemIds}
          yes={(n) => `حط ${elements(n)} في الخطوة`}
          onClose={() => setPick(null)}
          onDone={(itemIds) => {
            put(pick, { itemIds });
            setPick(null);
          }}
        />
      )}
      <label className="card chkrow">
        <input
          type="checkbox"
          checked={v.ordered}
          onChange={(e) => setV({ ...v, ordered: e.target.checked })}
        />
        <span>
          <b>بالترتيب</b>
          <small className="mut" style={{ display: "block" }}>
            كل خطوة مقفلة لين يأشر على اللي قبلها. بدونها يفتح أي خطوة يبيها.
          </small>
        </span>
      </label>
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
