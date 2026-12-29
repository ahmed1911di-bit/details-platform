"use client";
import Link from "next/link";
import { useState } from "react";
import { pubQ } from "@/lib/bank-q";
import { marks, minutesN, questionsN } from "@/lib/fmt";
import { manual } from "@/lib/grade";
import { ANSWER_MODE, kindOf, LEVEL_KEYS, LEVELS, QKIND, QKINDS, type Level } from "@/lib/labels";
import { Solved } from "../answer";
import { Ask } from "../bank-show";
import { call, Confirm, Modal, useAct } from "../client";
import { Numbered } from "../code";
import { Rich } from "../qx";
import { Empty, Ic } from "../ui";
import { blankQ, QuestionEditor, type EQ } from "./question-edit";
import { QuizHow, QuizImport, type How } from "./quiz-options";
import type { AssetLite } from "./upload";

type Q = EQ & { id: string };

export function QuizBuilder({
  assets,
  itemId,
  how,
  qs,
  lessons,
  java,
  bank,
}: {
  java: boolean;
  /** رابط بنك المادة، إذا عنده صلاحيته */
  bank: { href: string; chapters: { n: number; t: string }[] } | null;
  assets: AssetLite[];
  itemId: string;
  how: How;
  qs: Q[];
  lessons: { id: string; title: string }[];
}) {
  const [h, setH] = useState(how),
    [edit, setEdit] = useState<EQ | null>(null),
    [keep, setKeep] = useState<Q | null>(null),
    [del, setDel] = useState<Q | null>(null),
    { busy, run } = useAct();
  const move = (k: number, d: number) => {
    const ids = qs.map((q) => q.id);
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
          {QKINDS.map((t) => (
            <button type="button" key={t} className="btn" onClick={() => setEdit(blankQ(t))}>
              <Ic n="plus" /> {QKIND[t]}
            </button>
          ))}
          {bank && (
            <Link className="btn soft" href={bank.href}>
              <Ic n="layers" /> اختر من بنك الأسئلة
            </Link>
          )}
        </div>
      </div>
      {qs.map((q, k) => (
        <div className="card" key={q.id}>
          <div className="row" style={{ marginBottom: 6 }}>
            <b>{k + 1}</b>
            <span className="chip">{QKIND[kindOf(q)]}</span>
            {q.bankId && <span className="chip pri">من البنك</span>}
            <span className="chip">{marks(q.points)}</span>
            <span className="sp" />
            <button
              type="button"
              className="btn icon"
              disabled={!k}
              onClick={() => move(k, -1)}
              aria-label="أعلى"
            >
              <Ic n="up" />
            </button>
            <button
              type="button"
              className="btn icon"
              disabled={k === qs.length - 1}
              onClick={() => move(k, 1)}
              aria-label="أسفل"
            >
              <Ic n="down" />
            </button>
            <button type="button" className="btn" onClick={() => setEdit(q)}>
              <Ic n="edit" /> تعديل
            </button>
            {bank && !q.bankId && (
              <button type="button" className="btn" onClick={() => setKeep(q)}>
                <Ic n="layers" /> للبنك
              </button>
            )}
            <button
              type="button"
              className="btn icon danger"
              onClick={() => setDel(q)}
              aria-label="حذف السؤال"
            >
              <Ic n="trash" />
            </button>
          </div>
          {manual(q.type) ? <Ask q={pubQ(q)} /> : <Solved q={q} />}
          {manual(q.type) && q.code && <Numbered code={q.code} />}
          {q.type === "essay" ? (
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
          ) : (
            q.type === "code" && (
              <p className="sm mut" style={{ margin: "8px 0 0" }}>
                {q.fileMediaId && "السؤال في ملف مرفق. "}
                {ANSWER_MODE[q.answerMode]}.{" "}
                {java && (q.x.jt || q.x.ro !== undefined)
                  ? "يتصحح على Java، وتقدر تعدّل الدرجة من «إجابات للمراجعة»."
                  : "تصححه من «إجابات للمراجعة»."}
              </p>
            )
          )}
        </div>
      ))}
      {!qs.length && <Empty>أضف أول سؤال من فوق. الاختبار ما ينتشر بدون أسئلة.</Empty>}
      {edit && (
        <QuestionEditor
          java={java}
          assets={assets}
          q={edit}
          home={{ itemId }}
          lessons={lessons}
          onClose={() => setEdit(null)}
        />
      )}
      {keep && bank && <ToBank q={keep} chapters={bank.chapters} onClose={() => setKeep(null)} />}
      {del && (
        <Confirm
          title="حذف السؤال"
          text="ينحذف من الاختبار للمحاولات الجاية. المحاولات السابقة ودرجاتها تبقى."
          yes="احذف السؤال"
          busy={busy}
          onClose={() => setDel(null)}
          onYes={async () => {
            await run(() => call("questionDelete", { id: del.id }), "انحذف السؤال");
            setDel(null);
          }}
        />
      )}
    </>
  );
}
/** يحفظ سؤال الكويز في البنك مع تشابتره وأهميته */
function ToBank({
  q,
  chapters,
  onClose,
}: {
  q: Q;
  chapters: { n: number; t: string }[];
  onClose: () => void;
}) {
  const [ch, setCh] = useState(""),
    [lv, setLv] = useState<Level>("mid"),
    { busy, run } = useAct();
  return (
    <Modal title="حفظ السؤال في البنك" onClose={onClose}>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            await run(
              () => call("quizToBank", { questionId: q.id, chapter: ch === "" ? null : +ch, level: lv }),
              "انحفظ في البنك",
            )
          )
            onClose();
        }}
      >
        <label>
          التشابتر
          <select value={ch} onChange={(e) => setCh(e.target.value)}>
            <option value="">بدون تشابتر</option>
            {chapters.map((c) => (
              <option key={c.n} value={c.n}>
                {c.t ? `Chapter ${c.n}: ${c.t}` : `Chapter ${c.n}`}
              </option>
            ))}
          </select>
        </label>
        <div className="row" style={{ gap: 6 }}>
          {LEVEL_KEYS.map((k) => (
            <button
              type="button"
              key={k}
              className="btn pick"
              aria-pressed={lv === k}
              onClick={() => setLv(k)}
            >
              {LEVELS[k].label}
            </button>
          ))}
        </div>
        <div>
          <button className={`btn pri ${busy ? "busy" : ""}`}>احفظه في البنك</button>
        </div>
      </form>
    </Modal>
  );
}
