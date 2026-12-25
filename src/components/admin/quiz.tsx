"use client";
import { useRef, useState } from "react";
import { toast, call, Confirm, Modal, Switch, useAct } from "../client";
import { CodeBlanks } from "../blanks";
import { Numbered } from "../code";
import { ANSWER_MODE, BLANK, blanksOf, QTYPE, type QType } from "@/lib/labels";
import { marks, minutesN, questionsN } from "@/lib/fmt";
import { Rich } from "../quiz";
import { Empty, Ic } from "../ui";
import { LessonPick, QuizHow, QuizImport, type How } from "./quiz-options";
import { MediaPicker, type AssetLite } from "./upload";

type Q = {
  id?: string;
  type: QType;
  points: number;
  answerMode: "text" | "file" | "both";
  fileMediaId: string | null;
  prompt: string;
  code: string;
  options: string[];
  correctIndex: number;
  errorLine: number;
  accepted: string[];
  caseSensitive: boolean;
  explanation: string;
  hint: string;
  lessonIds: string[];
};
const blank = (type: Q["type"]): Q => ({
  type,
  points: type === "code" || type === "essay" ? 5 : 1,
  answerMode: "both",
  fileMediaId: null,
  prompt:
    type === "output"
      ? "اكتب مخرج الكود:"
      : type === "complete"
        ? "أكمل الفراغات في الكود:"
        : type === "error"
          ? "في أي سطر الخطأ؟ واكتب السطر بعد التصحيح:"
          : "",
  code: "",
  options: ["", ""],
  correctIndex: 0,
  errorLine: 0,
  accepted: type === "complete" || type === "code" || type === "essay" ? [] : [""],
  caseSensitive: true,
  explanation: "",
  hint: "",
  lessonIds: [],
});

export function QuizBuilder({
  assets,
  itemId,
  how,
  qs,
  lessons,
}: {
  assets: AssetLite[];
  itemId: string;
  how: How;
  qs: Q[];
  lessons: { id: string; title: string }[];
}) {
  const [h, setH] = useState(how),
    [edit, setEdit] = useState<Q | null>(null),
    [del, setDel] = useState<Q | null>(null),
    { busy, run } = useAct();
  const move = (k: number, d: number) => {
    const ids = qs.map((q) => q.id!);
    [ids[k], ids[k + d]] = [ids[k + d], ids[k]];
    void run(() => call("questionOrder", { itemId, ids }), "تم ترتيب الأسئلة");
  };
  return (
    <>
      <details className="card fold1">
        <summary>
          <Ic n="timer" />
          <span style={{ flex: 1 }}>
            <b>طريقة الاختبار</b>
            <span className="xs mut" style={{ display: "block" }}>
              {[
                how.interactive ? "تدريب" : "اختبار",
                how.timed ? minutesN(how.minutes) : "بدون وقت",
                how.oneByOne ? "سؤال سؤال" : "كلها تحت بعض",
              ].join("، ")}
            </span>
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
            void run(() => call("quizSettings", { itemId, ...h }), "تم حفظ الإعدادات");
          }}
        >
          <QuizHow v={h} set={(x) => setH({ ...h, ...x })} />
          <div>
            <button className={`btn pri ${busy ? "busy" : ""}`}>حفظ الإعدادات</button>
          </div>
        </form>
      </details>
      <div className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>الأسئلة</h2>
          {qs.length > 0 && (
            <span className="chip">
              {questionsN(qs.length)}، {marks(qs.reduce((n, q) => n + q.points, 0))}
            </span>
          )}
          <span className="sp" />
          <QuizImport itemId={itemId} />
        </div>
        <p className="sm mut" style={{ margin: "0 0 8px" }}>
          أضف سؤال، اختر نوعه:
        </p>
        <div className="row">
          {(Object.keys(QTYPE) as Q["type"][]).map((t) => (
            <button key={t} className="btn" onClick={() => setEdit(blank(t))}>
              <Ic n="plus" /> {QTYPE[t]}
            </button>
          ))}
        </div>
      </div>
      {qs.map((q, k) => (
        <div className="card" key={q.id}>
          <div className="row" style={{ marginBottom: 6 }}>
            <b>{k + 1}</b>
            <span className="chip">{QTYPE[q.type]}</span>
            <span className="chip">{marks(q.points)}</span>
            <span className="sp" />
            <button className="btn icon" disabled={!k} onClick={() => move(k, -1)} aria-label="أعلى">
              <Ic n="up" />
            </button>
            <button
              className="btn icon"
              disabled={k === qs.length - 1}
              onClick={() => move(k, 1)}
              aria-label="أسفل"
            >
              <Ic n="down" />
            </button>
            <button className="btn" onClick={() => setEdit(q)}>
              <Ic n="edit" /> تعديل
            </button>
            <button className="btn icon danger" onClick={() => setDel(q)} aria-label="حذف السؤال">
              <Ic n="trash" />
            </button>
          </div>
          <div style={{ whiteSpace: "pre-wrap" }}>
            <Rich>{q.prompt}</Rich>
          </div>
          {q.code &&
            (q.type === "complete" ? (
              <CodeBlanks
                code={q.code}
                values={q.accepted.map((a) => a.split("\n")[0])}
                marks={q.accepted.map(() => true)}
              />
            ) : (
              <Numbered code={q.code} />
            ))}
          {q.type === "complete" ? null : q.type === "essay" ? (
            <p className="sm mut" style={{ margin: "8px 0 0" }}>
              {q.accepted[0] ? (
                <>
                  الإجابة النموذجية: <Rich>{q.accepted[0]}</Rich>
                </>
              ) : (
                "بدون إجابة نموذجية."
              )}{" "}
              تصححه من «إجابات للمراجعة».
            </p>
          ) : q.type === "code" ? (
            <p className="sm mut" style={{ margin: "8px 0 0" }}>
              {q.fileMediaId && "السؤال في ملف مرفق. "}
              {ANSWER_MODE[q.answerMode]}. تصححه من «إجابات للمراجعة».
            </p>
          ) : q.type === "mcq" ? (
            <ol>
              {q.options.map((o, i) => (
                <li
                  key={i}
                  style={i === q.correctIndex ? { color: "var(--ok)", fontWeight: 700 } : undefined}
                >
                  <Rich>{o}</Rich>
                  {i === q.correctIndex && " (الصحيحة)"}
                </li>
              ))}
            </ol>
          ) : (
            <div className="row sm">
              <span>المقبول{q.type === "error" && ` (السطر ${q.errorLine})`}:</span>
              {q.accepted.map((a) => (
                <code className="acc" dir="ltr" key={a} style={{ whiteSpace: "pre-wrap" }}>
                  {a}
                </code>
              ))}
            </div>
          )}
        </div>
      ))}
      {!qs.length && <Empty>أضف أول سؤال من فوق. الاختبار ما ينتشر بدون أسئلة.</Empty>}
      {edit && (
        <Editor assets={assets} q={edit} itemId={itemId} lessons={lessons} onClose={() => setEdit(null)} />
      )}
      {del && (
        <Confirm
          title="حذف السؤال"
          text="ينحذف من الاختبار للمحاولات الجاية. المحاولات السابقة ودرجاتها تبقى."
          yes="احذف السؤال"
          busy={busy}
          onClose={() => setDel(null)}
          onYes={async () => {
            await run(() => call("questionDelete", { id: del.id! }), "انحذف السؤال");
            setDel(null);
          }}
        />
      )}
    </>
  );
}
function Editor({
  assets,
  q,
  itemId,
  lessons,
  onClose,
}: {
  assets: AssetLite[];
  q: Q;
  itemId: string;
  lessons: { id: string; title: string }[];
  onClose: () => void;
}) {
  const [v, setV] = useState(q),
    { busy, run } = useAct(),
    set = (x: Partial<Q>) => setV((o) => ({ ...o, ...x })),
    area = useRef<HTMLTextAreaElement>(null),
    gaps = blanksOf(v.code);
  /** يحوّل النص المحدد إلى فراغ، ويحط النص نفسه كإجابة لهذا الفراغ */
  const gap = () => {
    const t = area.current;
    if (!t) return;
    const [a, b] = [t.selectionStart, t.selectionEnd],
      sel = v.code.slice(a, b);
    if (sel.includes(BLANK) || sel.includes("\n")) return toast("حدد جزء من سطر واحد وما فيه فراغ", true);
    const k = blanksOf(v.code.slice(0, a));
    set({
      code: v.code.slice(0, a) + BLANK + v.code.slice(b),
      accepted: [...v.accepted.slice(0, k), sel.trim(), ...v.accepted.slice(k)],
    });
    t.focus();
  };
  const put = (l: string[], i: number, x: string) => l.map((y, k) => (k === i ? x : y));
  return (
    <Modal wide title={`${q.id ? "تعديل" : "إضافة"} سؤال: ${QTYPE[v.type]}`} onClose={onClose}>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => call("questionSave", { ...v, itemId }), "تم حفظ السؤال")) onClose();
        }}
      >
        <label>
          نص السؤال
          <textarea
            value={v.prompt}
            onChange={(e) => set({ prompt: e.target.value })}
            rows={2}
            required={!v.fileMediaId}
            dir="auto"
            placeholder={v.type === "code" ? "اكتبه هنا، أو ارفع ملف السؤال تحت" : undefined}
          />
          <span className="xs mut">اكتب الكود داخل النص بين علامتي ` مثل `extends`.</span>
        </label>
        {v.type === "code" && (
          <MediaPicker
            kind="pdf"
            label="ملف السؤال PDF (اختياري)"
            value={v.fileMediaId}
            onChange={(fileMediaId) => set({ fileMediaId })}
            assets={assets}
          />
        )}
        <label>
          {v.type === "code" ? (
            "كود جاهز يبدأ منه الطالب (اختياري)"
          ) : (
            <>الكود{(v.type === "mcq" || v.type === "essay") && " (اختياري)"}</>
          )}
          <textarea
            ref={area}
            className="mono"
            dir="ltr"
            spellCheck={false}
            value={v.code}
            onChange={(e) => set({ code: e.target.value })}
            rows={v.type === "essay" ? 3 : 7}
            required={v.type !== "mcq" && v.type !== "code" && v.type !== "essay"}
            style={{ whiteSpace: "pre", overflowX: "auto" }}
          />
        </label>
        {v.type === "complete" ? (
          <>
            <div className="row">
              <button
                type="button"
                className="btn soft"
                onMouseDown={(e) => e.preventDefault()}
                onClick={gap}
              >
                <Ic n="edit" /> خلّ المحدد فراغ
              </button>
              <span className="sm mut">اكتب الكود كامل، ثم حدد الكلمة الناقصة واضغط الزر.</span>
            </div>
            {gaps > 0 && (
              <>
                <CodeBlanks
                  code={v.code}
                  values={v.accepted.map((a) => a.split("\n")[0])}
                  marks={v.accepted.map((a) => !!a.trim())}
                />
                <fieldset className="svq">
                  <legend>إجابات الفراغات</legend>
                  {Array.from({ length: gaps }, (_, i) => (
                    <label key={i} style={{ marginBottom: 8 }}>
                      الفراغ {i + 1}
                      <textarea
                        className="mono"
                        dir="ltr"
                        spellCheck={false}
                        rows={Math.min(4, Math.max(1, (v.accepted[i] ?? "").split("\n").length))}
                        style={{ minHeight: 48 }}
                        value={v.accepted[i] ?? ""}
                        onChange={(e) =>
                          set({
                            accepted: Array.from({ length: gaps }, (_, k) =>
                              k === i ? e.target.value : (v.accepted[k] ?? ""),
                            ),
                          })
                        }
                        required
                      />
                    </label>
                  ))}
                  <p className="xs mut" style={{ margin: 0 }}>
                    إذا فيه أكثر من إجابة صحيحة لنفس الفراغ، اكتب كل وحدة في سطر. المسافات ما تأثر.
                  </p>
                </fieldset>
              </>
            )}
            <div className="row">
              <Switch on={v.caseSensitive} set={(x) => set({ caseSensitive: x })} label="حساسية الأحرف" />{" "}
              الأحرف الكبيرة والصغيرة تفرق
            </div>
          </>
        ) : v.type === "code" ? (
          <>
            <label>
              طريقة الإجابة
              <select
                value={v.answerMode}
                onChange={(e) => set({ answerMode: e.target.value as Q["answerMode"] })}
              >
                {Object.entries(ANSWER_MODE).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label>
              الحل النموذجي (اختياري، يظهر للطالب بعد ما تصحح له)
              <textarea
                className="mono"
                dir="ltr"
                spellCheck={false}
                value={v.accepted[0] ?? ""}
                onChange={(e) => set({ accepted: e.target.value ? [e.target.value] : [] })}
                rows={6}
                style={{ whiteSpace: "pre", overflowX: "auto" }}
              />
            </label>
          </>
        ) : v.type === "essay" ? (
          <label>
            الإجابة النموذجية (اختيارية، تظهر للطالب بعد ما تصحح له)
            <textarea
              dir="auto"
              value={v.accepted[0] ?? ""}
              onChange={(e) => set({ accepted: e.target.value ? [e.target.value] : [] })}
              rows={4}
              maxLength={5000}
            />
          </label>
        ) : (
          v.type !== "mcq" && v.code && <Numbered code={v.code} />
        )}
        {v.type === "mcq" ? (
          <fieldset className="svq">
            <legend>الخيارات (حدد الصحيح)</legend>
            {v.options.map((o, i) => (
              <div className="row" key={i} style={{ flexWrap: "nowrap", marginBottom: 8 }}>
                <input
                  type="radio"
                  name="right"
                  checked={v.correctIndex === i}
                  onChange={() => set({ correctIndex: i })}
                  aria-label={`الخيار ${i + 1} هو الصحيح`}
                  style={{ width: 22, height: 22, minHeight: 0, flex: "none" }}
                />
                <input
                  value={o}
                  onChange={(e) => set({ options: put(v.options, i, e.target.value) })}
                  required
                  dir="auto"
                  aria-label={`الخيار ${i + 1}`}
                />
                {v.options.length > 2 && (
                  <button
                    type="button"
                    className="btn icon"
                    onClick={() =>
                      set({
                        options: v.options.filter((_, k) => k !== i),
                        correctIndex:
                          v.correctIndex > i ? v.correctIndex - 1 : v.correctIndex === i ? 0 : v.correctIndex,
                      })
                    }
                    aria-label="إزالة الخيار"
                  >
                    <Ic n="x" />
                  </button>
                )}
              </div>
            ))}
            {v.options.length < 8 && (
              <button type="button" className="btn" onClick={() => set({ options: [...v.options, ""] })}>
                <Ic n="plus" /> خيار
              </button>
            )}
          </fieldset>
        ) : (
          v.type !== "complete" &&
          v.type !== "code" &&
          v.type !== "essay" && (
            <>
              {v.type === "error" && (
                <label>
                  رقم سطر الخطأ
                  <input
                    type="number"
                    min={1}
                    value={v.errorLine || ""}
                    onChange={(e) => set({ errorLine: +e.target.value })}
                    required
                    style={{ width: 120 }}
                  />
                </label>
              )}
              <fieldset className="svq">
                <legend>الإجابات المقبولة</legend>
                {v.accepted.map((a, i) => (
                  <div
                    className="row"
                    key={i}
                    style={{ flexWrap: "nowrap", marginBottom: 8, alignItems: "flex-start" }}
                  >
                    <textarea
                      className="mono"
                      dir="ltr"
                      spellCheck={false}
                      rows={v.type === "output" ? 3 : 1}
                      style={{ minHeight: 48 }}
                      value={a}
                      onChange={(e) => set({ accepted: put(v.accepted, i, e.target.value) })}
                      required={!i}
                      aria-label={`إجابة مقبولة ${i + 1}`}
                    />
                    {v.accepted.length > 1 && (
                      <button
                        type="button"
                        className="btn icon"
                        onClick={() => set({ accepted: v.accepted.filter((_, k) => k !== i) })}
                        aria-label="إزالة"
                      >
                        <Ic n="x" />
                      </button>
                    )}
                  </div>
                ))}
                <button type="button" className="btn" onClick={() => set({ accepted: [...v.accepted, ""] })}>
                  <Ic n="plus" /> إجابة مقبولة ثانية
                </button>
                <p className="xs mut" style={{ margin: "8px 0 0" }}>
                  الفروقات في المسافات والفاصلة المنقوطة الأخيرة ما تحتاج إجابة مستقلة.
                </p>
              </fieldset>
              <div className="row">
                <Switch on={v.caseSensitive} set={(x) => set({ caseSensitive: x })} label="حساسية الأحرف" />{" "}
                الأحرف الكبيرة والصغيرة تفرق
              </div>
            </>
          )
        )}
        <label>
          درجة السؤال
          <input
            type="number"
            min={1}
            max={100}
            value={v.points || ""}
            onChange={(e) => set({ points: +e.target.value })}
            required
            style={{ width: 120 }}
          />
        </label>
        <label>
          شرح الحل
          <textarea
            value={v.explanation}
            onChange={(e) => set({ explanation: e.target.value })}
            rows={3}
            dir="auto"
          />
        </label>
        <label>
          تلميح لما يغلط (للتدريب، بدون ما تعطيه الجواب)
          <textarea
            value={v.hint}
            onChange={(e) => set({ hint: e.target.value })}
            rows={2}
            dir="auto"
            placeholder="مثل: تذكر وش تسوي super في الـ constructor"
          />
        </label>
        <LessonPick list={lessons} on={v.lessonIds} set={(lessonIds) => set({ lessonIds })} />
        <div className="row">
          <button className={`btn pri ${busy ? "busy" : ""}`}>حفظ السؤال</button>
          <button type="button" className="btn" onClick={onClose}>
            إلغاء
          </button>
        </div>
      </form>
    </Modal>
  );
}
