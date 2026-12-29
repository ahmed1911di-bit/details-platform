"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { count, marks, questionsN } from "@/lib/fmt";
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
import { goDown } from "../grow";
import { navStart } from "../nav";
import { Bd, Empty, Ic } from "../ui";
import { Arrows } from "./home-form";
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
/** شارة تتغير بضغطة: تفتح القائمة وتختار */
function Quick({
  name,
  v,
  cls,
  list,
  set,
}: {
  name: string;
  v: string;
  cls: string;
  list: [string, string][];
  set: (v: string) => void;
}) {
  return (
    <span className={`chip qk ${cls}`}>
      {list.find(([k]) => k === v)?.[1]}
      <Ic n="chev" />
      <select aria-label={name} value={v} onChange={(e) => set(e.target.value)}>
        {list.map(([k, t]) => (
          <option key={k} value={k}>
            {t}
          </option>
        ))}
      </select>
    </span>
  );
}
/** مكان السؤال في التشابتر: سهمين، أو رقم يكتبه */
function Place({ at, max, busy, set }: { at: number; max: number; busy: boolean; set: (n: number) => void }) {
  const [v, setV] = useState(String(at));
  return (
    <span className="qpl">
      <Arrows i={at - 1} n={max} name="السؤال" go={(by) => set(at + by)} />
      <label>
        ترتيبه
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={max}
          disabled={busy}
          value={v}
          onChange={(e) => setV(e.target.value)}
          onBlur={() => {
            const n = Math.max(1, Math.min(max, +v || at));
            setV(String(n));
            if (n !== at) set(n);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
        من {max}
      </label>
    </span>
  );
}
export function BankList({
  rows,
  target,
  quizzes,
  exams,
  every,
  order,
  ...c
}: Ctx & {
  rows: Row[];
  /** كل اللي يطابق الفلاتر، مو بس اللي في هذي الصفحة */
  every: string[];
  /** يعرض تشابتر واحد بترتيبه: مكان كل سؤال. فاضي = ما ينفع الترتيب هنا */
  order: { at: Record<string, number>; of: number } | null;
  /** جاي من كويز أو اختبار عشان يختار له أسئلة */
  target: Target | null;
  quizzes: { id: string; title: string }[];
  exams: { id: string; title: string; secs: string[] }[];
}) {
  const [on, setOn] = useState<string[]>([]),
    [open, setOpen] = useState<string[]>([]),
    [edit, setEdit] = useState<{ q: EQ; after?: string } | null>(null),
    [ask, setAsk] = useState<"del" | "use" | "ch" | null>(null),
    [src, setSrc] = useState(""),
    { busy, run } = useAct();
  const one = (i: string, v: object, done: string) =>
    void run(() => call("bankQBulk", { courseId: c.courseId, ids: [i], ...v }), done);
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
        <div className="row">
          <label className="row sm" style={{ cursor: "pointer", width: "fit-content" }}>
            <input
              type="checkbox"
              className="cbx"
              checked={all}
              onChange={() => setOn(all ? [] : [...new Set([...on, ...rows.map((r) => r.id)])])}
            />
            حدد كل اللي في هذي الصفحة
          </label>
          {every.length > rows.length && on.length < every.length && (
            <button type="button" className="btn s" onClick={() => setOn(every)}>
              حدد كل الـ {every.length}
            </button>
          )}
        </div>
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
                {target ? (
                  <>
                    <span className={`chip ${LEVELS[q.level].cls}`}>{LEVELS[q.level].label}</span>
                    <span className={`chip ${DIFFS[q.diff].cls}`}>{DIFFS[q.diff].label}</span>
                  </>
                ) : (
                  <>
                    <Quick
                      name="الأهمية"
                      v={q.level}
                      cls={LEVELS[q.level].cls}
                      list={LEVEL_KEYS.map((k) => [k, LEVELS[k].label])}
                      set={(level) => one(q.id, { level }, "تغيّرت الأهمية")}
                    />
                    <Quick
                      name="الصعوبة"
                      v={q.diff}
                      cls={DIFFS[q.diff].cls}
                      list={DIFF_KEYS.map((k) => [k, DIFFS[k].label])}
                      set={(diff) => one(q.id, { diff }, "تغيّرت الصعوبة")}
                    />
                  </>
                )}
                {q.inFinal && <span className="chip ok">فاينل</span>}
                {q.x.grp && <span className="chip">جزء {q.x.gi}</span>}
                {!q.live && <span className="chip bad">مخفي</span>}
              </div>
              {(q.sources.length > 0 || q.stat || q.used > 0 || q.exams > 0) && (
                <p className="xs mut" style={{ margin: "4px 0 0" }}>
                  {[
                    ...q.sources.map((s) => <Bd key={s}>{s}</Bd>),
                    q.stat &&
                      `انحل ${q.stat.n === 1 ? "مرة وحدة" : count(q.stat.n, "", "مرتين", "مرات", "مرة")}، الصح ${q.stat.p}%`,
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
                <div data-grow>
                  <div className="bk qopen">
                    <Solved q={q} />
                  </div>
                  {!target && (
                    <div className="row" style={{ marginTop: 14, gap: 8 }}>
                      {order && (
                        <Place
                          key={order.at[q.id]}
                          at={order.at[q.id]}
                          max={order.of}
                          busy={busy}
                          set={(to) =>
                            void run(
                              () => call("bankQMove", { courseId: c.courseId, id: q.id, to }),
                              `صار السؤال رقم ${to}`,
                            )
                          }
                        />
                      )}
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
                              q: {
                                ...q,
                                id: r.id,
                                live: false,
                                x: { ...q.x, grp: undefined, gi: undefined },
                              },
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
            <form
              className="row"
              style={{ alignItems: "flex-end" }}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!src.trim()) return;
                await bulk({ addSrc: src.trim() }, "انضاف المصدر");
                setSrc("");
                setAsk(null);
              }}
            >
              <label style={{ flex: "1 1 200px" }}>
                أضف مصدر
                <input
                  value={src}
                  list="bk-src"
                  maxLength={120}
                  dir="auto"
                  placeholder="مثل: فاينل 1447"
                  onChange={(e) => setSrc(e.target.value)}
                />
                <datalist id="bk-src">
                  {c.sources.map((x) => (
                    <option key={x} value={x} />
                  ))}
                </datalist>
              </label>
              <button className="btn" disabled={busy || !src.trim()}>
                أضفه
              </button>
            </form>
            {c.sources.length > 0 && (
              <label>
                شيل مصدر
                <select
                  value=""
                  disabled={busy}
                  onChange={async (e) => {
                    await bulk({ delSrc: e.target.value }, "انشال المصدر");
                    setAsk(null);
                  }}
                >
                  <option value="" disabled>
                    اختر
                  </option>
                  {c.sources.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            )}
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

type Part = "mix" | "past" | "mock" | "scn";
const PARTS: [Part, string, string][] = [
  ["mix", "اصنع اختبارك", "الطالب يختار التشابترات وعدد الأسئلة"],
  ["past", "الاختبارات السابقة", "أوراقها وحلولها، والحل داخل الموقع"],
  ["mock", "الاختبارات التجريبية", ""],
  ["scn", "أسئلة السيناريو", "تطلع تحت التشابترات"],
];
const shift = <T,>(l: T[], i: number, by: number) => {
  const n = [...l],
    [x] = n.splice(i, 1);
  n.splice(i + by, 0, x);
  return n;
};
/** وش يشوف الطالب في صفحة البنك: التشابترات بترتيبها وأسمائها، والأقسام، والكلام اللي فوقها */
export function BankLook({
  courseId,
  slug,
  chapters,
  ctl,
  free,
}: {
  courseId: string;
  slug: string;
  chapters: { n: number; t: string; q: number; off: number }[];
  ctl: { hide: number[]; names: Record<string, string>; off: Part[]; note: string };
  free: number[];
}) {
  const start = { list: chapters.map((c) => c.n), free, ...ctl },
    [v, setV] = useState(start),
    [name, setName] = useState<number | null>(null),
    [txt, setTxt] = useState(""),
    { busy, run } = useAct(),
    dirty = JSON.stringify(v) !== JSON.stringify(start),
    has = (l: number[], n: number) => (l.includes(n) ? l.filter((x) => x !== n) : [...l, n]);
  return (
    <form
      className="stackg"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () =>
            call("bankCtl", {
              courseId,
              hide: v.hide,
              order: v.list,
              names: v.names,
              off: v.off,
              note: v.note,
              free: v.free,
            }),
          "انحفظ، وصار عند الطلاب كذا",
        );
      }}
    >
      <div className="card">
        <h2 style={{ fontSize: 18, marginTop: 0 }}>التشابترات</h2>
        <p className="mut sm" style={{ marginTop: 0 }}>
          رتبها، وغيّر اسمها عند الطالب، وحدد وش يطلع ووش المجاني. التشابتر المخفي ما تطلع أسئلته في أي تدريب.
        </p>
        <div className="bkl">
          {v.list.map((n, i) => {
            const c = chapters.find((x) => x.n === n)!,
              hid = v.hide.includes(n);
            return (
              <div key={n} className={`bklr ${hid ? "hid" : ""}`}>
                <Arrows
                  i={i}
                  n={v.list.length}
                  name={`Chapter ${n}`}
                  go={(by) => setV({ ...v, list: shift(v.list, i, by) })}
                />
                <span className="bkln">
                  <b>
                    <bdi dir="ltr">Chapter {n}</bdi>
                  </b>
                  <small className="mut">
                    {(v.names[n] || c.t) && (
                      <span>
                        <Bd>{v.names[n] || c.t}</Bd>
                      </span>
                    )}
                    <span>
                      {c.q ? questionsN(c.q) : "بدون أسئلة"}
                      {c.off > 0 && `، ${c.off} مخفية`}
                    </span>
                  </small>
                  <span className="row" style={{ gap: 6 }}>
                    <Link className="btn s" href={`/admin/bank?course=${slug}&ch=${n}`}>
                      أسئلته
                    </Link>
                    <button
                      type="button"
                      className="btn s"
                      onClick={() => {
                        setTxt(v.names[n] ?? c.t);
                        setName(n);
                      }}
                    >
                      <Ic n="edit" /> الاسم
                    </button>
                  </span>
                </span>
                <span className="bkls">
                  <span>
                    ظاهر
                    <Switch
                      label={`Chapter ${n} ظاهر للطلاب`}
                      on={!hid}
                      set={() => setV({ ...v, hide: has(v.hide, n) })}
                    />
                  </span>
                  <span>
                    مجاني
                    <Switch
                      label={`Chapter ${n} مجاني`}
                      on={v.free.includes(n)}
                      set={() => setV({ ...v, free: has(v.free, n) })}
                    />
                  </span>
                </span>
              </div>
            );
          })}
          {!v.list.length && <Empty>ما فيه تشابترات للحين.</Empty>}
        </div>
      </div>
      <div className="card">
        <h2 style={{ fontSize: 18, marginTop: 0 }}>أقسام الصفحة</h2>
        {PARTS.map(([k, t, d]) => (
          <div className="uline" key={k}>
            <span style={{ flex: 1 }}>
              <b>{t}</b>
              {d && (
                <small className="mut" style={{ display: "block" }}>
                  {d}
                </small>
              )}
            </span>
            <Switch
              label={t}
              on={!v.off.includes(k)}
              set={() =>
                setV({ ...v, off: v.off.includes(k) ? v.off.filter((x) => x !== k) : [...v.off, k] })
              }
            />
          </div>
        ))}
      </div>
      <div className="card">
        <label className="form">
          كلام منك فوق الصفحة (اختياري)
          <textarea
            rows={3}
            maxLength={1000}
            value={v.note}
            placeholder="مثل: ابدؤوا بتشابتر 5 لأنه أكثر شيء يجي في الكويز"
            onChange={(e) => setV({ ...v, note: e.target.value })}
          />
        </label>
      </div>
      <div className={`row ${dirty ? "bksv" : ""}`}>
        <button className={`btn pri ${busy ? "busy" : ""}`} disabled={!dirty}>
          حفظ
        </button>
        {dirty && (
          <button type="button" className="btn" onClick={() => setV(start)}>
            إلغاء
          </button>
        )}
        <span className="mut sm">{dirty ? "عندك تعديل ما انحفظ" : "كل شيء محفوظ"}</span>
      </div>
      {name !== null && (
        <Modal title={`اسم Chapter ${name} عند الطالب`} onClose={() => setName(null)}>
          <div className="stackg">
            <input
              value={txt}
              maxLength={120}
              dir="auto"
              aria-label="الاسم"
              onChange={(e) => setTxt(e.target.value)}
            />
            <div className="row">
              <button
                type="button"
                className="btn pri"
                onClick={() => {
                  const base = chapters.find((x) => x.n === name)!.t,
                    names = { ...v.names };
                  if (txt.trim() && txt.trim() !== base) names[name] = txt.trim();
                  else delete names[name];
                  setV({ ...v, names });
                  setName(null);
                }}
              >
                تمام
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => setTxt(chapters.find((x) => x.n === name)!.t)}
              >
                رجّع الأساسي
              </button>
            </div>
          </div>
        </Modal>
      )}
    </form>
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
/** سطر في «وش في البنك»: يصفّي الأسئلة والصفحة تبقى مكانها. يبيّن وش اخترت، وضغطة ثانية تلغيه */
export function BankPick({
  href,
  off,
  on,
  cls,
  children,
}: {
  href: string;
  /** نفس الصفحة بدون هذا الاختيار */
  off: string;
  on: boolean;
  cls: string;
  children: ReactNode;
}) {
  const [hot, setHot] = useState(on),
    [seen, setSeen] = useState(on);
  if (seen !== on) {
    setSeen(on);
    setHot(on);
  }
  return (
    <div className={`bkpk ${hot ? "on" : ""}`}>
      <Link
        className={cls}
        href={on ? off : href}
        scroll={false}
        aria-current={on || undefined}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey) return;
          setHot(!on);
          navStart();
        }}
      >
        {children}
      </Link>
    </div>
  );
}
/** تحت «وش في البنك»: وش المعروض الحين، وزر ينزله للأسئلة. مكانه محجوز دائمًا عشان ما يتحرك شيء */
export const BankPicked = ({ text }: { text: string }) => (
  <div className={`bkpd ${text ? "on" : ""}`} aria-live="polite">
    <span>{text || "اضغط أي سطر، وتطلع لك أسئلته تحت"}</span>
    <button
      type="button"
      className="btn s"
      disabled={!text}
      onClick={() => {
        const e = document.getElementById("bkrows");
        if (e) goDown(e);
      }}
    >
      انزل للأسئلة
    </button>
  </div>
);
const KINDS = { past: "الاختبارات السابقة", mock: "الاختبارات التجريبية" },
  examsN = (n: number) => count(n, "اختبار واحد", "اختباران", "اختبارات", "اختبارًا");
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
    [del, setDel] = useState<{ id: string; title: string } | null>(null),
    { busy, run } = useAct(),
    r = useRouter();
  // السهم يبدّل مع اللي جنبه في نفس القائمة
  const swap = (a: string, b: string) => list.map((x) => (x.id === a ? b : x.id === b ? a : x.id));
  return (
    <>
      <div className="row">
        <button type="button" className="btn pri" onClick={() => setO(true)}>
          <Ic n="plus" /> اختبار جديد
        </button>
      </div>
      {(["past", "mock"] as const).map((kd) => {
        const mine = list.filter((e) => e.kind === kd);
        return (
          mine.length > 0 && (
            <section className="stackg" style={{ gap: 10 }} key={kd}>
              <h2 style={{ fontSize: 18, margin: 0 }}>{KINDS[kd]}</h2>
              {[...new Set<string>([...EXAM_KINDS, ...mine.map((e) => e.examKind)])].map((x) => {
                const l = mine.filter((e) => e.examKind === x),
                  hid = l.filter((e) => !e.live).length;
                return (
                  l.length > 0 && (
                    <details className="card mkg" key={x}>
                      <summary>
                        <span>
                          <b>
                            <bdi dir="ltr">{x}</bdi>
                          </b>
                          <small>
                            {examsN(l.length)}
                            {hid > 0 && `، ${hid} مخفي`}
                          </small>
                        </span>
                        <span className="chev">
                          <Ic n="chev" />
                        </span>
                      </summary>
                      <div className="mkb" style={{ gap: 0 }}>
                        {l.map((e, i) => (
                          <div className="bklr" key={e.id}>
                            <Arrows
                              i={i}
                              n={l.length}
                              name={e.title}
                              go={(by) =>
                                void run(
                                  () =>
                                    call("bankExamOrder", {
                                      courseId,
                                      ids: swap(e.id, l[i + by].id),
                                    }),
                                  "تغيّر الترتيب",
                                )
                              }
                            />
                            <span className="bkln">
                              <b>
                                <Bd>{e.title}</Bd>
                              </b>
                              <small className="mut">
                                <span>
                                  {questionsN(e.n)}، {marks(e.marks)}
                                </span>
                              </small>
                              <span className="row" style={{ gap: 6 }}>
                                <Link className="btn s" href={`/admin/bank/exam/${e.id}`}>
                                  <Ic n="edit" /> تعديل
                                </Link>
                                <button
                                  type="button"
                                  className={`btn s ${busy ? "busy" : ""}`}
                                  onClick={() =>
                                    void run(() => call("bankExamCopy", { id: e.id }), "انعملت نسخة كمسودة")
                                  }
                                >
                                  <Ic n="copy" /> انسخه
                                </button>
                                <button
                                  type="button"
                                  className="btn s icon danger"
                                  aria-label={`حذف ${e.title}`}
                                  onClick={() => setDel(e)}
                                >
                                  <Ic n="trash" />
                                </button>
                              </span>
                            </span>
                            <span className="bkls">
                              <span>
                                منشور
                                <Switch
                                  label={`${e.title} منشور`}
                                  on={e.live}
                                  set={(live) =>
                                    void run(
                                      () => call("bankExamSet", { id: e.id, live }),
                                      live ? "صار ظاهر للطلاب" : "اختفى عن الطلاب",
                                    )
                                  }
                                />
                              </span>
                              <span>
                                مجاني
                                <Switch
                                  label={`${e.title} مجاني`}
                                  on={e.isFree}
                                  set={(isFree) =>
                                    void run(
                                      () => call("bankExamSet", { id: e.id, isFree }),
                                      isFree ? "صار مجاني" : "صار للمشتركين",
                                    )
                                  }
                                />
                              </span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </details>
                  )
                );
              })}
            </section>
          )
        );
      })}
      {!list.length && (
        <div className="card">
          <Empty>ما فيه اختبارات كاملة للحين.</Empty>
        </div>
      )}
      {del && (
        <Confirm
          title="حذف الاختبار"
          text={`بينحذف «${del.title}» من صفحة الطلاب. أسئلته تبقى في البنك، وتقدر تتراجع من زر التراجع.`}
          yes="احذف"
          busy={busy}
          onClose={() => setDel(null)}
          onYes={async () => {
            await run(() => call("bankExamDelete", { id: del.id }), "انحذف");
            setDel(null);
          }}
        />
      )}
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
