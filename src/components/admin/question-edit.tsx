"use client";
import { useRef, useState } from "react";
import type { QExtra } from "@/lib/bank-types";
import {
  ANSWER_MODE,
  BLANK,
  blanksOf,
  kindOf,
  DIFF_KEYS,
  DIFFS,
  LEVEL_KEYS,
  LEVELS,
  QKIND,
  type Diff,
  type Level,
  type QKind,
  type QType,
} from "@/lib/labels";
import { CodeBlanks } from "../blanks";
import { call, Modal, Switch, toast, useAct } from "../client";
import { Hl } from "../qx";
import { Bd, Ic } from "../ui";
import { LessonPick } from "./quiz-options";
import { MediaPicker, type AssetLite } from "./upload";

/** السؤال داخل نافذة التعديل، من كويز أو من البنك */
export type EQ = {
  id?: string;
  type: QType;
  look: "" | "tf" | "scn";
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
  x: QExtra;
  bankId?: string | null;
  chapter?: number | null;
  level?: Level;
  diff?: Diff;
  sources?: string[];
  inFinal?: boolean;
  live?: boolean;
};
export const blankQ = (k: QKind): EQ => {
  const type: QType = k === "tf" || k === "scn" ? "mcq" : k;
  return {
    type,
    look: k === "tf" || k === "scn" ? k : "",
    points: type === "code" || type === "essay" ? 5 : 1,
    answerMode: "both",
    fileMediaId: null,
    prompt:
      type === "output"
        ? "اكتب مخرج الكود:"
        : type === "complete"
          ? "أكمل الفراغات في الكود:"
          : type === "error"
            ? "الكود فيه خطأ. حدد سطره واكتب التصحيح."
            : "",
    code: "",
    options: k === "tf" ? ["صح", "خطأ"] : ["", "", "", ""],
    correctIndex: 0,
    errorLine: 0,
    accepted: type === "output" ? [""] : [],
    caseSensitive: true,
    explanation: "",
    hint: "",
    lessonIds: [],
    x: type === "error" ? { errs: [] } : {},
    chapter: null,
    level: "mid",
    diff: "mid",
    sources: [],
    inFinal: false,
    live: true,
  };
};
const put = <T,>(l: T[], i: number, x: T) => l.map((y, k) => (k === i ? x : y));
const AUTO = { spellCheck: false, autoCapitalize: "off", autoCorrect: "off", autoComplete: "off" } as const;

/* ---------- الصور ---------- */
/** نصغر الصورة في المتصفح قبل الرفع: صورة الجوال 4 MB تصير أقل من 300 KB */
async function shrink(f: Blob): Promise<string> {
  const b = await createImageBitmap(f, { imageOrientation: "from-image" }).catch(() => null);
  if (!b) throw new Error("ما قدرنا نفتح الصورة. جرّب PNG أو JPG.");
  const k = Math.min(1, 1600 / Math.max(b.width, b.height)),
    c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(b.width * k));
  c.height = Math.max(1, Math.round(b.height * k));
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; // خلفية الصور الشفافة
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(b, 0, 0, c.width, c.height);
  const blob = (t: string, q: number) => new Promise<Blob | null>((ok) => c.toBlob(ok, t, q));
  let o = await blob("image/webp", 0.86);
  if (o?.type !== "image/webp") o = await blob("image/jpeg", 0.88); // Safari القديم
  if (!o) throw new Error("ما قدرنا نجهز الصورة. جرّب صورة ثانية.");
  const u = new Uint8Array(await o.arrayBuffer());
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
const upPic = async (f: Blob) => (await call("picUp", { b64: await shrink(f) })).id;
export function PicsEdit({
  ids,
  set,
  max = 4,
  label = "أضف صورة",
}: {
  ids: string[];
  set: (ids: string[]) => void;
  max?: number;
  label?: string;
}) {
  const [busy, setBusy] = useState(false),
    now = useRef(ids);
  now.current = ids;
  const add = async (l: Blob[]) => {
    const list = l.filter((f) => f.type.startsWith("image/")).slice(0, max - ids.length);
    if (!list.length) return toast(ids.length >= max ? `الحد الأعلى ${max} صور` : "اختر صورة", true);
    setBusy(true);
    try {
      for (const f of list) set((now.current = [...now.current, await upPic(f)]));
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pedit">
      {ids.map((i, k) => (
        <span key={i}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/pic/${i}`} alt={`صورة ${k + 1}`} />
          <button type="button" onClick={() => set(ids.filter((x) => x !== i))} aria-label="إزالة الصورة">
            <Ic n="x" />
          </button>
        </span>
      ))}
      {ids.length < max && (
        <label
          className={`btn s ${busy ? "busy" : ""}`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void add([...e.dataTransfer.files]);
          }}
        >
          <Ic n="media" /> {busy ? "ترتفع…" : ids.length ? "صورة ثانية" : label}
          <input
            type="file"
            accept="image/*"
            multiple={max > 1}
            className="sr"
            data-dirty="1"
            onChange={(e) => {
              void add([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </label>
      )}
    </div>
  );
}

/* ---------- صحّح الخطأ ---------- */
type Err = NonNullable<QExtra["errs"]>[number];
function Errs({ code, l, set }: { code: string; l: Err[]; set: (l: Err[]) => void }) {
  const L = code.split("\n"),
    tog = (n: number) =>
      set(
        l.some((e) => e.l[0] === n)
          ? l.filter((e) => e.l[0] !== n)
          : [...l, { l: [n], f: L[n - 1].trim(), p: {} }].sort((a, b) => a.l[0] - b.l[0]),
      );
  if (!code.trim()) return <p className="sm mut">اكتب الكود فوق أول، ثم حدد أسطر الأخطاء هنا.</p>;
  return (
    <fieldset className="svq">
      <legend>الأخطاء ({l.length})</legend>
      <p className="sm mut" style={{ margin: "0 0 8px" }}>
        اضغط على كل سطر فيه خطأ، واكتب تصحيحه تحت. تقدر تحط أكثر من خطأ.
      </p>
      <div className="cb pick" dir="ltr">
        {L.map((t, k) => (
          <button
            type="button"
            key={k}
            className="cbl"
            role="checkbox"
            aria-checked={l.some((e) => e.l[0] === k + 1)}
            aria-label={`السطر ${k + 1}`}
            onClick={() => tog(k + 1)}
          >
            <span className="cbn" aria-hidden="true">
              {k + 1}
            </span>
            <Hl>{t}</Hl>
          </button>
        ))}
      </div>
      {l.map((e, k) => (
        <div className="e1" key={e.l[0]}>
          <div className="row">
            <span className="chip bad">السطر {e.l[0]}</span>
            <span className="sp" />
            <button type="button" className="btn s" onClick={() => set(l.filter((_, i) => i !== k))}>
              <Ic n="x" /> إزالة
            </button>
          </div>
          <label>
            التصحيح (اتركه فاضي إذا السطر ينحذف)
            <textarea
              {...AUTO}
              className="mono"
              dir="ltr"
              rows={Math.min(4, e.f.split("\n").length)}
              style={{ minHeight: 48 }}
              value={e.f}
              onChange={(x) => set(put(l, k, { ...e, f: x.target.value }))}
            />
          </label>
          <label>
            توضيح هذا الخطأ (اختياري)
            <input
              value={e.ex ?? ""}
              onChange={(x) => set(put(l, k, { ...e, ex: x.target.value }))}
              dir="auto"
              maxLength={1000}
            />
          </label>
          <label>
            أسطر ثانية تنقبل لنفس الخطأ (اختياري)
            <input
              value={e.l.slice(1).join(" ")}
              inputMode="numeric"
              dir="ltr"
              placeholder="5 9"
              style={{ width: 140 }}
              onChange={(x) =>
                set(
                  put(l, k, {
                    ...e,
                    l: [e.l[0], ...x.target.value.split(/\D+/).filter(Boolean).map(Number).slice(0, 7)],
                  }),
                )
              }
            />
          </label>
        </div>
      ))}
    </fieldset>
  );
}

/* ---------- التشابتر والأهمية والمصدر ---------- */
function About({
  v,
  set,
  chapters,
  sources,
}: {
  v: EQ;
  set: (x: Partial<EQ>) => void;
  chapters: { n: number; t: string }[];
  sources: string[];
}) {
  const [s, setS] = useState(""),
    list = v.sources ?? [],
    add = () => {
      const x = s.trim();
      if (x && !list.includes(x))
        set({ sources: [...list, x], ...(/final|فاينل/i.test(x) && { inFinal: true }) });
      setS("");
    };
  return (
    <fieldset className="svq">
      <legend>مكانه في البنك</legend>
      <div className="grid g2" style={{ gap: 12 }}>
        <label>
          التشابتر
          <select
            value={v.chapter ?? ""}
            onChange={(e) => set({ chapter: e.target.value === "" ? null : +e.target.value })}
          >
            <option value="">بدون تشابتر، للاختبارات الكاملة بس</option>
            {chapters.map((c) => (
              <option key={c.n} value={c.n}>
                {c.t ? `Chapter ${c.n}: ${c.t}` : `Chapter ${c.n}`}
              </option>
            ))}
          </select>
        </label>
        <div>
          <span style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>الأهمية</span>
          <div className="row" style={{ gap: 6 }}>
            {LEVEL_KEYS.map((k) => (
              <button
                type="button"
                key={k}
                className="btn pick"
                data-dirty="1"
                aria-pressed={v.level === k}
                onClick={() => set({ level: k })}
              >
                {LEVELS[k].label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>الصعوبة</span>
          <div className="row" style={{ gap: 6 }}>
            {DIFF_KEYS.map((k) => (
              <button
                type="button"
                key={k}
                className="btn pick"
                data-dirty="1"
                aria-pressed={v.diff === k}
                onClick={() => set({ diff: k })}
              >
                {DIFFS[k].label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div style={{ marginTop: 12 }}>
        <span style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>
          من وين السؤال (اختياري، يشوفه الطالب)
        </span>
        {list.length > 0 && (
          <div className="row" style={{ gap: 6, marginBottom: 8 }}>
            {list.map((x) => (
              <span key={x} className="chip pri" style={{ paddingInlineEnd: 2, whiteSpace: "normal" }}>
                <Bd>{x}</Bd>
                <button
                  type="button"
                  className="chx"
                  onClick={() => set({ sources: list.filter((y) => y !== x) })}
                  aria-label={`إزالة ${x}`}
                >
                  <Ic n="x" />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="row" style={{ flexWrap: "nowrap" }}>
          <input
            value={s}
            onChange={(e) => setS(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            list="qsrcs"
            dir="auto"
            maxLength={120}
            placeholder="Final Exam - 1st Semester 2022"
            aria-label="مصدر السؤال"
          />
          <button type="button" className="btn" onClick={add}>
            أضف
          </button>
        </div>
        <datalist id="qsrcs">
          {sources.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <Switch on={!!v.inFinal} set={(inFinal) => set({ inFinal })} label="جاء في الفاينل" /> جاء في الفاينل
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <Switch on={v.live !== false} set={(live) => set({ live })} label="ظاهر للطلاب" /> ظاهر للطلاب
      </div>
    </fieldset>
  );
}

/* ---------- النافذة ---------- */
export type Home =
  | { itemId: string }
  | { courseId: string; chapters: { n: number; t: string }[]; sources: string[]; after?: string };
export function QuestionEditor({
  q,
  home,
  lessons,
  assets,
  java,
  onClose,
  onSaved,
}: {
  q: EQ;
  home: Home;
  lessons: { id: string; title: string }[];
  assets: AssetLite[];
  /** خدمة Java مربوطة */
  java: boolean;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const bank = "courseId" in home;
  const [v, setV] = useState<EQ>(() =>
      q.type === "error" && !q.x.errs
        ? {
            ...q,
            x: { ...q.x, errs: q.errorLine ? [{ l: [q.errorLine], f: q.accepted[0] ?? "", p: {} }] : [] },
          }
        : q.x.errs
          ? {
              ...q,
              x: {
                ...q.x,
                errs: q.x.errs.map((e) =>
                  e.f === "احذف السطر" && e.p[e.l[0]] === null ? { ...e, f: "" } : e,
                ),
              },
            }
          : q,
    ),
    [tried, setTried] = useState<{ ok: boolean; note: string; ro?: string } | null>(null),
    [more, setMore] = useState(!!(q.hint || q.lessonIds.length)),
    { busy, run } = useAct(),
    test = useAct();
  const set = (x: Partial<EQ>) => setV((o) => ({ ...o, ...x })),
    setX = (x: Partial<QExtra>) => setV((o) => ({ ...o, x: { ...o.x, ...x } })),
    img = v.x.img ?? {},
    area = useRef<HTMLTextAreaElement>(null),
    gaps = v.type === "complete" ? blanksOf(v.code) : 0,
    choice = v.type === "mcq" || v.type === "multi",
    right = v.x.right ?? [],
    manual = v.type === "code" || v.type === "essay",
    hasPic = !!img.q?.length;
  /** يحوّل النص المحدد إلى فراغ، ويحط النص نفسه كإجابة لهذا الفراغ */
  const gap = () => {
    const t = area.current;
    if (!t) return;
    const [a, b] = [t.selectionStart, t.selectionEnd],
      sel = v.code.slice(a, b);
    if (!sel.trim()) return toast("حدد الكلمة الناقصة داخل الكود أول", true);
    if (sel.includes(BLANK) || sel.includes("\n")) return toast("حدد جزء من سطر واحد وما فيه فراغ", true);
    const k = blanksOf(v.code.slice(0, a));
    set({
      code: v.code.slice(0, a) + BLANK + v.code.slice(b),
      accepted: [...v.accepted.slice(0, k), sel.trim(), ...v.accepted.slice(k)],
    });
    t.focus();
  };
  const drop = (i: number) => {
    const at = (k: number) => (k > i ? k - 1 : k);
    set({
      options: v.options.filter((_, k) => k !== i),
      correctIndex: v.correctIndex === i ? 0 : at(v.correctIndex),
      x: {
        ...v.x,
        right: right.filter((k) => k !== i).map(at),
        img: { ...img, o: v.options.map((_, k) => img.o?.[k] ?? null).filter((_, k) => k !== i) },
      },
    });
  };
  const body = () => {
    const {
      id: _i,
      points: _p,
      bankId: _b,
      chapter: _c,
      level: _l,
      diff: _d,
      sources: _s,
      inFinal: _f,
      live: _v,
      x,
      ...f
    } = v;
    return {
      ...f,
      x: {
        img: x.img,
        right: x.right,
        errs: v.type === "error" ? x.errs?.map(({ l, f, ex }) => ({ l, f, ex })) : undefined,
        exp: x.exp,
        bw: x.bw?.slice(0, gaps),
        rub: x.rub,
        test: x.test,
        show: x.show,
      },
    };
  };
  const save = async () => {
    const about = {
      chapter: v.chapter ?? null,
      level: v.level,
      diff: v.diff,
      sources: v.sources,
      inFinal: v.inFinal,
      live: v.live,
    };
    const r = await run((): Promise<{ note: string; ok: boolean; copies?: number }> =>
      bank
        ? call("bankQSave", { ...body(), ...about, id: v.id, courseId: home.courseId, after: home.after })
        : call("questionSave", { ...body(), id: v.id, itemId: home.itemId, points: v.points }),
    );
    if (!r) return;
    if (r.ok)
      toast(
        r.copies
          ? `انحفظ، وتعدّل معه في ${r.copies === 1 ? "كويز واحد" : `${r.copies} كويزات`}`
          : "انحفظ السؤال",
      );
    else toast(`انحفظ، بس انتبه: ${r.note.split("\n")[0]}`, true);
    onSaved?.();
    onClose();
  };
  const tryIt = async () => {
    const r = await test.run(() => call("codeTry", body()), undefined, false);
    if (!r) return;
    setTried(r);
    if (v.type === "output" && r.ok && r.ro !== undefined && !v.accepted[0]?.trim())
      set({ accepted: [r.ro, ...v.accepted.slice(1)] });
  };
  return (
    <Modal
      wide
      title={`${v.id ? "تعديل" : bank && home.after ? "جزء جديد من نفس السؤال" : "إضافة"} · ${QKIND[kindOf(v)]}`}
      onClose={onClose}
    >
      <form
        className="form bk"
        data-new={v.id ? undefined : "1"}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        onPaste={(e) => {
          // لصق لقطة شاشة على طول في نص السؤال
          const f = [...e.clipboardData.files].filter((x) => x.type.startsWith("image/"));
          if (!f.length) return;
          e.preventDefault();
          void upPic(f[0]).then(
            (i) =>
              setV((o) => ({
                ...o,
                x: { ...o.x, img: { ...o.x.img, q: [...(o.x.img?.q ?? []), i].slice(0, 4) } },
              })),
            (x) => toast((x as Error).message, true),
          );
        }}
      >
        {!bank && v.bankId && (
          <div className="alert info sm" style={{ display: "block" }}>
            هذا السؤال من البنك. تعديله هنا يعدّله في البنك وفي كل كويز مستخدمه.
          </div>
        )}
        <div>
          <label>
            {v.look === "scn" ? "السيناريو والسؤال" : "نص السؤال"}
            <textarea
              value={v.prompt}
              onChange={(e) => set({ prompt: e.target.value })}
              rows={v.look === "scn" ? 5 : 3}
              dir="auto"
              placeholder={hasPic ? "اختياري، لأن فيه صورة" : "اكتبه هنا، أو ارفع صورته، أو الاثنين"}
            />
            <span className="xs mut">اكتب الكود داخل النص بين علامتي ` مثل `extends`.</span>
          </label>
          <PicsEdit ids={img.q ?? []} set={(q) => setX({ img: { ...img, q } })} label="صورة للسؤال" />
        </div>
        {!bank && v.type === "code" && (
          <MediaPicker
            kind="pdf"
            label="ملف السؤال PDF (اختياري)"
            value={v.fileMediaId}
            onChange={(fileMediaId) => set({ fileMediaId })}
            assets={assets}
          />
        )}
        {v.look !== "tf" || v.code ? (
          <label>
            {v.type === "code"
              ? "كود مع السؤال (اختياري)"
              : `الكود${choice || v.type === "essay" || (v.type === "output" && hasPic) ? " (اختياري)" : ""}`}
            <textarea
              {...AUTO}
              ref={area}
              className="mono"
              dir="ltr"
              value={v.code}
              onChange={(e) => {
                set({ code: e.target.value });
                setTried(null);
              }}
              rows={choice || v.type === "essay" ? 3 : 9}
              style={{ whiteSpace: "pre", overflowX: "auto" }}
            />
          </label>
        ) : null}
        {v.type === "code" && v.code.trim() && (
          <div className="row">
            <Switch
              on={!!v.x.show}
              set={(on) => setX({ show: on ? 1 : undefined })}
              label="الكود معطى للقراءة"
            />
            <span>
              الكود معطى للقراءة
              <small className="mut" style={{ display: "block" }}>
                {v.x.show ? "الطالب يكتب حله في مربع فاضي" : "الطالب يكمل على نفس الكود"}
              </small>
            </span>
          </div>
        )}

        {v.type === "error" && <Errs code={v.code} l={v.x.errs ?? []} set={(errs) => setX({ errs })} />}

        {v.type === "complete" && (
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
                    <div key={i} style={{ marginBottom: 14 }}>
                      <label>
                        الفراغ {i + 1}
                        <textarea
                          {...AUTO}
                          className="mono"
                          dir="ltr"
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
                      <input
                        value={v.x.bw?.[i] ?? ""}
                        onChange={(e) =>
                          setX({
                            bw: Array.from({ length: gaps }, (_, k) =>
                              k === i ? e.target.value : (v.x.bw?.[k] ?? ""),
                            ),
                          })
                        }
                        dir="auto"
                        maxLength={500}
                        placeholder="توضيح هذا الفراغ (اختياري)"
                        aria-label={`توضيح الفراغ ${i + 1}`}
                        style={{ marginTop: 6 }}
                      />
                    </div>
                  ))}
                  <p className="xs mut" style={{ margin: 0 }}>
                    إذا فيه أكثر من إجابة صحيحة لنفس الفراغ، اكتب كل وحدة في سطر. المسافات ما تأثر
                    {java && "، والإجابات الثانية اللي تشتغل على Java تنحسب صح لحالها"}.
                  </p>
                </fieldset>
              </>
            )}
            <label>
              المخرج المطلوب (اختياري، يشوفه الطالب مع السؤال)
              <textarea
                {...AUTO}
                className="mono"
                dir="ltr"
                rows={2}
                value={v.x.exp ?? ""}
                onChange={(e) => setX({ exp: e.target.value })}
              />
            </label>
          </>
        )}

        {choice && (
          <fieldset className="svq">
            <legend>{v.type === "multi" ? "الخيارات (حدد كل الصحيحة)" : "الخيارات (حدد الصحيح)"}</legend>
            {v.options.map((o, i) => (
              <div key={i} style={{ marginBottom: 10 }}>
                <div className="row" style={{ flexWrap: "nowrap" }}>
                  <input
                    type={v.type === "multi" ? "checkbox" : "radio"}
                    name="right"
                    checked={v.type === "multi" ? right.includes(i) : v.correctIndex === i}
                    onChange={() =>
                      v.type === "multi"
                        ? setX({ right: right.includes(i) ? right.filter((k) => k !== i) : [...right, i] })
                        : set({ correctIndex: i })
                    }
                    aria-label={`الخيار ${i + 1} صحيح`}
                    style={{ width: 24, height: 24, minHeight: 0, flex: "none" }}
                  />
                  <input
                    value={o}
                    onChange={(e) => set({ options: put(v.options, i, e.target.value) })}
                    required={!img.o?.[i]}
                    dir="auto"
                    aria-label={`الخيار ${i + 1}`}
                    placeholder={img.o?.[i] ? "اختياري، لأن فيه صورة" : `الخيار ${i + 1}`}
                  />
                  {v.options.length > 2 && (
                    <button
                      type="button"
                      className="btn icon"
                      onClick={() => drop(i)}
                      aria-label="إزالة الخيار"
                    >
                      <Ic n="x" />
                    </button>
                  )}
                </div>
                {v.look !== "tf" && (
                  <PicsEdit
                    max={1}
                    label="صورة للخيار"
                    ids={img.o?.[i] ? [img.o[i]!] : []}
                    set={(l) =>
                      setX({
                        img: {
                          ...img,
                          o: v.options.map((_, k) => (k === i ? (l[0] ?? null) : (img.o?.[k] ?? null))),
                        },
                      })
                    }
                  />
                )}
              </div>
            ))}
            {v.options.length < 8 && v.look !== "tf" && (
              <button type="button" className="btn" onClick={() => set({ options: [...v.options, ""] })}>
                <Ic n="plus" /> خيار
              </button>
            )}
          </fieldset>
        )}

        {v.type === "output" && (
          <fieldset className="svq">
            <legend>المخرج الصحيح</legend>
            {v.accepted.map((a, i) => (
              <div
                className="row"
                key={i}
                style={{ flexWrap: "nowrap", marginBottom: 8, alignItems: "flex-start" }}
              >
                <textarea
                  {...AUTO}
                  className="mono"
                  dir="ltr"
                  rows={Math.min(8, Math.max(3, a.split("\n").length))}
                  value={a}
                  onChange={(e) => set({ accepted: put(v.accepted, i, e.target.value) })}
                  required={!i}
                  aria-label={`المخرج ${i + 1}`}
                  placeholder={!i && java ? "اكتبه، أو اضغط «شغّله على Java» ويطلع هنا" : ""}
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
            <button type="button" className="btn s" onClick={() => set({ accepted: [...v.accepted, ""] })}>
              <Ic n="plus" /> مخرج ثاني مقبول
            </button>
          </fieldset>
        )}

        {v.type === "code" && (
          <>
            <label>
              الحل النموذجي (يظهر للطالب بعد ما يحل)
              <textarea
                {...AUTO}
                className="mono"
                dir="ltr"
                value={v.accepted[0] ?? ""}
                onChange={(e) => {
                  set({ accepted: e.target.value ? [e.target.value] : [] });
                  setTried(null);
                }}
                rows={8}
                style={{ whiteSpace: "pre", overflowX: "auto" }}
              />
            </label>
            {java && (
              <label>
                كلاس يجرب الحل (اختياري)
                <textarea
                  {...AUTO}
                  className="mono"
                  dir="ltr"
                  value={v.x.test ?? ""}
                  onChange={(e) => {
                    setX({ test: e.target.value });
                    setTried(null);
                  }}
                  rows={5}
                  placeholder={
                    "class Test {\n  public static void main(String[] args) {\n    System.out.println(new Circle(2).area());\n  }\n}"
                  }
                  style={{ whiteSpace: "pre", overflowX: "auto" }}
                />
                <span className="xs mut">
                  نشغّله مع كود الطالب ومع حلك النموذجي. إذا طلع نفس المخرج تنحسب الإجابة صح، بدون ما تصحح
                  بنفسك.
                  {v.x.jt && " هذا السؤال له تصحيح جاهز، ويبقى إذا ما غيرت الحل أو النقاط."}
                </span>
              </label>
            )}
            <label>
              نقاط التصحيح (اختياري، كل نقطة في سطر)
              <textarea
                dir="auto"
                value={(v.x.rub ?? []).join("\n")}
                onChange={(e) => setX({ rub: e.target.value ? e.target.value.split("\n") : undefined })}
                rows={3}
                placeholder={"class Circle extends Shape\nيستدعي super في الكونستركتر"}
              />
            </label>
            <label>
              طريقة الإجابة في الكويز
              <select
                value={v.answerMode}
                onChange={(e) => set({ answerMode: e.target.value as EQ["answerMode"] })}
              >
                {Object.entries(ANSWER_MODE).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {v.type === "essay" && (
          <label>
            الإجابة النموذجية (اختيارية)
            <textarea
              dir="auto"
              value={v.accepted[0] ?? ""}
              onChange={(e) => set({ accepted: e.target.value ? [e.target.value] : [] })}
              rows={4}
              maxLength={5000}
            />
          </label>
        )}

        {java && ["output", "error", "complete", "code"].includes(v.type) && (
          <div>
            <button
              type="button"
              className={`btn soft ${test.busy ? "busy" : ""}`}
              disabled={v.type === "code" ? !v.accepted[0]?.trim() : !v.code.trim()}
              onClick={() => void tryIt()}
            >
              <Ic n="play" /> {v.type === "output" ? "شغّله على Java" : "جرّب السؤال على Java"}
            </button>
            {tried && (
              <div
                className={`alert ${tried.ok ? "ok" : "bad"} sm`}
                style={{ display: "block", marginTop: 10 }}
                role="status"
              >
                {tried.note.replace(/`/g, "")}
                {tried.ro !== undefined && (
                  <pre className="ans" dir="ltr" style={{ marginBottom: 0 }}>
                    {tried.ro || "(ما طبع شيء)"}
                  </pre>
                )}
                {v.type === "output" && tried.ro !== undefined && tried.ro !== v.accepted[0] && (
                  <button
                    type="button"
                    className="btn s"
                    style={{ marginTop: 8 }}
                    onClick={() => set({ accepted: put(v.accepted, 0, tried.ro!) })}
                  >
                    حطه كإجابة صحيحة
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {["output", "error", "complete"].includes(v.type) && (
          <div className="row">
            <Switch on={v.caseSensitive} set={(x) => set({ caseSensitive: x })} label="حساسية الأحرف" />{" "}
            الأحرف الكبيرة والصغيرة تفرق
          </div>
        )}
        <div>
          <label>
            التوضيح (يطلع للطالب بعد ما يجاوب)
            <textarea
              value={v.explanation}
              onChange={(e) => set({ explanation: e.target.value })}
              rows={3}
              dir="auto"
            />
          </label>
          <PicsEdit ids={img.ex ?? []} set={(ex) => setX({ img: { ...img, ex } })} label="صورة للتوضيح" />
        </div>
        {!bank && (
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
        )}
        {bank && <About v={v} set={set} chapters={home.chapters} sources={home.sources} />}
        {more ? (
          <>
            {!manual && (
              <label>
                تلميح يساعده بدون ما يعطيه الجواب (يطلع في البنك إذا طلبه، وفي تدريب الكويزات لما يغلط)
                <textarea
                  value={v.hint}
                  onChange={(e) => set({ hint: e.target.value })}
                  rows={2}
                  dir="auto"
                />
              </label>
            )}
            <LessonPick list={lessons} on={v.lessonIds} set={(lessonIds) => set({ lessonIds })} />
          </>
        ) : (
          <div>
            <button type="button" className="btn s" onClick={() => setMore(true)}>
              <Ic n="plus" /> تلميح ودروس تشرح الفكرة
            </button>
          </div>
        )}
        <div className="row sticky-act">
          <button className={`btn pri ${busy ? "busy" : ""}`}>حفظ السؤال</button>
          <button type="button" className="btn" onClick={onClose}>
            إلغاء
          </button>
        </div>
      </form>
    </Modal>
  );
}
