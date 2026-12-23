"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AnswerValue, DrillState } from "@/db/schema";
import { shortTitle } from "@/lib/labels";
import { CodeBlanks } from "./blanks";
import { call, toast, useAct } from "./client";
import { Numbered } from "./code";
import { Head, QInput, Rich, toQuiz, type PubQ } from "./quiz";
import { Bd, Ic } from "./ui";

type Wrong = { tries: number; near: string; hint: string; lesson: { id: string; title: string } | null };
type Shown = { correctIndex: number; errorLine: number; accepted: string[]; explanation: string };

export function DrillAgain({ itemId }: { itemId: string }) {
  const { busy, run } = useAct(), r = useRouter();
  return <button className={`btn soft ${busy ? "busy" : ""}`} onClick={() => void run(async () => { await call("drillReset", { itemId }); r.refresh(); toQuiz(); })}><Ic n="undo" /> أعد الأسئلة</button>;
}

export function Drill({ itemId, qs, state }: { itemId: string; qs: PubQ[]; state: DrillState }) {
  const r = useRouter(), [st, setSt] = useState(state), [at, setAt] = useState(() => Math.max(0, qs.findIndex((q) => !state[q.id]?.d)));
  const [v, setV] = useState<AnswerValue | undefined>(), [bad, setBad] = useState<number[]>([]), [good, setGood] = useState(false), [wrong, setWrong] = useState<Wrong | null>(null), [sol, setSol] = useState<Shown | null>(null);
  const [busy, setBusy] = useState(false), [shake, setShake] = useState(0), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const q = qs[at], tries = Math.max(wrong?.tries ?? 0, st[q.id]?.n ?? 0), lock = busy || good || !!sol;
  const next = (s: DrillState) => {
    const n = qs.findIndex((x) => !s[x.id]?.d);
    if (n < 0) { r.refresh(); return toQuiz(); }
    setAt(n); setV(undefined); setBad([]); setGood(false); setWrong(null); setSol(null); toQuiz();
  };
  const check = async (value: AnswerValue | undefined) => {
    if (lock) return;
    setBusy(true);
    try {
      const x = await call("drillCheck", { itemId, questionId: q.id, value: value ?? null });
      if (x.correct) {
        const s: DrillState = { ...st, [q.id]: { n: tries, d: "ok" } };
        setGood(true); setWrong(null); setSt(s); timer.current = setTimeout(() => next(s), 1100);
      } else { if (typeof value === "number") setBad((l) => [...l, value]); setWrong(x); setShake((k) => k + 1); setSt((s) => ({ ...s, [q.id]: { n: x.tries } })); }
    } catch (e) { toast((e as Error).message, true); setV(undefined); } finally { setBusy(false); }
  };
  const show = async () => {
    setBusy(true);
    try { const x = await call("drillShow", { itemId, questionId: q.id }); setSol(x); setWrong(null); setSt((s) => ({ ...s, [q.id]: { n: tries, d: q.type === "code" ? "self" : "shown" } })); } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  };
  const mcq = q.type === "mcq", left = qs.length - qs.filter((x) => st[x.id]?.d).length;
  return (
    <><div className="dbar"><span className="dseg" aria-hidden="true">{qs.map((x, k) => { const s = st[x.id]; return <i key={x.id} className={s?.d ? (s.d === "ok" && !s.n ? "ok" : "mid") : k === at ? "on" : ""} />; })}</span><span className="sm">{at + 1} من {qs.length}</span></div>
      <div className="card q" key={q.id}><Head q={q} />
        <div key={mcq ? "o" : shake} className={!mcq && shake && wrong ? "shake" : ""} inert={!mcq && lock ? true : undefined}>
          <QInput q={q} value={v} scope="d" off={(k) => lock || bad.includes(k)} set={(x) => { setV(x); if (mcq) void check(x); }}
            cls={(k) => (sol ? (k === sol.correctIndex ? "right" : bad.includes(k) ? "wrong" : "") : good && v === k ? "right" : bad.includes(k) ? `wrong ${v === k ? "shake" : ""}` : "")} /></div>
        <div aria-live="polite">
          {good && <p className="dgood"><Ic n="check" /> صح!</p>}
          {wrong && <div className="dhint" key={shake}><b>مو هذي. جرّب مرة ثانية.</b>{wrong.near && <p>{wrong.near}</p>}{wrong.hint && <p><Rich>{wrong.hint}</Rich></p>}{wrong.lesson && <p>انشرحت في: <Link href={`/lesson/${wrong.lesson.id}`}><Bd>{shortTitle(wrong.lesson.title)}</Bd></Link></p>}</div>}
          {sol && <div className="dsol">{q.type === "complete" ? <CodeBlanks code={q.code} values={sol.accepted.map((a) => a.split("\n")[0])} marks={sol.accepted.map(() => true)} />
            : q.type === "code" ? (sol.accepted[0] ? <><b>الحل النموذجي</b><Numbered code={sol.accepted[0]} /></> : <p className="mut" style={{ margin: 0 }}>المدرّس ما أضاف حل نموذجي لهذا السؤال.</p>)
              : !mcq && <><b>الحل{q.type === "error" && ` (السطر ${sol.errorLine})`}</b><pre className="ans good" dir="ltr">{sol.accepted[0]}</pre></>}
            {sol.explanation && <p style={{ whiteSpace: "pre-wrap" }}><Rich>{sol.explanation}</Rich></p>}</div>}
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          {sol ? <button className="btn pri" onClick={() => next(st)}>{left ? "السؤال اللي بعده" : "شوف الملخص"}</button>
            : q.type === "code" ? <button className={`btn pri ${busy ? "busy" : ""}`} onClick={() => void show()}>قارن بالحل</button>
              : !mcq && !good && <button className={`btn pri ${busy ? "busy" : ""}`} onClick={() => void check(v)}>تحقق</button>}
          {!sol && !good && q.type !== "code" && tries >= 2 && <button className="btn" onClick={() => void show()}>ورني الحل</button>}
        </div></div></>
  );
}
