"use client";
import Link from "next/link";
import { cheer } from "./cheer";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AnswerValue } from "@/db/schema";
import { clock, marks, questionsN } from "@/lib/fmt";
import { isBlank } from "@/lib/grade";
import type { Fig, Imgs } from "@/lib/bank-types";
import { blanksOf, QKIND, shortTitle, type QKind, type QType } from "@/lib/labels";
import { call, Modal, toast, useAct } from "./client";
import { CodeBlanks } from "./blanks";
import { CodeInput } from "./code-input";
import { Numbered } from "./code";
import { FileButton } from "./pdf";
import { FigView, LinePick, MultiPick, OptBody, Pics, Prompt, Rich } from "./qx";
import { Slide } from "./slide";
import { Bd, Ic } from "./ui";

export type PubQ = {
  id: string;
  type: QType;
  kind: QKind;
  img?: Imgs;
  fig?: Fig;
  /** المخرج المطلوب، ينعرض مع السؤال */
  exp?: string;
  /** كم خطأ في «صحّح الخطأ» لما يختار الأسطر بنفسه */
  nErr?: number;
  show?: 1;
  wide?: number[];
  /** self: في البنك، الطالب يقارن بنفسه وما فيه مدرس يصحح */
  auto?: boolean | "self";
  prompt: string;
  code: string;
  options: string[];
  caseSensitive: boolean;
  points: number;
  answerMode: "text" | "file" | "both";
  file?: { itemId: string; mediaId: string } | null;
};
export { Rich };

export function QInput({
  q,
  value,
  set,
  scope,
  cls,
  off,
}: {
  cls?: (k: number) => string;
  off?: (k: number) => boolean;
  q: PubQ;
  value: AnswerValue | undefined;
  set: (v: AnswerValue) => void;
  scope: string;
}) {
  if (q.type === "mcq")
    return (
      <div role="radiogroup" aria-label="الخيارات">
        {q.options.map((o, k) => (
          <label key={k} className={`opt ${cls?.(k) ?? ""}`}>
            <input
              type="radio"
              name={scope + q.id}
              checked={value === k}
              disabled={off?.(k)}
              onChange={() => set(k)}
            />
            <OptBody text={o} pic={q.img?.o?.[k]} />
          </label>
        ))}
      </div>
    );
  if (q.type === "multi")
    return <MultiPick options={q.options} img={q.img} value={value} set={set} cls={cls} off={off} />;
  if (q.type === "error" && q.nErr) return <LinePick code={q.code} n={q.nErr} value={value} set={set} />;
  if (q.type === "code")
    return (
      <CodeInput start={q.show ? "" : q.code} mode={q.answerMode} value={value} set={set} auto={q.auto} />
    );
  if (q.type === "essay")
    return (
      <label className="qlab">
        <span>
          {q.auto === "self"
            ? "اكتب إجابتك بأسلوبك، وبعدها قارنها بالنموذجية."
            : "اكتب إجابتك بأسلوبك. يصححها المدرّس."}
        </span>
        <textarea
          className="qessay"
          dir="auto"
          rows={6}
          maxLength={5000}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => set(e.target.value)}
        />
      </label>
    );
  if (q.type === "output")
    return (
      <label className="qlab">
        <span>
          اكتب المخرج مثل ما يطبعه البرنامج بالضبط{q.caseSensitive && " (الأحرف الكبيرة والصغيرة تفرق)"}
        </span>
        <textarea
          className="qtext mono"
          dir="ltr"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          rows={3}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => set(e.target.value)}
        />
      </label>
    );
  if (q.type === "complete") {
    const n = blanksOf(q.code),
      l = Array.from({ length: n }, (_, k) =>
        typeof value === "object" && value && "blanks" in value ? (value.blanks[k] ?? "") : "",
      );
    return (
      <>
        <p className="xs mut" style={{ margin: "8px 0 0" }}>
          اكتب الناقص داخل كل فراغ{q.caseSensitive && " (الأحرف الكبيرة والصغيرة تفرق)"}
        </p>
        <CodeBlanks
          code={q.code}
          values={l}
          wide={q.wide}
          set={(k, x) => set({ blanks: l.map((y, j) => (j === k ? x : y)) })}
        />
      </>
    );
  }
  const v = typeof value === "object" && value && "line" in value ? value : { line: 0, fix: "" };
  return (
    <div className="qerr">
      <label className="qlab">
        رقم السطر
        <input
          type="number"
          inputMode="numeric"
          min={1}
          dir="ltr"
          value={v.line || ""}
          onChange={(e) => set({ ...v, line: Math.max(0, Math.floor(+e.target.value) || 0) })}
        />
      </label>
      <label className="qlab" style={{ flex: "1 1 220px" }}>
        السطر بعد التصحيح
        <textarea
          className="qtext mono"
          dir="ltr"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          rows={2}
          value={v.fix}
          onChange={(e) => set({ ...v, fix: e.target.value })}
        />
      </label>
    </div>
  );
}
/** bare: العنوان والنوع ظاهرين فوقه من قبل */
export const Head = ({ q, n, bare }: { q: PubQ; n?: number; bare?: boolean }) => (
  <>
    {!bare && (
      <div className="row" style={{ marginBottom: 6 }}>
        <span className="chip">{QKIND[q.kind]}</span>
        {q.points > 1 && <span className="chip">{marks(q.points)}</span>}
      </div>
    )}
    {!bare && (q.prompt || n !== undefined) && <Prompt n={n}>{q.prompt}</Prompt>}
    <Pics ids={q.img?.q} />
    {q.fig && <FigView f={q.fig} />}
    {q.exp && (
      <>
        <p className="mut sm" style={{ margin: "10px 0 4px" }}>
          المخرج المطلوب
        </p>
        <pre className="ans" dir="ltr">
          {q.exp}
        </pre>
      </>
    )}
    {q.file && (
      <div style={{ marginTop: 12 }}>
        <FileButton itemId={q.file.itemId} mediaId={q.file.mediaId} label="ورقة السؤال" sub="PDF" open />
      </div>
    )}
    {q.code &&
      q.type !== "complete" &&
      !q.nErr &&
      (q.type !== "code" || q.answerMode === "file" || q.show) && <Numbered code={q.code} />}
  </>
);

/** نبقى في نفس الصفحة، ونرفع بداية الاختبار لأعلى الشاشة إذا كانت مخفية */
export const toQuiz = () =>
  setTimeout(() => {
    const e = document.getElementById("quiz");
    if (e && e.getBoundingClientRect().top < 0)
      e.scrollIntoView({
        block: "start",
        behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth",
      });
  }, 60);
export function StartQuiz({ itemId, again }: { itemId: string; again?: boolean }) {
  const { busy, run } = useAct(),
    r = useRouter();
  return (
    <button
      type="button"
      className={`btn pri big ${busy ? "busy" : ""}`}
      onClick={() =>
        void run(async () => {
          await call("quizStart", { itemId });
          r.replace(`/lesson/${itemId}`, { scroll: false });
          toQuiz();
        })
      }
    >
      <Ic n={again ? "undo" : "play"} /> {again ? "إعادة الاختبار" : "ابدأ الاختبار"}
    </button>
  );
}

/** إجابات ما وصلت الخادم للحين، على جهاز الطالب بس */
const KEY = (a: string) => `quiz:${a}`;
const kept = (a: string): Record<string, AnswerValue> => {
  try {
    return JSON.parse(localStorage.getItem(KEY(a)) ?? "{}") as Record<string, AnswerValue>;
  } catch {
    return {};
  }
};
const keep = (a: string, ids: Set<string>, all: Record<string, AnswerValue>) => {
  try {
    if (ids.size)
      localStorage.setItem(KEY(a), JSON.stringify(Object.fromEntries([...ids].map((i) => [i, all[i]]))));
    else localStorage.removeItem(KEY(a));
  } catch {
    /* بدون تخزين */
  }
};
export function RunQuiz({
  itemId,
  attemptId,
  qs,
  draft,
  leftMs,
  oneByOne,
  timed,
}: {
  timed: boolean;
  oneByOne: boolean;
  itemId: string;
  attemptId: string;
  qs: PubQ[];
  draft: Record<string, AnswerValue>;
  leftMs: number;
}) {
  const r = useRouter(),
    [a, setA] = useState(draft),
    [left, setLeft] = useState(Math.ceil(leftMs / 1000)),
    [blank, setBlank] = useState(0),
    [busy, setBusy] = useState(false),
    [at, setAt] = useState(() =>
      Math.max(
        0,
        qs.findIndex((q) => isBlank(q.type, draft[q.id])),
      ),
    );
  const ref = useRef(a),
    dirty = useRef<Set<string>>(new Set()),
    end = useRef(0),
    over = useRef(false);
  ref.current = a;
  // كل إجابة تنحفظ على الجهاز فورًا، وتنرسل للخادم بعد أقل من ثانية. لو تحدّثت الصفحة قبلها نرجع نسخة الجهاز
  const soon = useRef(0),
    stop = useRef(false);
  const set = (id: string, v: AnswerValue) => {
    dirty.current.add(id);
    ref.current = { ...ref.current, [id]: v };
    setA(ref.current);
    keep(attemptId, dirty.current, ref.current);
    clearTimeout(soon.current);
    soon.current = window.setTimeout(() => void save(), 500);
  };
  const save = async (last = false) => {
    if (!dirty.current.size) return;
    const ids = [...dirty.current];
    dirty.current.clear();
    try {
      await call(
        "quizSave",
        { attemptId, answers: Object.fromEntries(ids.map((i) => [i, ref.current[i] ?? null])) },
        last,
      );
      if (!stop.current) keep(attemptId, dirty.current, ref.current);
    } catch {
      ids.forEach((i) => dirty.current.add(i));
    }
  };
  const submit = async (force: boolean) => {
    if (over.current) return;
    setBusy(true);
    try {
      const x = await call("quizSubmit", { attemptId, answers: ref.current, force });
      if ("blank" in x && x.blank) return setBlank(x.blank);
      over.current = true;
      stop.current = true;
      clearTimeout(soon.current);
      keep(attemptId, new Set(), {});
      cheer(itemId);
      r.replace(`/lesson/${itemId}?r=${attemptId}`, { scroll: false });
      r.refresh();
      toQuiz();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  const sub = useRef(submit);
  sub.current = submit;
  useEffect(() => {
    end.current = Date.now() + leftMs;
    const mine = kept(attemptId),
      ids = Object.keys(mine).filter((i) => qs.some((q) => q.id === i));
    if (ids.length) {
      ids.forEach((i) => dirty.current.add(i));
      ref.current = { ...ref.current, ...mine };
      setA(ref.current);
      void save();
    }
    const t = !timed
      ? undefined
      : setInterval(() => {
          const s = Math.max(0, Math.ceil((end.current - Date.now()) / 1000));
          setLeft(s);
          if (!s) {
            clearInterval(t);
            toast("انتهى الوقت وتسلّمت إجاباتك");
            void sub.current(true);
          }
        }, 500);
    const s = setInterval(() => void save(), 5000),
      off = () => {
        if (document.visibilityState === "hidden") void save(true);
      };
    document.addEventListener("visibilitychange", off);
    return () => {
      clearInterval(t);
      clearInterval(s);
      document.removeEventListener("visibilitychange", off);
      void save(true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const n = qs.filter((q) => !isBlank(q.type, a[q.id])).length;
  const move = (k: number) => {
    setAt(k);
  };
  const card = (q: PubQ, i: number) => (
    <div className="card q bk" key={q.id}>
      <Head q={q} n={i + 1} />
      <QInput q={q} value={a[q.id]} set={(v) => set(q.id, v)} scope="r" />
    </div>
  );
  return (
    <>
      <div className="qbar">
        <span className="sm">
          {n} من {qs.length} مجاوب
        </span>
        <span className="sp" />
        {timed && (
          <span className={`qclock ${left <= 60 ? "low" : ""}`} role="timer" aria-label="الوقت المتبقي">
            <Ic n="timer" />
            <bdi className="mono" dir="ltr">
              {clock(left)}
            </bdi>
          </span>
        )}
      </div>
      <span className="sr" aria-live="assertive">
        {timed && left <= 60 && left > 55 ? "باقي دقيقة واحدة" : ""}
      </span>
      {oneByOne && (
        <nav className="qnav" aria-label="الأسئلة">
          {qs.map((q, i) => {
            const ok = !isBlank(q.type, a[q.id]);
            return (
              <button
                key={q.id}
                type="button"
                className={`${i === at ? "on" : ""} ${ok ? "ok" : ""}`}
                aria-current={i === at ? "step" : undefined}
                aria-label={`السؤال ${i + 1}${ok ? "، مجاوب" : ""}`}
                onClick={() => move(i)}
              >
                {i + 1}
              </button>
            );
          })}
        </nav>
      )}
      {oneByOne ? <Slide k={at}>{card(qs[at], at)}</Slide> : qs.map(card)}
      {oneByOne && (
        <div className="row" style={{ marginBottom: 14 }}>
          <button type="button" className="btn" disabled={!at} onClick={() => move(at - 1)}>
            <Ic n="prev" /> السابق
          </button>
          <span className="sp" />
          <span className="sm mut">
            {at + 1} من {qs.length}
          </span>
          <span className="sp" />
          <button
            type="button"
            className="btn soft"
            disabled={at >= qs.length - 1}
            onClick={() => move(at + 1)}
          >
            التالي <Ic n="next" />
          </button>
        </div>
      )}
      {(!oneByOne || at === qs.length - 1 || n === qs.length) && (
        <button
          type="button"
          className={`btn pri big ${busy ? "busy" : ""}`}
          style={{ width: "100%" }}
          onClick={() => void submit(false)}
        >
          تسليم الإجابات
        </button>
      )}
      <p className="sm mut" style={{ textAlign: "center", marginTop: 8 }}>
        {timed
          ? "إجاباتك تنحفظ تلقائيًا. إذا خلص الوقت تتسلّم حتى لو طلعت من الصفحة."
          : "إجاباتك تنحفظ تلقائيًا، وتقدر تطلع وترجع تكمل."}
      </p>
      {blank > 0 && (
        <Modal title="باقي أسئلة بدون إجابة" onClose={() => setBlank(0)}>
          <p>{questionsN(blank)} بدون إجابة. تبي تسلّم الحين؟</p>
          <div className="row">
            <button
              type="button"
              className="btn pri"
              onClick={() => {
                setBlank(0);
                void submit(true);
              }}
            >
              سلّم الحين
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setBlank(0);
                setAt(
                  Math.max(
                    0,
                    qs.findIndex((q) => isBlank(q.type, a[q.id])),
                  ),
                );
              }}
            >
              أكمل الحل
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

export type Lk = { id: string; title: string };
/** الدروس اللي تشرح فكرة السؤال */
export const LessonLinks = ({ list }: { list: Lk[] }) =>
  list.length > 0 && (
    <div className="llinks">
      <span className="sm mut">
        {list.length > 1 ? "الدروس اللي تشرح الفكرة:" : "الدرس اللي يشرح الفكرة:"}
      </span>
      {list.map((l) => (
        <Link key={l.id} href={`/lesson/${l.id}`}>
          <Ic n="play" /> <Bd>{shortTitle(l.title)}</Bd>
        </Link>
      ))}
    </div>
  );
/** سؤال غلط فيه: مقفل على عنوانه، ويفتحه يحله مرة ثانية */
export function MistakeCard({
  q,
  lesson,
  quiz,
  meta,
}: {
  q: PubQ;
  lesson: Lk[];
  quiz: { id: string; title: string };
  meta: string;
}) {
  const [v, setV] = useState<AnswerValue | undefined>(),
    [bad, setBad] = useState<string | null>(null),
    [need, setNeed] = useState(false),
    { busy, run } = useAct();
  return (
    <details className="card q bk mkq">
      <summary>
        <span>
          <span className="row xs mut">
            <span className="chip">{QKIND[q.kind]}</span>
            {meta}
          </span>
          <b className="mkt">
            <Rich>{q.prompt}</Rich>
          </b>
        </span>
        <span className="chev">
          <Ic n="chev" />
        </span>
      </summary>
      <div>
        <p className="xs mut" style={{ margin: 0 }}>
          من <Bd>{quiz.title}</Bd>
        </p>
        <Head q={q} bare />
        <QInput
          q={q}
          value={v}
          set={(x) => {
            setBad(null);
            setNeed(false);
            setV(x);
          }}
          scope="m"
        />
        {need && (
          <div className="alert warn sm" style={{ marginTop: 10 }} role="alert">
            جاوب السؤال أول، وبعدها اضغط «تحقق».
          </div>
        )}
        {bad !== null && (
          <div className="alert bad" style={{ marginTop: 10, display: "block" }} role="alert">
            <b>لسا غلط.</b> <Rich>{bad}</Rich>
          </div>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          <button
            type="button"
            className={`btn pri ${busy ? "busy" : ""}`}
            onClick={() => {
              if (isBlank(q.type, v)) return setNeed(true);
              void run(
                async () => {
                  const x = await call("mistakeCheck", { questionId: q.id, value: v ?? null });
                  if (!x.correct)
                    setBad(("explanation" in x && x.explanation) || "راجع الدرس وحاول مرة ثانية.");
                  return x;
                },
                (x) => (x.correct ? "صح! انشال السؤال من أخطائي" : undefined),
              );
            }}
          >
            <Ic n="check" /> تحقق
          </button>
        </div>
        <LessonLinks list={lesson} />
      </div>
    </details>
  );
}
