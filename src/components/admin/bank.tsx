"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { marks, questionsN } from "@/lib/fmt";
import {
  DIFF_KEYS,
  DIFFS,
  EXAM_KINDS,
  kindOf,
  LEVEL_KEYS,
  LEVELS,
  QKIND,
  QKINDS,
  type Diff,
  type Level,
  type QKind,
} from "@/lib/labels";
import { Solved } from "../answer";
import { call, Confirm, Modal, Switch, useAct } from "../client";
import { navStart } from "../nav";
import { Bd, Empty, Ic } from "../ui";
import { blankQ, QuestionEditor, type EQ } from "./question-edit";
import { QuizImport } from "./quiz-options";
import type { AssetLite } from "./upload";

export type Row = EQ & {
  id: string;
  level: Level;
  diff: Diff;
  sources: string[];
  /** كم مرة انحل، ونسبة الصح */
  stat: { n: number; p: number } | null;
  /** في كم كويز، وكم اختبار كامل */
  used: number;
  exams: number;
};
type Ctx = {
  courseId: string;
  chapters: { n: number; t: string }[];
  sources: string[];
  lessons: { id: string; title: string }[];
  assets: AssetLite[];
  java: boolean;
};

/** البحث وإضافة سؤال والرفع من Excel */
export function BankTools({
  q,
  ch,
  picking,
  ...c
}: Ctx & { q: string; ch: number | null; picking: boolean }) {
  const r = useRouter(),
    sp = useSearchParams(),
    [word, setWord] = useState(q),
    [menu, setMenu] = useState(false),
    [edit, setEdit] = useState<EQ | null>(null);
  const find = (w: string) => {
    const s = new URLSearchParams(sp);
    s.delete("page");
    if (w.trim()) s.set("q", w.trim());
    else s.delete("q");
    navStart();
    r.replace(`/admin/bank?${s}`, { scroll: false });
  };
  return (
    <>
      <div className="row">
        <form
          className="search"
          style={{ flex: "1 1 240px" }}
          onSubmit={(e) => {
            e.preventDefault();
            find(word);
          }}
        >
          <Ic n="search" />
          <input
            type="search"
            enterKeyHint="search"
            value={word}
            onChange={(e) => {
              setWord(e.target.value);
              if (!e.target.value && q) find("");
            }}
            placeholder="ابحث في نص السؤال أو الكود"
            aria-label="بحث في الأسئلة"
          />
        </form>
        {!picking && (
          <>
            <button type="button" className="btn pri" onClick={() => setMenu(true)}>
              <Ic n="plus" /> سؤال جديد
            </button>
            <QuizImport courseId={c.courseId} />
          </>
        )}
      </div>
      {menu && (
        <Modal title="وش نوع السؤال؟" onClose={() => setMenu(false)}>
          <div className="qkinds">
            {QKINDS.map((k: QKind) => (
              <button
                type="button"
                key={k}
                className="btn"
                onClick={() => {
                  setMenu(false);
                  setEdit({ ...blankQ(k), chapter: ch });
                }}
              >
                {QKIND[k]}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {edit && (
        <QuestionEditor
          q={edit}
          home={{ courseId: c.courseId, chapters: c.chapters, sources: c.sources }}
          lessons={c.lessons}
          assets={c.assets}
          java={c.java}
          onClose={() => setEdit(null)}
        />
      )}
    </>
  );
}

type Target =
  | { kind: "quiz"; id: string; title: string; back: string }
  | { kind: "exam"; id: string; sec: number; title: string; back: string };
export function BankList({
  rows,
  target,
  quizzes,
  exams,
  ...c
}: Ctx & {
  rows: Row[];
  /** جاي من كويز أو اختبار عشان يختار له أسئلة */
  target: Target | null;
  quizzes: { id: string; title: string }[];
  exams: { id: string; title: string; secs: string[] }[];
}) {
  const [on, setOn] = useState<string[]>([]),
    [open, setOpen] = useState<string[]>([]),
    [edit, setEdit] = useState<{ q: EQ; after?: string } | null>(null),
    [ask, setAsk] = useState<"del" | "use" | "ch" | null>(null),
    { busy, run } = useAct();
  const tog = (i: string) => setOn(on.includes(i) ? on.filter((x) => x !== i) : [...on, i]),
    all = rows.length > 0 && rows.every((r) => on.includes(r.id)),
    bulk = async (v: object, done: string) => {
      if (await run(() => call("bankQBulk", { courseId: c.courseId, ids: on, ...v }), done)) setOn([]);
    },
    add = async (t: { kind: "quiz" | "exam"; id: string; sec?: number }) => {
      const r = await run(
        () =>
          t.kind === "quiz"
            ? call("bankToQuiz", { courseId: c.courseId, itemId: t.id, ids: on })
            : call("bankToExam", { courseId: c.courseId, examId: t.id, sec: t.sec ?? 0, ids: on }),
        (r) => `انضافت ${questionsN(r.added)}${r.had ? `، و${r.had} موجودة من قبل` : ""}`,
      );
      if (r) {
        setOn([]);
        setAsk(null);
      }
    };
  return (
    <>
      {target && (
        <div className="alert info" style={{ display: "flex" }}>
          <span className="sp">
            تختار أسئلة لـ «<Bd>{target.title}</Bd>». حددها واضغط «أضف».
          </span>
          <Link className="btn s" href={target.back}>
            خلصت
          </Link>
        </div>
      )}
      {rows.length > 0 && (
        <label className="row sm" style={{ cursor: "pointer", width: "fit-content" }}>
          <input
            type="checkbox"
            className="cbx"
            checked={all}
            onChange={() => setOn(all ? [] : rows.map((r) => r.id))}
          />
          حدد كل اللي في هذي الصفحة
        </label>
      )}
      <div className="qrows">
        {rows.map((q) => (
          <div key={q.id} className={`card qrow ${on.includes(q.id) ? "on" : ""} ${q.live ? "" : "hid"}`}>
            <label className="qck">
              <input
                type="checkbox"
                className="cbx"
                checked={on.includes(q.id)}
                onChange={() => tog(q.id)}
                aria-label="تحديد السؤال"
              />
            </label>
            <div className="qmain">
              <button
                type="button"
                className="qtx"
                aria-expanded={open.includes(q.id)}
                onClick={() =>
                  setOpen(open.includes(q.id) ? open.filter((x) => x !== q.id) : [...open, q.id])
                }
              >
                <span dir="auto">{q.prompt.replace(/`/g, "") || "سؤال بصورة"}</span>
                {q.x.img?.q?.[0] && !open.includes(q.id) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/pic/${q.x.img.q[0]}`} alt="" loading="lazy" />
                )}
                <Ic n="chev" />
              </button>
              <div className="row" style={{ gap: 6 }}>
                <span className="chip">{QKIND[kindOf(q)]}</span>
                {q.chapter !== null && q.chapter !== undefined && (
                  <span className="chip">
                    <bdi dir="ltr">Chapter {q.chapter}</bdi>
                  </span>
                )}
                <span className={`chip ${LEVELS[q.level].cls}`}>{LEVELS[q.level].label}</span>
                <span className={`chip ${DIFFS[q.diff].cls}`}>{DIFFS[q.diff].label}</span>
                {q.inFinal && <span className="chip ok">فاينل</span>}
                {q.x.grp && <span className="chip">جزء {q.x.gi}</span>}
                {!q.live && <span className="chip bad">مخفي</span>}
              </div>
              {(q.sources.length > 0 || q.stat || q.used > 0 || q.exams > 0) && (
                <p className="xs mut" style={{ margin: "4px 0 0" }}>
                  {[
                    ...q.sources.map((s) => <Bd key={s}>{s}</Bd>),
                    q.stat && `انحل ${q.stat.n} مرة، الصح ${q.stat.p}%`,
                    q.used > 0 && `في ${q.used === 1 ? "كويز" : `${q.used} كويزات`}`,
                    q.exams > 0 && `في ${q.exams === 1 ? "اختبار كامل" : `${q.exams} اختبارات كاملة`}`,
                  ]
                    .filter(Boolean)
                    .map((x, k) => (
                      <span key={k} style={{ display: "block" }}>
                        {x}
                      </span>
                    ))}
                </p>
              )}
              {open.includes(q.id) && (
                <div className="bk qopen">
                  <Solved q={q} />
                </div>
              )}
              {!target && open.includes(q.id) && (
                <div className="row" style={{ marginTop: 14, gap: 8 }}>
                  <button type="button" className="btn s" onClick={() => setEdit({ q })}>
                    <Ic n="edit" /> تعديل
                  </button>
                  <button
                    type="button"
                    className="btn s"
                    onClick={() =>
                      setEdit({
                        q: {
                          ...blankQ(q.type === "complete" ? "complete" : "code"),
                          chapter: q.chapter,
                          level: q.level,
                          diff: q.diff,
                          sources: q.sources,
                          inFinal: q.inFinal,
                        },
                        after: q.id,
                      })
                    }
                  >
                    <Ic n="plus" /> جزء بعده
                  </button>
                  <button
                    type="button"
                    className={`btn s ${busy ? "busy" : ""}`}
                    onClick={async () => {
                      const r = await run(
                        () => call("bankQCopy", { courseId: c.courseId, id: q.id }),
                        "انعملت نسخة مخفية. عدّلها وأظهرها",
                      );
                      if (r)
                        setEdit({
                          q: { ...q, id: r.id, live: false, x: { ...q.x, grp: undefined, gi: undefined } },
                        });
                    }}
                  >
                    <Ic n="copy" /> انسخه
                  </button>
                  <button
                    type="button"
                    className={`btn s ${busy ? "busy" : ""}`}
                    onClick={() =>
                      void run(
                        () => call("bankQBulk", { courseId: c.courseId, ids: [q.id], live: !q.live }),
                        q.live ? "اختفى عن الطلاب" : "صار ظاهر للطلاب",
                      )
                    }
                  >
                    <Ic n={q.live ? "eyeoff" : "eye"} /> {q.live ? "أخفِه" : "أظهره"}
                  </button>
                  <button
                    type="button"
                    className="btn s icon danger"
                    aria-label="حذف السؤال"
                    onClick={() => {
                      setOn([q.id]);
                      setAsk("del");
                    }}
                  >
                    <Ic n="trash" />
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      {on.length > 0 && (
        <div className="bkbar" role="region" aria-label="الأسئلة المحددة">
          <div className="row">
            <b>{questionsN(on.length)}</b>
            <button type="button" className="btn s" onClick={() => setOn([])}>
              إلغاء التحديد
            </button>
            <span className="sp" />
            {target ? (
              <button
                type="button"
                className={`btn pri ${busy ? "busy" : ""}`}
                onClick={() => void add(target)}
              >
                <Ic n="plus" /> أضف
              </button>
            ) : (
              <>
                <select
                  value=""
                  aria-label="الأهمية"
                  disabled={busy}
                  onChange={(e) =>
                    void bulk({ level: e.target.value }, `صارت «${LEVELS[e.target.value as Level].label}»`)
                  }
                >
                  <option value="" disabled>
                    الأهمية
                  </option>
                  {LEVEL_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {LEVELS[k].label}
                    </option>
                  ))}
                </select>
                <select
                  value=""
                  aria-label="الصعوبة"
                  disabled={busy}
                  onChange={(e) =>
                    void bulk({ diff: e.target.value }, `صارت «${DIFFS[e.target.value as Diff].label}»`)
                  }
                >
                  <option value="" disabled>
                    الصعوبة
                  </option>
                  {DIFF_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {DIFFS[k].label}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn s" onClick={() => setAsk("use")}>
                  أضفها لاختبار
                </button>
                <button type="button" className="btn s" onClick={() => setAsk("ch")}>
                  تعديلات ثانية
                </button>
                <button type="button" className="btn s danger" onClick={() => setAsk("del")}>
                  حذف
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {ask === "del" && (
        <Confirm
          title={on.length > 1 ? "حذف الأسئلة" : "حذف السؤال"}
          text={`بتنحذف ${questionsN(on.length)} من البنك ومن الاختبارات الكاملة. نسخها اللي في الكويزات تبقى. وتقدر تتراجع من زر التراجع.`}
          yes="احذف"
          busy={busy}
          onClose={() => setAsk(null)}
          onYes={async () => {
            if (await run(() => call("bankQDelete", { courseId: c.courseId, ids: on }), "انحذفت")) setOn([]);
            setAsk(null);
          }}
        />
      )}
      {ask === "ch" && (
        <Modal title={`تعديل ${questionsN(on.length)}`} onClose={() => setAsk(null)}>
          <div className="stackg">
            <label>
              انقلها لتشابتر
              <select
                defaultValue=""
                onChange={async (e) => {
                  await bulk(
                    { chapter: e.target.value === "none" ? null : +e.target.value },
                    "انتقلت الأسئلة",
                  );
                  setAsk(null);
                }}
              >
                <option value="" disabled>
                  اختر
                </option>
                {c.chapters.map((x) => (
                  <option key={x.n} value={x.n}>
                    {x.t ? `Chapter ${x.n}: ${x.t}` : `Chapter ${x.n}`}
                  </option>
                ))}
                <option value="none">بدون تشابتر</option>
              </select>
            </label>
            <div className="row">
              {(
                [
                  [{ live: true }, "أظهرها للطلاب", "صارت ظاهرة"],
                  [{ live: false }, "أخفِها", "صارت مخفية"],
                  [{ inFinal: true }, "من أسئلة الفاينل", "انحسبت من الفاينل"],
                  [{ inFinal: false }, "مو من الفاينل", "انشالت من الفاينل"],
                ] as const
              ).map(([v, t, d]) => (
                <button
                  type="button"
                  key={t}
                  className="btn"
                  disabled={busy}
                  onClick={async () => {
                    await bulk(v, d);
                    setAsk(null);
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </Modal>
      )}
      {ask === "use" && (
        <Modal title={`أضف ${questionsN(on.length)} لـ`} onClose={() => setAsk(null)}>
          <div className="stackg">
            <label>
              كويز في المادة
              <select
                defaultValue=""
                disabled={busy}
                onChange={(e) => void add({ kind: "quiz", id: e.target.value })}
              >
                <option value="" disabled>
                  {quizzes.length ? "اختر الكويز" : "ما فيه كويزات في هذه المادة"}
                </option>
                {quizzes.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              اختبار كامل
              <select
                defaultValue=""
                disabled={busy}
                onChange={(e) => {
                  const [id, sec] = e.target.value.split(":");
                  void add({ kind: "exam", id, sec: +sec });
                }}
              >
                <option value="" disabled>
                  {exams.length ? "اختر الاختبار والقسم" : "ما فيه اختبارات كاملة"}
                </option>
                {exams.map((x) => (
                  <optgroup key={x.id} label={x.title}>
                    {x.secs.map((s, k) => (
                      <option key={k} value={`${x.id}:${k}`}>
                        {s}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          </div>
        </Modal>
      )}
      {edit && (
        <QuestionEditor
          q={edit.q}
          home={{ courseId: c.courseId, chapters: c.chapters, sources: c.sources, after: edit.after }}
          lessons={c.lessons}
          assets={c.assets}
          java={c.java}
          onClose={() => setEdit(null)}
        />
      )}
    </>
  );
}

/** أي التشابترات مفتوحة لغير المشتركين */
export function BankFree({
  courseId,
  chapters,
  on,
}: {
  courseId: string;
  chapters: { n: number; t: string }[];
  on: number[];
}) {
  const [o, setO] = useState(false),
    [v, setV] = useState(on),
    { busy, run } = useAct();
  return (
    <>
      <button
        type="button"
        className="btn s"
        onClick={() => {
          setV(on);
          setO(true);
        }}
      >
        <Ic n="lock" /> المجاني:{" "}
        {on.length ? <bdi dir="ltr">Chapter {on.join(", ")}</bdi> : "ما فيه، كله للمشتركين"}
      </button>
      {o && (
        <Modal title="وش المفتوح لغير المشتركين؟" onClose={() => setO(false)}>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run(() => call("bankFree", { courseId, chs: v }), "انحفظ")) setO(false);
            }}
          >
            <p className="mut sm" style={{ margin: 0 }}>
              المشترك يفتح كل شيء. اللي تحدده هنا يحله أي طالب عنده حساب. والاختبارات الكاملة لكل واحد منها زر
              «مجاني» لحاله.
            </p>
            {chapters.map((c) => (
              <label key={c.n} className="row" style={{ cursor: "pointer", flexWrap: "nowrap" }}>
                <input
                  type="checkbox"
                  className="cbx"
                  checked={v.includes(c.n)}
                  onChange={() => setV(v.includes(c.n) ? v.filter((x) => x !== c.n) : [...v, c.n])}
                />
                <Bd>{c.t ? `Chapter ${c.n}: ${c.t}` : `Chapter ${c.n}`}</Bd>
              </label>
            ))}
            <div>
              <button className={`btn pri ${busy ? "busy" : ""}`}>حفظ</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

/* ---------- الاختبارات الكاملة ---------- */
const KIND = { mock: "تجريبي", past: "اختبار سابق" } as const;
type ExamMeta = {
  id: string;
  title: string;
  kind: "mock" | "past";
  examKind: string;
  /** الاختبار اللي يطلع تحته في القائمة */ on: { id: string; title: string } | null;
  live: boolean;
  isFree: boolean;
  minutes: number;
};
export function BankExams({
  courseId,
  list,
}: {
  courseId: string;
  list: (ExamMeta & { n: number; marks: number })[];
}) {
  const [o, setO] = useState(false),
    [t, setT] = useState(""),
    [k, setK] = useState<"mock" | "past">("mock"),
    [ek, setEk] = useState<string>("Final"),
    { busy, run } = useAct(),
    r = useRouter();
  return (
    <>
      <div className="row">
        <button type="button" className="btn pri" onClick={() => setO(true)}>
          <Ic n="plus" /> اختبار جديد
        </button>
      </div>
      <div className="card">
        {list.map((e) => (
          <div className="uline" key={e.id}>
            <div style={{ flex: "1 1 220px" }}>
              <b>
                <Bd>{e.title}</Bd>
              </b>
              <div className="xs mut">
                {KIND[e.kind]} · {e.examKind} · {questionsN(e.n)} · {e.marks} درجة
                {e.on && (
                  <>
                    {" "}
                    · تحت <Bd>{e.on.title}</Bd>
                  </>
                )}
              </div>
            </div>
            {e.isFree && <span className="chip ok">مجاني</span>}
            <span className={`chip ${e.live ? "ok" : ""}`}>{e.live ? "منشور" : "مسودة"}</span>
            <Link className="btn" href={`/admin/bank/exam/${e.id}`}>
              فتح
            </Link>
          </div>
        ))}
        {!list.length && <Empty>ما فيه اختبارات كاملة للحين.</Empty>}
      </div>
      {o && (
        <Modal title="اختبار كامل جديد" onClose={() => setO(false)}>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              const x = await run(
                () =>
                  call("bankExamSave", {
                    courseId,
                    title: t,
                    kind: k,
                    examKind: ek as (typeof EXAM_KINDS)[number],
                    minutes: 120,
                    live: false,
                    isFree: false,
                  }),
                "انضاف كمسودة. قسّمه وأضف أسئلته",
                false,
              );
              if (x) r.push(`/admin/bank/exam/${x.id}`);
            }}
          >
            <label>
              عنوانه
              <input
                value={t}
                onChange={(e) => setT(e.target.value)}
                required
                maxLength={200}
                dir="auto"
                placeholder="اختبار تجريبي 6"
              />
            </label>
            <div className="row">
              {(["mock", "past"] as const).map((x) => (
                <button
                  type="button"
                  key={x}
                  className="btn pick"
                  aria-pressed={k === x}
                  onClick={() => setK(x)}
                >
                  {KIND[x]}
                </button>
              ))}
            </div>
            <label>
              الخانة
              <select value={ek} onChange={(e) => setEk(e.target.value)}>
                {EXAM_KINDS.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <div>
              <button className={`btn pri ${busy ? "busy" : ""}`}>إضافة</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
type Sec = { t: string; qs: [string, number][] };
export function ExamEditor({
  slug,
  e,
  qs,
}: {
  slug: string;
  e: ExamMeta & { courseId: string; secs: Sec[] };
  qs: Record<string, { prompt: string; kind: QKind; chapter: number | null; gone: boolean }>;
}) {
  const [v, setV] = useState(e),
    [del, setDel] = useState(false),
    { busy, run } = useAct(),
    r = useRouter();
  const set = (x: Partial<typeof e>) => setV((o) => ({ ...o, ...x })),
    setSec = (k: number, x: Partial<Sec>) =>
      set({ secs: v.secs.map((s, i) => (i === k ? { ...s, ...x } : s)) }),
    dirty = JSON.stringify(v) !== JSON.stringify(e),
    total = Math.round(v.secs.reduce((n, s) => n + s.qs.reduce((m, q) => m + q[1], 0), 0) * 100) / 100,
    swap = <T,>(l: T[], i: number, d: number) => {
      const o = [...l];
      [o[i], o[i + d]] = [o[i + d], o[i]];
      return o;
    };
  const save = (x: Partial<typeof e> = {}, done = "تم الحفظ") => {
    const { id, courseId, title, kind, minutes, live, isFree, secs } = { ...v, ...x },
      examKind = { ...v, ...x }.examKind as (typeof EXAM_KINDS)[number];
    return run(
      () => call("bankExamSave", { id, courseId, title, kind, examKind, minutes, live, isFree, secs }),
      done,
    );
  };
  return (
    <>
      <form
        className="card form"
        onSubmit={(x) => {
          x.preventDefault();
          void save();
        }}
      >
        <div className="grid g2" style={{ gap: 12 }}>
          <label>
            العنوان
            <input
              value={v.title}
              onChange={(x) => set({ title: x.target.value })}
              required
              maxLength={200}
              dir="auto"
            />
          </label>
          {!v.on && (
            <>
              <label>
                النوع
                <select value={v.kind} onChange={(x) => set({ kind: x.target.value as "mock" | "past" })}>
                  <option value="mock">{KIND.mock}</option>
                  <option value="past">{KIND.past}</option>
                </select>
              </label>
              <label>
                الخانة
                <select value={v.examKind} onChange={(x) => set({ examKind: x.target.value })}>
                  {EXAM_KINDS.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            </>
          )}
          <label>
            الوقت المقترح بالدقائق
            <input
              type="number"
              min={5}
              max={300}
              value={v.minutes || ""}
              onChange={(x) => set({ minutes: +x.target.value })}
              required
            />
          </label>
        </div>
        <p className="sm mut" style={{ margin: 0 }}>
          {v.on ? (
            <>
              يطلع للطالب كخيار «حل تفاعلي» تحت{" "}
              <Link href={`/admin/content/${v.on.id}`}>
                <Bd>{v.on.title}</Bd>
              </Link>
              ، ويتبع نوعه.
            </>
          ) : (
            "يطلع لحاله في القائمة، بدون ورقة ولا فيديوهات."
          )}
        </p>
        <div className="row">
          <Switch on={v.live} set={(live) => set({ live })} label="منشور" /> منشور للطلاب
        </div>
        <div className="row">
          <Switch on={v.isFree} set={(isFree) => set({ isFree })} label="مجاني" /> مفتوح لغير المشتركين
        </div>
        <div className="row">
          <button className={`btn pri ${busy ? "busy" : ""}`} disabled={!dirty}>
            حفظ التعديلات
          </button>
          {!v.on && (
            <button
              type="button"
              className={`btn ${busy ? "busy" : ""}`}
              onClick={async () => {
                const x = await run(() => call("examPack", { id: e.id }), undefined, false);
                if (x) r.push(`/admin/content/${x.id}`);
              }}
            >
              <Ic n="pdf" /> أرفق ورقته وفيديوهات حله
            </button>
          )}
          <span className="mut sm">المجموع {marks(total)}</span>
          <span className="sp" />
          <button type="button" className="btn danger" onClick={() => setDel(true)}>
            حذف الاختبار
          </button>
        </div>
      </form>
      {v.secs.map((s, k) => (
        <div className="card" key={k}>
          <div className="row" style={{ marginBottom: 10 }}>
            <input
              value={s.t}
              onChange={(x) => setSec(k, { t: x.target.value })}
              aria-label="اسم القسم"
              dir="auto"
              maxLength={120}
              style={{ flex: "1 1 200px", fontWeight: 700 }}
            />
            <span className="chip">{Math.round(s.qs.reduce((n, q) => n + q[1], 0) * 100) / 100} درجة</span>
            <button
              type="button"
              className="btn icon"
              disabled={!k}
              aria-label="القسم أعلى"
              onClick={() => set({ secs: swap(v.secs, k, -1) })}
            >
              <Ic n="up" />
            </button>
            {v.secs.length > 1 && !s.qs.length && (
              <button
                type="button"
                className="btn icon danger"
                aria-label="حذف القسم"
                onClick={() => set({ secs: v.secs.filter((_, i) => i !== k) })}
              >
                <Ic n="trash" />
              </button>
            )}
          </div>
          {s.qs.map(([id, p], i) => {
            const q = qs[id];
            return (
              <div className="uline exq" key={id}>
                <b>{i + 1}</b>
                <div style={{ flex: "1 1 180px" }}>
                  <span className="ln2" dir="auto">
                    {q ? q.prompt.replace(/`/g, "") || "سؤال بصورة" : "سؤال محذوف"}
                  </span>
                  <span className="xs mut">
                    {q && QKIND[q.kind]}
                    {q?.gone && " · محذوف من البنك، وما يطلع للطلاب"}
                  </span>
                </div>
                <label className="row xs" style={{ gap: 6 }}>
                  <input
                    type="number"
                    min={0.25}
                    max={100}
                    step={0.25}
                    value={p || ""}
                    onChange={(x) =>
                      setSec(k, {
                        qs: s.qs.map((y, j) => (j === i ? ([y[0], +x.target.value] as [string, number]) : y)),
                      })
                    }
                    style={{ width: 78 }}
                    aria-label={`درجة السؤال ${i + 1}`}
                  />
                  درجة
                </label>
                <button
                  type="button"
                  className="btn icon"
                  disabled={!i}
                  aria-label="أعلى"
                  onClick={() => setSec(k, { qs: swap(s.qs, i, -1) })}
                >
                  <Ic n="up" />
                </button>
                <button
                  type="button"
                  className="btn icon"
                  disabled={i === s.qs.length - 1}
                  aria-label="أسفل"
                  onClick={() => setSec(k, { qs: swap(s.qs, i, 1) })}
                >
                  <Ic n="down" />
                </button>
                <button
                  type="button"
                  className="btn icon danger"
                  aria-label="إزالة من الاختبار"
                  onClick={() => setSec(k, { qs: s.qs.filter((_, j) => j !== i) })}
                >
                  <Ic n="x" />
                </button>
              </div>
            );
          })}
          <div style={{ marginTop: 12 }}>
            {dirty ? (
              <span className="sm mut">احفظ التعديلات أول، وبعدها تقدر تضيف أسئلة من البنك.</span>
            ) : (
              <Link className="btn soft" href={`/admin/bank?course=${slug}&exam=${e.id}&sec=${k}`}>
                <Ic n="plus" /> أضف أسئلة من البنك
              </Link>
            )}
          </div>
        </div>
      ))}
      <div className="row">
        <button
          type="button"
          className="btn"
          onClick={() => set({ secs: [...v.secs, { t: `Question ${v.secs.length + 1}`, qs: [] }] })}
        >
          <Ic n="plus" /> قسم جديد
        </button>
        {dirty && (
          <button type="button" className={`btn pri ${busy ? "busy" : ""}`} onClick={() => void save()}>
            حفظ التعديلات
          </button>
        )}
      </div>
      {del && (
        <Confirm
          title="حذف الاختبار"
          text="ينحذف الاختبار بس، وأسئلته تبقى في البنك."
          yes="احذف الاختبار"
          busy={busy}
          onClose={() => setDel(false)}
          onYes={async () => {
            if (await run(() => call("bankExamDelete", { id: e.id }), "انحذف الاختبار", false))
              r.push(`/admin/bank?course=${slug}&v=exams`);
          }}
        />
      )}
    </>
  );
}
