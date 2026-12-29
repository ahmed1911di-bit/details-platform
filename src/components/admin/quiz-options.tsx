"use client";
import { useState } from "react";
import { call, Modal, toast, useAct } from "../client";
import type { IconName } from "../icons";
import { questionsN } from "@/lib/fmt";
import { shortTitle } from "@/lib/labels";
import { Bd, Ic } from "../ui";

export type How = { interactive: boolean; timed: boolean; minutes: number; oneByOne: boolean };
const Pick = ({
  on,
  go,
  icon,
  t,
  d,
}: {
  on: boolean;
  go: () => void;
  icon: IconName;
  t: string;
  d: string;
}) => (
  <button type="button" data-dirty="1" className="optc" aria-pressed={on} onClick={go}>
    <Ic n={icon} />
    <span>
      <b>{t}</b>
      <small>{d}</small>
    </span>
  </button>
);
/** كل إعداد سؤال لحاله: نوعه، ثم المؤقت، ثم طريقة العرض */
export function QuizHow({ v, set }: { v: How; set: (x: Partial<How>) => void }) {
  return (
    <div className="hows">
      <fieldset>
        <legend>1. اختبار أو تدريب؟</legend>
        <div>
          <Pick
            on={!v.interactive}
            go={() => set({ interactive: false })}
            icon="exam"
            t="اختبار"
            d="يجاوب ويسلّم، وتطلع له الدرجة والحلول بعد التسليم"
          />
          <Pick
            on={v.interactive}
            go={() => set({ interactive: true })}
            icon="repeat"
            t="تدريب"
            d="يعرف جوابه على طول، وإذا غلط يطلع له تلميح ويحاول مرة ثانية"
          />
        </div>
      </fieldset>
      <fieldset>
        <legend>2. بمؤقت أو بدون؟</legend>
        <div>
          <Pick on={!v.timed} go={() => set({ timed: false })} icon="clock" t="بدون وقت" d="ياخذ راحته" />
          <Pick
            on={v.timed}
            go={() => set({ timed: true })}
            icon="timer"
            t="بمؤقت"
            d={v.interactive ? "إذا خلص الوقت يقدر يكمل" : "إذا خلص الوقت تتسلّم إجاباته لحالها"}
          />
        </div>
        {v.timed && (
          <label className="row" style={{ marginTop: 10 }}>
            المدة{" "}
            <input
              type="number"
              min={1}
              max={240}
              value={v.minutes || ""}
              onChange={(e) => set({ minutes: +e.target.value })}
              required
              style={{ width: 90 }}
              aria-label="المدة بالدقائق"
            />{" "}
            دقيقة
          </label>
        )}
      </fieldset>
      <fieldset>
        <legend>3. كيف تطلع الأسئلة؟</legend>
        <div>
          <Pick
            on={v.oneByOne}
            go={() => set({ oneByOne: true })}
            icon="next"
            t="سؤال سؤال"
            d="وبينها زر التالي والسابق"
          />
          <Pick
            on={!v.oneByOne}
            go={() => set({ oneByOne: false })}
            icon="list"
            t="كلها تحت بعض"
            d="في صفحة وحدة"
          />
        </div>
      </fieldset>
    </div>
  );
}
type Lesson = { id: string; title: string };
/** الدروس اللي تشرح فكرة السؤال: درس أو أكثر */
export function LessonPick({
  list,
  on,
  set,
  title = "الدروس اللي تشرح الفكرة (اختياري)",
}: {
  title?: string;
  list: Lesson[];
  on: string[];
  set: (ids: string[]) => void;
}) {
  const [q, setQ] = useState(""),
    hits = q.trim()
      ? list
          .filter((l) => !on.includes(l.id) && l.title.toLowerCase().includes(q.trim().toLowerCase()))
          .slice(0, 8)
      : [];
  return (
    <fieldset className="svq">
      <legend>{title}</legend>
      {on.length > 0 && (
        <div className="row" style={{ marginBottom: 10 }}>
          {on.map((id) => (
            <span key={id} className="chip pri" style={{ paddingInlineEnd: 2, whiteSpace: "normal" }}>
              <Bd>{shortTitle(list.find((l) => l.id === id)?.title ?? "درس محذوف")}</Bd>
              <button
                type="button"
                className="chx"
                onClick={() => set(on.filter((x) => x !== id))}
                aria-label="إزالة الدرس"
              >
                <Ic n="x" />
              </button>
            </span>
          ))}
        </div>
      )}
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (hits[0]) {
              set([...on, hits[0].id]);
              setQ("");
            }
          }
        }}
        placeholder={on.length ? "أضف درس ثاني، اكتب من اسمه" : "اكتب من اسم الدرس"}
        aria-label="بحث عن درس"
        dir="auto"
      />
      {hits.length > 0 && (
        <div className="hits">
          {hits.map((l) => (
            <button
              type="button"
              key={l.id}
              onClick={() => {
                set([...on, l.id]);
                setQ("");
              }}
            >
              <Ic n="plus" /> <Bd>{l.title}</Bd>
            </button>
          ))}
        </div>
      )}
      {q.trim() && !hits.length && (
        <p className="sm mut" style={{ margin: "8px 0 0" }}>
          ما لقينا درس بهذا الاسم.
        </p>
      )}
    </fieldset>
  );
}
type Row = { n: number; type: string; prompt: string; problem: string; note: string };
/** رفع أسئلة من Excel: يقرأ الملف ويعرضها قبل ما تنضاف */
export function QuizImport({ itemId, courseId }: { itemId?: string; courseId?: string }) {
  const send = (b64: string, save: boolean) =>
    courseId
      ? call("bankImport", { courseId, b64, save })
      : call("questionsImport", { itemId: itemId!, b64, save });
  const [open, setOpen] = useState(false),
    [f, setF] = useState<{ name: string; b64: string; rows: Row[]; good: number } | null>(null),
    { busy, run } = useAct();
  const read = async (x?: File) => {
    if (!x) return;
    if (!/\.xlsx$/i.test(x.name)) return toast("ارفع ملف Excel بصيغة xlsx", true);
    if (x.size > 10e6) return toast("حجم الملف أكبر من 10 MB", true);
    const buf = new Uint8Array(await x.arrayBuffer());
    let s = "";
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    const b64 = btoa(s),
      r = await run(() => send(b64, false), undefined, false);
    if (r) setF({ name: x.name, b64, rows: r.rows, good: r.good });
  };
  const close = () => {
    setOpen(false);
    setF(null);
  };
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        <Ic n="upload" /> رفع أسئلة من Excel
      </button>
      {open && (
        <Modal wide title="رفع أسئلة من Excel" onClose={close}>
          {!f ? (
            <div className="stackg">
              <ol style={{ margin: 0, paddingInlineStart: 22, lineHeight: 2 }}>
                <li>نزّل النموذج. فيه مثال لكل نوع سؤال، وورقة ثانية تشرح الأعمدة.</li>
                <li>امسح الأمثلة واكتب أسئلتك، كل صف سؤال.</li>
                <li>ارفعه هنا، ونوريك الأسئلة قبل ما تنضاف.</li>
              </ol>
              <a className="btn" href={`/api/export/${courseId ? "bank" : "quiz"}-template`} download>
                <Ic n="dl" /> تنزيل النموذج
              </a>
              <label className={`drop ${busy ? "busy" : ""}`} style={{ padding: 24 }}>
                <input
                  type="file"
                  accept=".xlsx"
                  className="sr"
                  onChange={(e) => {
                    void read(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <Ic n="upload" /> <b>{busy ? "نقرأ الملف…" : "اختر ملف Excel"}</b>
              </label>
            </div>
          ) : (
            <div className="stackg">
              <div className="row">
                <span className="chip ok">{questionsN(f.good)} جاهزة</span>
                {f.rows.length > f.good && (
                  <span className="chip bad">{f.rows.length - f.good} تحتاج تعديل وما بتنضاف</span>
                )}
              </div>
              <div className="imprs">
                {f.rows.map((r) => (
                  <div key={r.n} className={r.problem ? "bad" : ""}>
                    <span className="chip">صف {r.n}</span>
                    <span>
                      <b className="sm">{r.type || "بدون نوع"}</b>
                      <span className="ln2">
                        <Bd>{r.prompt || "—"}</Bd>
                      </span>
                      {r.problem && <span className="err">{r.problem}</span>}
                      {r.note && <span className="xs mut">{r.note}</span>}
                    </span>
                  </div>
                ))}
              </div>
              <div className="row">
                <button
                  type="button"
                  className={`btn pri ${busy ? "busy" : ""}`}
                  disabled={!f.good}
                  onClick={async () => {
                    if (
                      await run(
                        () => send(f.b64, true),
                        (r) => `انضافت ${questionsN(r.added)}`,
                      )
                    )
                      close();
                  }}
                >
                  أضف {questionsN(f.good)}
                </button>
                <button type="button" className="btn" onClick={() => setF(null)}>
                  ملف ثاني
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
