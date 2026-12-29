"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AnswerValue } from "@/db/schema";
import type { RunItem } from "@/lib/bank";
import type { Pool } from "@/lib/bank-types";
import { emptyA, full, type Reveal } from "@/lib/bank-q";
import { clock, count, minutesN, questionsN } from "@/lib/fmt";
import { DIFF_KEYS, DIFFS, QKIND, QKINDS, type Diff, type QKind } from "@/lib/labels";
import { Ask, Bulb, Code, Shown, toneOf } from "./bank-show";
import { call, Modal, Switch, toast } from "./client";
import { intoView } from "./tabs";
import { QInput } from "./quiz";
import { Slide } from "./slide";
import { Rich } from "./qx";
import { Bd, Ic } from "./ui";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const r2 = (x: number) => Math.round(x * 100) / 100;

/* ---------- قبل البداية ---------- */
export type From = "all" | "top" | "final";
export type SetupProps = {
  courseId: string;
  slug: string;
  open: { title: string; answered: boolean } | null;
} & (
  | {
      mode: "ch" | "mix" | "scn";
      pool: Pool;
      chapters: { n: number; title: string; locked: boolean }[];
      ch?: number;
      /** جاي من خطة المذاكرة: المصدر والعدد جاهزين */
      from?: From;
      n?: number;
      minutes: Record<QKind, number>;
    }
  | { mode: "exam"; examId: string; n: number; suggest: number }
);
/** جاهز من البداية: التشابترات والعدد قدامه، والباقي داخل «خيارات أكثر» */
export function BankSetup(p: SetupProps) {
  const r = useRouter(),
    exam = p.mode === "exam",
    pool = exam ? [] : p.pool,
    open = exam ? [] : p.chapters.filter((c) => !c.locked).map((c) => c.n);
  const [chs, setChs] = useState<number[]>(!exam && p.ch !== undefined ? [p.ch] : open),
    /** فاضي = كل الأنواع */
    [only, setOnly] = useState<QKind[]>([]),
    [from, setFrom] = useState<From>((!exam && p.from) || "all"),
    [diffs, setDiffs] = useState<Diff[]>([]),
    [n, setN] = useState((!exam && p.n) || 20),
    [all, setAll] = useState(p.mode === "ch" && !p.n),
    [timed, setTimed] = useState(false),
    [mins, setMins] = useState(0),
    [busy, setBusy] = useState(false),
    [sure, setSure] = useState(false);
  const inCh = pool.filter((x) => chs.includes(x.ch) && (p.mode !== "scn" || x.kind === "scn")),
    has = (f: From) => inCh.filter((x) => f === "all" || (f === "top" ? x.top : x.fin)),
    sum = (l: Pool) => l.reduce((a, x) => a + x.n, 0),
    bySrc = has(from),
    src = diffs.length ? bySrc.filter((x) => diffs.includes(x.diff)) : bySrc,
    kinds = QKINDS.filter((k) => pool.some((x) => x.kind === k)),
    use = only.length ? src.filter((x) => only.includes(x.kind)) : src,
    max = sum(use),
    take = exam ? p.n : all ? max : Math.min(n, max);
  const guess = exam
      ? p.suggest
      : max
        ? Math.max(
            5,
            Math.round(((use.reduce((a, x) => a + p.minutes[x.kind] * x.n, 0) / max) * take) / 5) * 5,
          )
        : 5,
    time = mins || guess;
  const every = chs.length === open.length;
  /** كلها مختارة وضغط واحد: يبي هذا بس. وإذا شال آخر واحد ترجع كلها */
  const pick = (c: number) => {
    const l = every ? [c] : chs.includes(c) ? chs.filter((x) => x !== c) : [...chs, c];
    setChs(l.length ? l : open);
  };
  const picked =
    [
      from === "top" && "المهم جدًا",
      from === "final" && "أسئلة الفاينل",
      ...diffs.map((d) => DIFFS[d].label),
      timed && minutesN(time),
    ]
      .filter(Boolean)
      .join("، ") || (exam || p.mode === "scn" ? "المؤقت" : "المصدر، الصعوبة، المؤقت");
  const clockBox = (
    <fieldset>
      <legend>المؤقت</legend>
      <div className="bksw">
        <span className="sp">
          <b>حل بمؤقت</b>
          <small>{timed ? "إذا خلص الوقت تطلع لك النتيجة" : "بدون وقت، خذ راحتك"}</small>
        </span>
        <Switch on={timed} set={setTimed} label="حل بمؤقت" />
      </div>
      {timed && (
        <div className="bknum" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="btn icon"
            onClick={() => setMins(Math.max(5, time - 5))}
            aria-label="وقت أقل"
          >
            −
          </button>
          <output aria-live="polite" className="w">
            {minutesN(time)}
          </output>
          <button
            type="button"
            className="btn icon"
            onClick={() => setMins(Math.min(300, time + 5))}
            aria-label="وقت أكثر"
          >
            +
          </button>
        </div>
      )}
    </fieldset>
  );
  const go = async () => {
    setBusy(true);
    try {
      const minutes = timed ? Math.min(300, time) : null;
      const x = exam
        ? await call("bankExamStart", { examId: p.examId, minutes })
        : await call("bankStart", {
            courseId: p.courseId,
            mode: p.mode,
            chs,
            kinds: only.length ? only : kinds,
            from,
            diffs,
            n: take,
            minutes,
          });
      r.push(`/exams/${p.slug}/run/${x.id}`);
    } catch (e) {
      toast((e as Error).message, true);
      setBusy(false);
    }
  };
  return (
    <form
      className="bksetup"
      onSubmit={(e) => {
        e.preventDefault();
        if (p.open?.answered) setSure(true);
        else void go();
      }}
    >
      {!exam && p.mode !== "ch" && p.chapters.length > 1 && (
        <fieldset>
          <legend>التشابترز</legend>
          <div className="bkchs" role="group" aria-label="التشابترز">
            <button type="button" aria-pressed={every} onClick={() => setChs(open)}>
              الكل
            </button>
            {p.chapters.map((c) => (
              <button
                type="button"
                key={c.n}
                disabled={c.locked}
                aria-pressed={!every && chs.includes(c.n)}
                aria-label={`Chapter ${c.n}${c.locked ? "، للمشتركين" : ""}`}
                title={c.title}
                onClick={() => pick(c.n)}
              >
                {c.locked ? <Ic n="lock" /> : c.n}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {!exam && p.mode !== "scn" && (
        <fieldset>
          <legend>نوع الأسئلة</legend>
          <div className="bkchs wide" role="group" aria-label="نوع الأسئلة">
            <button type="button" aria-pressed={!only.length} onClick={() => setOnly([])}>
              الكل
            </button>
            {kinds.map((k) => {
              const c = sum(src.filter((x) => x.kind === k)),
                on = only.includes(k);
              return (
                <button
                  type="button"
                  key={k}
                  disabled={!c && !on}
                  aria-pressed={on}
                  onClick={() => {
                    const l = on ? only.filter((x) => x !== k) : [...only, k];
                    setOnly(l.length === kinds.length ? [] : l);
                  }}
                >
                  {QKIND[k]} <small>{c}</small>
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      {!exam && (
        <fieldset>
          <legend>عدد الأسئلة</legend>
          <div className="bknum">
            <button
              type="button"
              className="btn icon"
              disabled={take <= Math.min(5, max)}
              onClick={() => {
                setAll(false);
                setN(Math.max(5, (Math.ceil(take / 5) - 1) * 5));
              }}
              aria-label="أسئلة أقل"
            >
              −
            </button>
            <output aria-live="polite">{take}</output>
            <button
              type="button"
              className="btn icon"
              disabled={take >= max}
              onClick={() => {
                setAll(false);
                setN((Math.floor(take / 5) + 1) * 5);
              }}
              aria-label="أسئلة أكثر"
            >
              +
            </button>
            <button
              type="button"
              className="btn pick"
              aria-pressed={max > 0 && take === max}
              onClick={() => setAll(true)}
            >
              الكل ({max})
            </button>
          </div>
        </fieldset>
      )}
      {exam ? (
        clockBox
      ) : (
        <details className="bkmore">
          <summary>
            <b>خيارات أكثر</b>
            <small className="sp">{picked}</small>
            <span className="chev">
              <Ic n="chev" />
            </span>
          </summary>
          <div>
            {!exam && p.mode !== "scn" && (
              <fieldset>
                <legend>مصدر الأسئلة</legend>
                <div className="bkseg" role="radiogroup" aria-label="مصدر الأسئلة">
                  {(
                    [
                      ["all", "كل الأسئلة"],
                      ["top", "المهم جدًا"],
                      ["final", "أسئلة الفاينل"],
                    ] as const
                  )
                    .filter(([k]) => k === "all" || sum(has(k)))
                    .map(([k, t]) => (
                      <button
                        type="button"
                        role="radio"
                        aria-checked={from === k}
                        key={k}
                        onClick={() => setFrom(k)}
                      >
                        {t} <b>{sum(has(k))}</b>
                      </button>
                    ))}
                </div>
              </fieldset>
            )}
            {!exam && p.mode !== "scn" && (
              <fieldset>
                <legend>الصعوبة</legend>
                <div className="bkseg" role="group" aria-label="الصعوبة">
                  <button type="button" aria-pressed={!diffs.length} onClick={() => setDiffs([])}>
                    الكل <b>{sum(bySrc)}</b>
                  </button>
                  {DIFF_KEYS.map((k) => {
                    const c = sum(bySrc.filter((x) => x.diff === k)),
                      on = diffs.includes(k);
                    return (
                      <button
                        type="button"
                        key={k}
                        aria-pressed={on}
                        disabled={!c && !on}
                        onClick={() => {
                          const l = on ? diffs.filter((x) => x !== k) : [...diffs, k];
                          setDiffs(l.length === DIFF_KEYS.length ? [] : l);
                        }}
                      >
                        {DIFFS[k].label} <b>{c}</b>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}
            {clockBox}
          </div>
        </details>
      )}
      <div className="bkgo">
        <b className="sp">{take ? questionsN(take) : "ما فيه أسئلة بهذي الخيارات"}</b>
        <button className={`btn pri big ${busy ? "busy" : ""}`} disabled={!take}>
          ابدأ
        </button>
      </div>
      {sure && (
        <Modal title="تبدأ اختبار جديد؟" onClose={() => setSure(false)}>
          <p>
            عندك «<Bd>{p.open!.title}</Bd>» ما خلصته، وإجاباته بتنمسح.
          </p>
          <div className="row">
            <button
              type="button"
              className="btn pri"
              onClick={() => {
                setSure(false);
                void go();
              }}
            >
              ابدأ الجديد
            </button>
            <button type="button" className="btn" onClick={() => setSure(false)}>
              رجوع
            </button>
          </div>
        </Modal>
      )}
    </form>
  );
}
/** زر يبدأ مراجعة الأخطاء على طول */
export function BankGo({
  slug,
  name,
  input,
  cls = "btn pri",
  children,
  warn,
}: {
  slug: string;
  name: "bankStart" | "bankRetry" | "mistakeStart";
  input: object;
  cls?: string;
  children: ReactNode;
  /** عنده اختبار مفتوح بتنمسح إجاباته */
  warn?: string;
}) {
  const r = useRouter(),
    [busy, setBusy] = useState(false),
    [sure, setSure] = useState(false);
  const go = async () => {
    setSure(false);
    setBusy(true);
    try {
      const x = await call(name, input);
      r.push(`/exams/${slug}/run/${x.id}`);
    } catch (e) {
      toast((e as Error).message, true);
      setBusy(false);
    }
  };
  return (
    <>
      <button
        type="button"
        className={`${cls} ${busy ? "busy" : ""}`}
        onClick={() => (warn ? setSure(true) : void go())}
      >
        {children}
      </button>
      {sure && (
        <Modal title="تبدأ اختبار جديد؟" onClose={() => setSure(false)}>
          <p>
            عندك «<Bd>{warn!}</Bd>» ما خلصته، وإجاباته بتنمسح.
          </p>
          <div className="row">
            <button type="button" className="btn pri" onClick={() => void go()}>
              ابدأ الجديد
            </button>
            <button type="button" className="btn" onClick={() => setSure(false)}>
              رجوع
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ---------- الحل ---------- */
/** شاف تنبيه الحفظ من قبل؟ */
const kept1 = () => {
  try {
    const was = localStorage.getItem("bank-kept");
    localStorage.setItem("bank-kept", "1");
    return !!was;
  } catch {
    return false;
  }
};
/** يحفظ السؤال عشان يرجع له وقت المراجعة */
function Keep({ x }: { x: RunItem }) {
  const [on, setOn] = useState(x.saved);
  return (
    <button
      type="button"
      className={`bkkeep ${on ? "on" : ""}`}
      aria-pressed={on}
      aria-label="احفظ السؤال للمراجعة"
      title="احفظ السؤال للمراجعة"
      onClick={async () => {
        const v = !on;
        setOn(v);
        x.saved = v; // يبقى إذا تنقل بين الأسئلة ورجع
        try {
          await call("bankKeep", { id: x.q.id, on: v });
          // النجمة تكفي بعد أول مرة، والتنبيه يغطي زر الجواب
          if (v && !kept1()) toast("انحفظ السؤال، تلقاه في بنك الاختبارات عند «للمراجعة»");
        } catch (e) {
          setOn(!v);
          x.saved = !v;
          toast((e as Error).message, true);
        }
      }}
    >
      <Ic n="star" />
    </button>
  );
}
/** التلميح يطلع بضغطة، قبل ما يشوف الجواب */
function Hint({ t }: { t: string }) {
  const [on, setOn] = useState(false);
  return on ? (
    <div className="bkhint" role="status">
      <Bulb />
      <span>
        <Rich>{t}</Rich>
      </span>
    </div>
  ) : (
    <button type="button" className="btn s bkhintb" onClick={() => setOn(true)}>
      <Bulb /> أعطني تلميح
    </button>
  );
}
const Head = ({ x, exam }: { x: RunItem; exam: boolean }) => (
  <div className="bkhead">
    <div className="row" style={{ gap: 6, flex: 1 }}>
      <span className="chip pri">{QKIND[x.q.kind]}</span>
      {exam ? (
        <span className="chip">
          {x.pts === 1
            ? "درجة"
            : x.pts === 2
              ? "درجتين"
              : `${x.pts} ${x.pts % 1 || x.pts > 10 ? "درجة" : "درجات"}`}
        </span>
      ) : (
        x.chapter !== null && (
          <span className="chip">
            <bdi dir="ltr">Chapter {x.chapter}</bdi>
          </span>
        )
      )}
      {x.top && <span className="chip warn">مهم جدًا</span>}
      {!exam && x.gn > 1 && (
        <span className="chip">
          جزء {x.gi} من {x.gn}
        </span>
      )}
      {!exam && x.diff !== "mid" && (
        <span className={`chip ${DIFFS[x.diff].cls}`}>{DIFFS[x.diff].label}</span>
      )}
    </div>
    <Keep key={x.q.id} x={x} />
  </div>
);
const Srcs = ({ l }: { l: string[] }) =>
  l.length > 0 && (
    <div className="srcs">
      {l.map((s) => (
        <bdi key={s} className={/final|فاينل/i.test(s) ? "fin" : ""}>
          {s}
        </bdi>
      ))}
    </div>
  );
const Prev = ({ l }: { l: string[] }) =>
  l.length > 0 && (
    <details className="prev">
      <summary>
        <Ic n="layers" /> <span>الأجزاء اللي قبله، محلولة</span>
      </summary>
      {l.map((c, k) => (
        <Code key={k} code={c} />
      ))}
    </details>
  );
/** إجابات ما وصلت الخادم للحين، على جهاز الطالب بس */
const KEY = (id: string) => `bank:${id}`;
const kept = (id: string): Record<string, AnswerValue> => {
  try {
    return JSON.parse(localStorage.getItem(KEY(id)) ?? "{}") as Record<string, AnswerValue>;
  } catch {
    return {};
  }
};
const keep = (id: string, v: Record<string, AnswerValue> | null) => {
  try {
    if (v && Object.keys(v).length) localStorage.setItem(KEY(id), JSON.stringify(v));
    else localStorage.removeItem(KEY(id));
  } catch {
    /* بدون تخزين */
  }
};
/** قبل ما يجاوب، الخطأ المعدّل بس بدون تحديد سطر ما يعتبر إجابة */
const usesJava = (x: RunItem) => ["code", "complete", "error"].includes(x.q.type);

export function BankRun({
  id,
  slug,
  title,
  secs,
  items,
  ans: first,
  at: from,
  leftMs,
  back,
  course,
}: {
  id: string;
  slug: string;
  title: string;
  secs: string[];
  items: RunItem[];
  ans: Record<string, AnswerValue>;
  at: number;
  leftMs: number | null;
  back: string;
  /** شرح التشابتر في صفحة المادة، أو المادة نفسها */
  course: { href: string; label: string };
}) {
  const r = useRouter(),
    exam = secs.length > 1,
    [ans, setAns] = useState(first),
    [res, setRes] = useState<Record<number, Reveal>>(() =>
      Object.fromEntries(items.flatMap((x) => (x.r ? [[x.i, x.r]] : []))),
    ),
    [k, setK] = useState(() =>
      Math.max(
        0,
        items.findIndex((x) => x.i === from),
      ),
    ),
    [dir, setDir] = useState(0),
    [busy, setBusy] = useState(false),
    [ending, setEnding] = useState(false),
    /** السؤال اللي انكشف جوابه الحين: يهتز الغلط مرة وحدة، مو كل ما رجع له */
    [fresh, setFresh] = useState(-1),
    [leave, setLeave] = useState(false),
    [ask, setAsk] = useState<"end" | "time" | null>(null),
    [left, setLeft] = useState(leftMs === null ? null : Math.ceil(leftMs / 1000));
  const x = items[k],
    i = x.i,
    shown = res[i],
    ref = useRef(ans),
    dirty = useRef<Record<string, AnswerValue>>({}),
    timer = useRef(0),
    over = useRef(false),
    nav = useRef<HTMLElement>(null),
    box = useRef<HTMLDivElement>(null);
  const push = async (at: number, last = false) => {
    const d = dirty.current;
    dirty.current = {};
    try {
      await call("bankSave", { id, at, ans: d }, last);
      if (!over.current) keep(id, dirty.current);
    } catch {
      dirty.current = { ...d, ...dirty.current };
    }
  };
  const set = (v: AnswerValue) => {
    if (busy || shown) return;
    ref.current = { ...ref.current, [i]: v };
    setAns(ref.current);
    dirty.current[i] = v;
    keep(id, dirty.current);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void push(i), 700);
  };
  const finish = async () => {
    if (over.current) return;
    over.current = true;
    clearTimeout(timer.current);
    setEnding(true);
    try {
      await call("bankFinish", { id, ans: dirty.current });
      keep(id, null);
      r.refresh();
      scrollTo(0, 0);
    } catch (e) {
      over.current = false;
      setEnding(false);
      toast((e as Error).message, true);
    }
  };
  const fin = useRef(finish);
  fin.current = finish;
  useEffect(() => {
    // إجابات من جلسة انقطعت قبل ما توصل الخادم
    const l = Object.entries(kept(id)).filter(([n]) => items.some((x) => String(x.i) === n && !x.r));
    if (l.length) {
      dirty.current = Object.fromEntries(l);
      ref.current = { ...ref.current, ...dirty.current };
      setAns(ref.current);
      void push(from);
    }
    const off = () =>
      document.visibilityState === "hidden" && Object.keys(dirty.current).length && void push(from, true);
    document.addEventListener("visibilitychange", off);
    return () => document.removeEventListener("visibilitychange", off);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (leftMs === null || left === null) return;
    const end = Date.now() + left * 1000,
      t = setInterval(() => {
        const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        setLeft(s);
        if (s) return;
        clearInterval(t);
        setAsk(null);
        toast("انتهى الوقت، وهذي نتيجتك");
        void fin.current();
      }, 500);
    return () => clearInterval(t);
  }, [left === null]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    intoView(nav.current?.querySelector<HTMLElement>(".on"), !!dir);
  }, [k]); // eslint-disable-line react-hooks/exhaustive-deps

  // طلع من الحل بأي طريقة: صفحات البنك المحفوظة في المتصفح تتحدث وتعرض له «كمّل»
  useEffect(
    () => () => {
      r.refresh();
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const go = (n: number) => {
    if (n === k || busy) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    setDir(n - k);
    setFresh(-1);
    setK(n);
    void push(items[n].i);
  };
  /** نرفع نتيجة الإجابة لمكان واضح إذا طلعت تحت الشاشة */
  const see = () =>
    requestAnimationFrame(() => {
      const v = box.current?.querySelector(".vd");
      if (!v) return;
      const b = v.getBoundingClientRect();
      if (b.top > innerHeight - 220 || b.top < 130)
        scrollTo({ top: scrollY + b.top - 150, behavior: calm() ? "auto" : "smooth" });
    });
  const check = async () => {
    if (busy || shown) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    setBusy(true);
    clearTimeout(timer.current);
    try {
      const v = ref.current[i] ?? null,
        o = await call("bankCheck", { id, i, value: v });
      delete dirty.current[i];
      setRes((l) => ({ ...l, [i]: o.r }));
      setFresh(i);
      if (toneOf(o.r) === "b" && !calm()) navigator.vibrate?.(60); // أندرويد بس، آيفون ما يدعمه
      see();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  const again = async () => {
    try {
      await call("bankAgain", { id, i });
      setRes(({ [i]: _x, ...l }) => l);
      if (x.q.type === "mcq" || x.q.type === "multi") {
        const { [i]: _y, ...l } = ref.current;
        ref.current = l;
        setAns(l);
      }
      scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" });
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const mark = async (v: { me?: Record<string, boolean>; rub?: number[] }) => {
    try {
      const o = await call("bankMark", { id, i, ...v });
      setRes((l) => ({ ...l, [i]: o.r }));
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const blank = items.filter((x) => emptyA(x.q.type, ans[x.i])).length,
    t = shown && toneOf(shown),
    last = k === items.length - 1;
  return (
    <div className="bkr bk">
      <div className="rt">
        <div className="wrap">
          <div className="rb">
            <button type="button" className="btn icon" onClick={() => setLeave(true)} aria-label="اطلع">
              <Ic n="x" />
            </button>
            <div className="sp">
              <b>
                <Bd>{title}</Bd>
              </b>
              <span className="mut sm">
                {left === null && "السؤال "}
                {k + 1} من {items.length}
              </span>
            </div>
            {left !== null && (
              <button
                type="button"
                className={`qclock ${left <= 300 ? "low" : ""}`}
                onClick={() => setAsk("time")}
                aria-label="المؤقت"
              >
                <bdi className="mono" dir="ltr" role="timer">
                  {clock(left)}
                </bdi>
              </button>
            )}
            <Theme />
            <button
              type="button"
              className="btn soft"
              onClick={() => (blank ? setAsk("end") : void finish())}
            >
              تسليم
            </button>
          </div>
          <nav className="rnav" aria-label="الأسئلة" ref={nav}>
            {items.map((y, n) => {
              const v = res[y.i];
              return (
                <button
                  type="button"
                  key={y.i}
                  className={`${n === k ? "on" : ""} ${v ? toneOf(v) : emptyA(y.q.type, ans[y.i]) ? "" : "ok"} ${n && y.sec !== items[n - 1].sec ? "sep" : ""}`}
                  aria-label={`السؤال ${n + 1}`}
                  aria-current={n === k ? "step" : undefined}
                  onClick={() => go(n)}
                >
                  {n + 1}
                </button>
              );
            })}
          </nav>
        </div>
      </div>
      <div className="wrap rq" ref={box}>
        <div className={`card q ${shown ? "shown" : ""} ${shown && fresh === i ? "fresh" : ""}`}>
          <Slide k={k} home>
            {secs[x.sec] && <div className="rsec">{secs[x.sec]}</div>}
            <Head x={x} exam={exam} />
            <Ask q={x.q} />
            <Prev l={x.prev} />
            {shown ? (
              <Shown q={x.q} a={ans[i]} r={shown} again={() => void again()} mark={(v) => void mark(v)} />
            ) : (
              <div inert={busy}>
                {x.q.code &&
                  !["complete", "error"].includes(x.q.type) &&
                  (x.q.type !== "code" || x.q.show) && <Code code={x.q.code} />}
                <QInput q={x.q} value={ans[i]} set={set} scope="b" />
                {x.hint && <Hint t={x.hint} />}
              </div>
            )}
            <Srcs l={x.sources} />
          </Slide>
        </div>
      </div>
      <div className="rbb">
        <div className="wrap">
          <button
            type="button"
            className="btn"
            disabled={!k}
            onClick={() => go(k - 1)}
            aria-label="السؤال السابق"
          >
            <Ic n="prev" />
          </button>
          <button
            type="button"
            className={`btn ${shown ? `vr ${t} ${fresh === i ? "fresh" : ""}` : "pri"}`}
            disabled={!!shown || busy}
            onClick={() => void check()}
          >
            {busy ? (
              <>
                <i className="bkspin" /> {usesJava(x) ? "نجربه على Java" : "لحظة"}
              </>
            ) : shown ? (
              t === "g" ? (
                <>
                  <Ic n="check" /> صح
                </>
              ) : t === "b" ? (
                <>
                  <Ic n="x" /> {shown.empty ? "بدون جواب" : "غلط"}
                </>
              ) : shown.g.p ? (
                "صحّح بنفسك"
              ) : (
                "جزء منها صح"
              )
            ) : (
              "شوف الجواب"
            )}
          </button>
          <button
            type="button"
            className={`btn ${shown ? "pri" : ""}`}
            onClick={() => (last ? (blank ? setAsk("end") : void finish()) : go(k + 1))}
          >
            {last ? (
              "تسليم"
            ) : (
              <>
                التالي <Ic n="next" />
              </>
            )}
          </button>
        </div>
      </div>
      {ending && (
        <div className="rload" role="status">
          <div>
            <i className="bkspin" />
            <b>نصحح إجاباتك…</b>
          </div>
        </div>
      )}
      {leave && (
        <Modal title="وين تبي تروح؟" onClose={() => setLeave(false)}>
          <p>
            إجاباتك محفوظة، وتكمل من نفس السؤال متى ما رجعت.
            {left !== null && " المؤقت يكمل وأنت برا."}
          </p>
          <div className="bkleave">
            <Link className="btn pri" href={course.href}>
              <Ic n="play" /> <Bd>{course.label}</Bd>
            </Link>
            <Link className="btn" href={back}>
              <Ic n={back === "/mistakes" ? "repeat" : "exam"} />{" "}
              {back === "/mistakes" ? "أخطائي" : "بنك الاختبارات"}
            </Link>
            <button type="button" className="btn" onClick={() => setLeave(false)}>
              كمّل الحل
            </button>
          </div>
        </Modal>
      )}
      {ask === "end" && (
        <Modal title="تسلّم الاختبار؟" onClose={() => setAsk(null)}>
          <p>باقي {questionsN(blank)} بدون جواب، وبتنحسب غلط.</p>
          <div className="row">
            <button
              type="button"
              className="btn pri"
              onClick={() => {
                setAsk(null);
                void finish();
              }}
            >
              تسليم
            </button>
            <button type="button" className="btn" onClick={() => setAsk(null)}>
              كمّل الحل
            </button>
          </div>
        </Modal>
      )}
      {ask === "time" && (
        <Modal title="توقف المؤقت؟" onClose={() => setAsk(null)}>
          <p>تكمل نفس الاختبار بدون وقت.</p>
          <div className="row">
            <button
              type="button"
              className="btn pri"
              onClick={() => {
                setAsk(null);
                call("bankNoTimer", { id }).then(
                  () => setLeft(null),
                  (e) => toast((e as Error).message, true),
                );
              }}
            >
              وقّفه
            </button>
            <button type="button" className="btn" onClick={() => setAsk(null)}>
              خله
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
/** الفاتح والداكن من شاشة السؤال، لأن شريط الموقع مخفي فيها */
function Theme() {
  return (
    <button
      type="button"
      className="btn icon th"
      aria-label="الوضع الفاتح والداكن"
      onClick={() => {
        const d = document.documentElement,
          dark =
            d.dataset.theme === "dark" ||
            (!d.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches),
          to = dark ? "light" : "dark";
        d.dataset.theme = to;
        document.cookie = `theme=${to};path=/;max-age=31536000;samesite=lax`;
      }}
    >
      <span className="sn">
        <Ic n="sun" />
      </span>
      <span className="mn">
        <Ic n="moon" />
      </span>
    </button>
  );
}

/* ---------- النتيجة ---------- */
export function BankResult({
  id,
  slug,
  title,
  secs,
  items: first,
  ans,
  minutes,
  back,
  course,
}: {
  id: string;
  slug: string;
  title: string;
  secs: string[];
  items: RunItem[];
  ans: Record<string, AnswerValue>;
  minutes: number;
  back: string;
  course: { href: string; label: string };
}) {
  const [res, setRes] = useState(() => Object.fromEntries(first.map((x) => [x.i, x.r!]))),
    exam = secs.length > 1,
    s = (x: RunItem) => res[x.i].g.s;
  const got = r2(first.reduce((n, x) => n + s(x) * x.pts, 0)),
    all = r2(first.reduce((n, x) => n + x.pts, 0)),
    p = all ? (got / all) * 100 : 0,
    right = first.filter((x) => full(s(x))).length,
    self = first.filter((x) => res[x.i].g.p > 0).length;
  const bars = useMemo(
    () =>
      exam
        ? secs.map((t, k) => ({ t, l: first.filter((x) => x.sec === k) }))
        : QKINDS.map((k) => ({ t: QKIND[k] as string, l: first.filter((x) => x.q.kind === k) })).filter(
            (b) => b.l.length,
          ),
    [exam, secs, first],
  );
  const mark = async (i: number, v: object) => {
    try {
      const o = await call("bankMark", { id, i, ...v });
      setRes((l) => ({ ...l, [i]: o.r }));
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  return (
    <div className="bk bkres wrap">
      <h1 style={{ fontSize: 24, margin: "0 0 14px" }}>
        <Bd>{title}</Bd>
      </h1>
      <div className="card">
        <div className="row" style={{ gap: 18 }}>
          <span className={`bkring ${p >= 75 ? "" : p >= 50 ? "w" : "l"}`} style={{ ["--p" as string]: p }}>
            {exam ? (
              <span>
                {Math.round(got * 10) / 10}
                <small>/ {all}</small>
              </span>
            ) : (
              `${Math.round(p)}%`
            )}
          </span>
          <div>
            <h2 style={{ margin: 0 }}>
              {exam ? `${Math.round(got * 10) / 10} من ${all}` : `${right} من ${first.length} صح`}
            </h2>
            {minutes <= 600 && (
              <p className="mut" style={{ margin: "4px 0 0" }}>
                أخذت {minutesN(minutes)}
              </p>
            )}
          </div>
        </div>
        <div className="bkbars">
          {bars.map((b, k) => {
            const a = r2(b.l.reduce((n, x) => n + s(x) * x.pts, 0)),
              m = r2(b.l.reduce((n, x) => n + x.pts, 0));
            return (
              <div key={k}>
                <div className="row sm">
                  <span className="sp">
                    <Bd>{b.t}</Bd>
                  </span>
                  <bdi dir="ltr">
                    {a} / {m}
                  </bdi>
                </div>
                <span className="prog">
                  <i style={{ width: `${m ? (a / m) * 100 : 0}%` }} />
                </span>
              </div>
            );
          })}
        </div>
        {self > 0 && (
          <p className="bknote">
            {self === 1
              ? "باقي جواب واحد تقارنه بنفسك. افتح السؤال اللي عليه «صحّحها»."
              : `باقي ${count(self, "", "جوابين", "إجابات", "إجابة")} تقارنها بنفسك. افتح الأسئلة اللي عليها «صحّحها».`}
          </p>
        )}
      </div>
      <div className="row" style={{ margin: "16px 0 28px" }}>
        {right < first.length && (
          <BankGo slug={slug} name="bankRetry" input={{ id }}>
            <Ic n="undo" /> أعد اللي غلطت فيها
          </BankGo>
        )}
        <Link className="btn" href={back}>
          {back === "/mistakes" ? "رجوع لأخطائي" : "رجوع للبنك"}
        </Link>
        <Link className="btn" href={course.href}>
          <Bd>{course.label}</Bd>
        </Link>
      </div>
      <h2 style={{ fontSize: 20 }}>مراجعة الأسئلة</h2>
      {first.map((x, n) => (
        <Review
          key={x.i}
          n={n + 1}
          x={x}
          exam={exam}
          a={ans[x.i]}
          r={res[x.i]}
          mark={(v) => void mark(x.i, v)}
        />
      ))}
    </div>
  );
}
function Review({
  n,
  x,
  a,
  r,
  mark,
  exam,
}: {
  n: number;
  x: RunItem;
  a: AnswerValue | undefined;
  r: Reveal;
  exam: boolean;
  mark: (v: object) => void;
}) {
  const [o, setO] = useState(false),
    load = () => setO(true); // المحتوى يجهز قبل ما يبدأ الفتح، عشان الحركة تعرف طوله من أول مرة
  return (
    <details className="card bkrv" onToggle={(e) => e.currentTarget.open && load()}>
      <summary onPointerDown={load} onKeyDown={load}>
        <i className={`dot ${toneOf(r)}`} />
        <b>{n}</b>
        <span className="q1" dir="auto">
          {(x.q.prompt || QKIND[x.q.kind]).split("\n")[0].replace(/`/g, "")}
        </span>
        {r.g.p > 0 && <span className="chip warn">صحّحها</span>}
        <span className="chev">
          <Ic n="chev" />
        </span>
      </summary>
      {o && (
        <div>
          <Head x={x} exam={exam} />
          <Ask q={x.q} />
          <Prev l={x.prev} />
          <Shown q={x.q} a={a} r={r} mark={mark} />
          <Srcs l={x.sources} />
        </div>
      )}
    </details>
  );
}
