"use client";
import Link from "next/link";
import { cheer } from "./cheer";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { AnswerValue, DrillState } from "@/db/schema";
import { clock, minutesN, questionsN } from "@/lib/fmt";
import { manual } from "@/lib/grade";
import { shortTitle } from "@/lib/labels";
import { CodeBlanks } from "./blanks";
import { call, toast, useAct } from "./client";
import { Numbered } from "./code";
import { Head, QInput, Rich, toQuiz, type PubQ } from "./quiz";
import { ErrSols, Pics } from "./qx";
import { Slide } from "./slide";
import { Bd, Ic } from "./ui";

type Wrong = { tries: number; near: string; hint: string; lessons: { id: string; title: string }[] };
type Shown = {
  correctIndex: number;
  errorLine: number;
  accepted: string[];
  explanation: string;
  right?: number[];
  errs?: { l: number; f: string; ex: string }[];
  exImg?: string[];
};

type View = {
  v?: AnswerValue;
  bad: number[];
  good?: boolean;
  exp?: string;
  wrong?: Wrong | null;
  sol?: Shown | null;
};
const EMPTY: View = { bad: [] };
/** آخر تقدّم في هذي الجلسة: المتصفح ممكن يرجّع نسخة قديمة من الصفحة، فما نعتمد عليها وحدها */
const LIVE = new Map<string, DrillState>();

export function DrillAgain({ itemId }: { itemId: string }) {
  const { busy, run } = useAct(),
    r = useRouter();
  return (
    <button
      type="button"
      className={`btn soft ${busy ? "busy" : ""}`}
      onClick={() =>
        void run(async () => {
          await call("drillReset", { itemId });
          LIVE.clear();
          try {
            sessionStorage.removeItem(`dt${itemId}`);
          } catch {
            /* بدون تخزين */
          }
          r.refresh();
          toQuiz();
        })
      }
    >
      <Ic n="undo" /> أعد الأسئلة
    </button>
  );
}

/** إجابة الطالب الصحيحة لما يرجع لسؤال محلول */
const solved = (q: PubQ, x: Shown): AnswerValue | undefined => {
  const a = x.accepted.map((l) => l.split("\n")[0]);
  return q.type === "mcq"
    ? x.correctIndex
    : q.type === "multi"
      ? { picks: x.right ?? [] }
      : x.errs
        ? { lines: x.errs.map((e) => e.l), fixes: Object.fromEntries(x.errs.map((e) => [e.l, e.f])) }
        : q.type === "complete"
          ? { blanks: a }
          : q.type === "error"
            ? { line: x.errorLine, fix: x.accepted[0] ?? "" }
            : x.accepted[0];
};

type Props = { itemId: string; uid: string; qs: PubQ[]; state: DrillState };
/** يختار طريقة العرض (سؤال بسؤال أو كلها تحت بعض)، ومع المؤقت إذا المدرس شغّله */
export function DrillRun({ minutes, oneByOne, ...p }: Props & { minutes: number | null; oneByOne: boolean }) {
  const k = `dt${p.itemId}`,
    [t0, setT0] = useState<number | null | undefined>(minutes ? undefined : null);
  useEffect(() => {
    if (minutes) {
      let v = 0;
      try {
        v = Number(sessionStorage.getItem(k));
      } catch {
        /* بدون تخزين */
      }
      setT0(v || null);
    }
  }, [minutes, k]);
  if (minutes && !t0)
    return (
      <div className="card qstart" style={{ opacity: t0 === undefined ? 0 : 1 }}>
        <h2 style={{ margin: 0 }}>
          {questionsN(p.qs.length)} في {minutesN(minutes)}
        </h2>
        <p className="mut" style={{ margin: 0, maxWidth: "36ch" }}>
          المؤقت للتدريب بس: إذا خلص تقدر تكمل. وإذا غلطت يطلع لك تلميح وتحاول مرة ثانية.
        </p>
        <button
          type="button"
          className="btn pri big"
          onClick={() => {
            const n = Date.now();
            try {
              sessionStorage.setItem(k, String(n));
            } catch {
              /* بدون تخزين */
            }
            setT0(n);
            toQuiz();
          }}
        >
          <Ic n="play" /> ابدأ التدريب
        </button>
      </div>
    );
  return (
    <>
      {minutes && t0 && <DrillClock end={t0 + minutes * 60e3} />}
      {oneByOne ? <Drill {...p} /> : <DrillAll {...p} />}
    </>
  );
}
function DrillClock({ end }: { end: number }) {
  const [s, set] = useState(() => Math.ceil((end - Date.now()) / 1000));
  useEffect(() => {
    const t = setInterval(() => set(Math.ceil((end - Date.now()) / 1000)), 1000);
    return () => clearInterval(t);
  }, [end]);
  return (
    <div className="qbar">
      <span className="sm">{s > 0 ? "وقت التدريب" : "خلص الوقت، كمّل براحتك"}</span>
      <span className="sp" />
      <span className="qclock" role="timer" aria-label="الوقت المتبقي">
        <Ic n="timer" />
        <bdi className="mono" dir="ltr">
          {clock(Math.max(0, s))}
        </bdi>
      </span>
    </div>
  );
}
/** كل الأسئلة تحت بعض، وكل سؤال يتصحح لحاله */
function DrillAll(p: Props) {
  const r = useRouter(),
    key = p.uid + p.itemId,
    left = () => {
      const l = { ...p.state, ...LIVE.get(key) };
      return p.qs.filter((q) => !l[q.id]?.d).length;
    },
    [n, setN] = useState(left);
  return (
    <>
      {p.qs.map((q, i) => (
        <Drill key={q.id} {...p} qs={[q]} no={i + 1} onDone={() => setN(left())} />
      ))}
      <button
        type="button"
        className="btn pri big"
        style={{ width: "100%" }}
        disabled={n > 0}
        onClick={() => {
          cheer(p.itemId);
          r.refresh();
          toQuiz();
        }}
      >
        {n ? `باقي ${questionsN(n)}` : "شوف الملخص"}
      </button>
    </>
  );
}
export function Drill({ itemId, uid, qs, state, no, onDone }: Props & { no?: number; onDone?: () => void }) {
  const r = useRouter(),
    key = uid + itemId,
    [st, setSt] = useState<DrillState>(() => ({ ...state, ...LIVE.get(key) }));
  const [at, setAt] = useState(() =>
      Math.max(
        0,
        qs.findIndex((q) => !st[q.id]?.d),
      ),
    ),
    [views, setViews] = useState<Record<string, View>>({});
  const [busy, setBusy] = useState(false),
    [shake, setShake] = useState(0);
  const q = qs[at],
    view = views[q.id] ?? EMPTY,
    { v, bad, good, exp, wrong, sol } = view,
    s = st[q.id],
    done = !!s?.d,
    tries = s?.n ?? 0,
    lock = busy || done;
  const left = qs.filter((x) => !st[x.id]?.d).length,
    last = at === qs.length - 1;
  const put = (id: string, o: Partial<View>) =>
    setViews((l) => ({ ...l, [id]: { ...(l[id] ?? EMPTY), ...o } }));
  const mark = (id: string, x: DrillState[string]) => {
    const n = { ...st, ...LIVE.get(key), [id]: x };
    LIVE.set(key, n);
    setSt(n);
    if (x.d) onDone?.();
  };
  /** بعد الإجابة نقرّب أزرار التنقل فوق الشريط السفلي */
  const near = () =>
    !no &&
    setTimeout(
      () =>
        document.querySelector(".dnav")?.scrollIntoView({
          block: "nearest",
          behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth",
        }),
      80,
    );
  const go = (k: number) => setAt(k);
  const forward = () =>
    !last
      ? go(at + 1)
      : left
        ? go(qs.findIndex((x) => !st[x.id]?.d))
        : (cheer(itemId), r.refresh(), toQuiz());

  // كل الأسئلة محلولة والصفحة قديمة: نجيب الملخص
  useEffect(() => {
    if (!no && qs.every((x) => st[x.id]?.d)) r.refresh();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // رجع لسؤال حلّه قبل ما يفتح الصفحة: نعرض له جوابه
  const need = done && !views[q.id];
  useEffect(() => {
    if (!need) return;
    let on = true;
    call("drillShow", { itemId, questionId: q.id }).then(
      (x) => on && put(q.id, s.d === "ok" ? { v: solved(q, x), good: true, exp: x.explanation } : { sol: x }),
      (e) => toast((e as Error).message, true),
    );
    return () => {
      on = false;
    };
  }, [need, q.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const check = async (value: AnswerValue | undefined) => {
    if (lock) return;
    setBusy(true);
    try {
      const x = await call("drillCheck", { itemId, questionId: q.id, value: value ?? null });
      if (x.correct) {
        put(q.id, { good: true, exp: x.explanation, wrong: null });
        mark(q.id, { n: tries, d: "ok" });
      } else {
        put(q.id, { wrong: x, bad: typeof value === "number" ? [...bad, value] : bad });
        setShake((k) => k + 1);
        mark(q.id, { n: x.tries });
      }
      near();
    } catch (e) {
      toast((e as Error).message, true);
      put(q.id, { v: q.type === "mcq" ? undefined : value });
    } finally {
      setBusy(false);
    }
  };
  const show = async () => {
    setBusy(true);
    try {
      const x = await call("drillShow", { itemId, questionId: q.id });
      put(q.id, { sol: x, wrong: null });
      mark(q.id, { n: tries, d: manual(q.type) ? "self" : "shown" });
      near();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  const mcq = q.type === "mcq";
  return (
    <>
      {!no && (
        <div className="dbar">
          <span className="dseg" aria-hidden="true">
            {qs.map((x, k) => {
              const s = st[x.id];
              return (
                <i
                  key={x.id}
                  className={`${s?.d ? (s.d === "ok" && !s.n ? "ok" : "mid") : k === at ? "on" : ""} ${k === at ? "at" : ""}`}
                />
              );
            })}
          </span>
          <span className="sm">
            {at + 1} من {qs.length}
          </span>
        </div>
      )}
      <div className="card q bk">
        <Slide k={at}>
          <div key={q.id}>
            <Head q={q} n={no} />
            <div
              key={mcq ? "o" : shake}
              className={!mcq && shake && wrong ? "shake" : ""}
              inert={!mcq && lock ? true : undefined}
            >
              <QInput
                q={q}
                value={v}
                scope="d"
                off={(k) => lock || bad.includes(k)}
                set={(x) => {
                  put(q.id, { v: x });
                  if (mcq) void check(x);
                }}
                cls={(k) =>
                  q.type === "multi"
                    ? (
                        sol?.right ?? (good && typeof v === "object" && v && "picks" in v ? v.picks : [])
                      ).includes(k)
                      ? "right"
                      : ""
                    : sol
                      ? k === sol.correctIndex
                        ? "right"
                        : bad.includes(k)
                          ? "wrong"
                          : ""
                      : good && v === k
                        ? "right"
                        : bad.includes(k)
                          ? `wrong ${v === k && !good ? "shake" : ""}`
                          : ""
                }
              />
            </div>
            <div aria-live="polite">
              {good && (
                <>
                  <p className="dgood">
                    <Ic n="check" /> صح!
                  </p>
                  {exp && (
                    <p style={{ margin: "8px 0 0", whiteSpace: "pre-wrap" }}>
                      <Rich>{exp}</Rich>
                    </p>
                  )}
                </>
              )}
              {wrong && (
                <div className="dhint" key={shake}>
                  <b>مو هذي. جرّب مرة ثانية.</b>
                  {wrong.near && <p>{wrong.near}</p>}
                  {wrong.hint && (
                    <p>
                      <Rich>{wrong.hint}</Rich>
                    </p>
                  )}
                  {wrong.lessons.length > 0 && (
                    <p>
                      انشرحت في:{" "}
                      {wrong.lessons.map((l, i) => (
                        <span key={l.id}>
                          {i > 0 && "، "}
                          <Link href={`/lesson/${l.id}`}>
                            <Bd>{shortTitle(l.title)}</Bd>
                          </Link>
                        </span>
                      ))}
                    </p>
                  )}
                </div>
              )}
              {sol && (
                <div className="dsol">
                  {q.type === "complete" ? (
                    <CodeBlanks
                      code={q.code}
                      values={sol.accepted.map((a) => a.split("\n")[0])}
                      marks={sol.accepted.map(() => true)}
                    />
                  ) : q.type === "essay" ? (
                    sol.accepted[0] ? (
                      <>
                        <b>الإجابة النموذجية</b>
                        <p className="essay">
                          <Rich>{sol.accepted[0]}</Rich>
                        </p>
                      </>
                    ) : (
                      <p className="mut" style={{ margin: 0 }}>
                        المدرّس ما أضاف إجابة نموذجية لهذا السؤال.
                      </p>
                    )
                  ) : q.type === "code" ? (
                    sol.accepted[0] ? (
                      <>
                        <b>الحل النموذجي</b>
                        <Numbered code={sol.accepted[0]} />
                      </>
                    ) : (
                      <p className="mut" style={{ margin: 0 }}>
                        المدرّس ما أضاف حل نموذجي لهذا السؤال.
                      </p>
                    )
                  ) : sol.errs ? (
                    <ErrSols list={sol.errs} />
                  ) : (
                    !mcq &&
                    q.type !== "multi" && (
                      <>
                        <b>الحل{q.type === "error" && ` (السطر ${sol.errorLine})`}</b>
                        <pre className="ans good" dir="ltr">
                          {sol.accepted[0]}
                        </pre>
                      </>
                    )
                  )}
                  {sol.explanation && (
                    <p style={{ whiteSpace: "pre-wrap" }}>
                      <Rich>{sol.explanation}</Rich>
                    </p>
                  )}
                  <Pics ids={sol.exImg} />
                </div>
              )}
            </div>
            {!done && (!mcq || tries >= 2) && (
              <div className="row" style={{ marginTop: 14 }}>
                {manual(q.type) ? (
                  <button
                    type="button"
                    className={`btn soft ${busy ? "busy" : ""}`}
                    onClick={() => void show()}
                  >
                    {q.type === "essay" ? "قارن بالإجابة" : "قارن بالحل"}
                  </button>
                ) : (
                  !mcq && (
                    <button
                      type="button"
                      className={`btn soft ${busy ? "busy" : ""}`}
                      onClick={() => void check(v)}
                    >
                      تحقق
                    </button>
                  )
                )}
                {!manual(q.type) && tries >= 2 && (
                  <button type="button" className="btn" onClick={() => void show()}>
                    ورني الحل
                  </button>
                )}
              </div>
            )}
            {!no && (
              <div className="dnav">
                <button type="button" className="btn" disabled={!at || busy} onClick={() => go(at - 1)}>
                  السؤال السابق
                </button>
                <button type="button" className="btn pri" disabled={!done || busy} onClick={forward}>
                  {!last ? "السؤال التالي" : left > (done ? 0 : 1) ? "كمّل الباقي" : "شوف الملخص"}
                </button>
              </div>
            )}
          </div>
        </Slide>
      </div>
    </>
  );
}
