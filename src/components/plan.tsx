"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { call, toast } from "./client";
import { Bar, Bd, Ic, LessonName } from "./ui";

export type PStep = { key: string; title: string; body: ReactNode; group: boolean; chapter: { href: string; title: string; p: number } | null; items: { id: string; title: string; done: boolean; open: boolean }[] };
/** خطوات الخطة: عنوان، وشرح، ودروس، وعلامة إنجاز */
export function PlanSteps({ planId, list, on, canTick }: { planId: string; list: PStep[]; on: string[]; canTick: boolean }) {
  const [d, setD] = useState(new Set(on)), real = list.filter((s) => !s.group), n = real.filter((s) => d.has(s.key)).length;
  const tick = async (k: string) => {
    const v = !d.has(k), next = new Set(d); if (v) next.add(k); else next.delete(k); setD(next);
    try { await call("planTick", { planId, step: k, on: v }); } catch (e) { setD(d); toast((e as Error).message, true); }
  };
  const num = (k: number) => list.slice(0, k + 1).filter((s) => !s.group).length;
  return (
    <>{canTick && real.length > 1 && <div className="card pprog"><div className="row"><b>{n === real.length ? "خلصت الخطة كاملة" : `خلصت ${n} من ${real.length}`}</b><span className="sp" /><span className="sm mut">{Math.round((n / real.length) * 100)}%</span></div><Bar p={(n / real.length) * 100} /></div>}
      <ol className="psteps">{list.map((s, i) => s.group ? <li key={i} className="pgrp"><h2><Bd>{s.title}</Bd></h2></li> : (
        <li key={i} className={`card pstep ${d.has(s.key) ? "dn" : ""}`}><div className="pnum" aria-hidden="true">{d.has(s.key) ? <Ic n="check" /> : num(i)}</div>
          <div className="pbody">{s.title && <h3><Bd>{s.title}</Bd></h3>}{s.body}
            {s.chapter && <Link className="pch" href={s.chapter.href}><Ic n="layers" /><span><Bd>{`افتح ${s.chapter.title}`}</Bd></span>{canTick && <small>{s.chapter.p}%</small>}<Ic n="next" /></Link>}
            {s.items.length > 0 && <ul className="pitems">{s.items.map((x) => <li key={x.id}>{x.open ? <Link href={`/lesson/${x.id}`} prefetch={false}><Ic n={x.done ? "check" : "play"} c={x.done ? "donec" : ""} /><span><LessonName>{x.title}</LessonName></span></Link> : <span className="mut"><Ic n="clock" /><span><LessonName>{x.title}</LessonName> (قريبًا)</span></span>}</li>)}</ul>}
            {canTick && <button className={`btn ${d.has(s.key) ? "soft" : ""}`} aria-pressed={d.has(s.key)} onClick={() => void tick(s.key)}><Ic n="check" /> {d.has(s.key) ? "خلصتها" : "أشّر إذا خلصتها"}</button>}</div></li>))}</ol></>
  );
}
