"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { duration, minutesN, questionsN } from "@/lib/fmt";
import { STEP_KINDS, splitTitle } from "@/lib/labels";
import type { PItem, PStep as Base } from "@/lib/plan-view";
import { praise, unpraise } from "./cheer";
import { call, toast } from "./client";
import { slideTo } from "./folds";
import { goDown } from "./grow";
import { Bd, Ic, LessonName, TypeIcon } from "./ui";

type PStep = Omit<Base, "text"> & { body: ReactNode };
type PPhase = { title: string; steps: PStep[] };

/** مدة امتلاء الحلقة، نفس اللي في globals.css */
const FILL = 900;
/** دائرة الخطوة: رقمها، وحولها حلقة تمتلي مع كل درس يخلصه، وإذا خلصت كلها تصير علامة */
function Tick({
  on,
  p,
  name,
  disabled,
  onClick,
  children,
}: {
  on: boolean;
  /** كم خلص منها، من 0 إلى 1 */
  p: number;
  name: string;
  disabled?: boolean;
  onClick: () => void;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`pck ${on ? "on" : ""} ${p > 0 ? "part" : ""}`}
      style={{ "--fill": `${Math.round(p * 100)}%` } as CSSProperties}
      role="checkbox"
      aria-checked={on ? true : p > 0 ? "mixed" : false}
      aria-label={`خلصت ${name}`}
      disabled={disabled}
      onClick={onClick}
    >
      {on ? <Ic n="check" /> : children}
    </button>
  );
}
/** زر «خلصته» لكل درس: ينضغط ويثبت، والضغطة الثانية ترجعه */
const Press = ({ on, name, onClick }: { on: boolean; name: string; onClick: () => void }) => (
  <button
    type="button"
    className={`pbt ${on ? "on" : ""}`}
    aria-pressed={on}
    aria-label={`خلصت ${name}`}
    onClick={onClick}
  >
    {on && <Ic n="check" />}
    {on ? "تم" : "خلصته"}
  </button>
);
/** الخطة: يأشر على كل درس لحاله، أو على الخطوة كاملة. واللي يخلصه من صفحة الدرس يتأشر هنا لحاله */
export function PlanView({
  planId,
  intro,
  phases,
  canTick,
  ordered,
}: {
  planId: string;
  intro: ReactNode;
  phases: PPhase[];
  canTick: boolean;
  /** كل خطوة مقفلة لين يخلص اللي قبلها */
  ordered: boolean;
}) {
  const steps = useMemo(() => phases.flatMap((p) => p.steps), [phases]),
    first = () =>
      new Set([
        ...steps.filter((s) => !s.items.length && s.done).map((s) => s.key),
        ...steps.flatMap((s) => s.items.filter((i) => i.done).map((i) => i.id)),
      ]),
    [d, setD] = useState(first),
    [seen, setSeen] = useState(phases),
    now = useRef(d),
    line = useRef(Promise.resolve()),
    // الخطوة اللي خلصها الحين: علامة «وصلت هنا» تنتظر لين يوصل الخط للي بعدها
    [hold, setHold] = useState(""),
    // الحلقة تمتلي أول، وبعدها تصير الدائرة صح
    [fill, setFill] = useState(""),
    wait = useRef(0);
  // رجع من الدرس والصفحة تحدّثت: ناخذ الجديد من الخادم
  if (seen !== phases) {
    setSeen(phases);
    setD(first());
  }
  now.current = d;
  const isDone = (s: PStep) => (s.items.length ? s.items.every((i) => d.has(i.id)) : d.has(s.key)),
    // اللي يشوفه: الخطوة ما تنحسب لين تمتلي حلقتها
    shows = (s: PStep) => fill !== s.key && isDone(s),
    units = useMemo(() => {
      const l = new Map<string, { s: PStep; i?: PItem }>();
      for (const s of steps)
        if (s.items.length) s.items.forEach((i) => l.has(i.id) || l.set(i.id, { s, i }));
        else l.set(s.key, { s });
      return l;
    }, [steps]),
    // العد بالخطوات (شرح التشابتر، التتوريال)، مو بعدد المقاطع: عدد المقاطع الكبير يثقّل الطالب
    n = steps.filter(shows).length,
    begun = d.size > 0,
    left = [...units].filter(([k]) => !d.has(k)),
    // اللي ما نزل بعد ما نوقفه عنده: يكمل للي بعده
    next = (left.find(([, u]) => !u.i || u.i.open) ?? left[0])?.[1],
    spot = next ? steps.indexOf(next.s) : steps.length,
    full = n === steps.length;
  const box = useRef<HTMLDivElement>(null),
    bar = useRef<HTMLDivElement>(null),
    [stuck, setStuck] = useState(false);
  useEffect(() => {
    const o = new IntersectionObserver(
      ([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < 90),
      { rootMargin: "-88px 0px 0px 0px" },
    );
    if (bar.current) o.observe(bar.current);
    return () => o.disconnect();
  }, []);
  const goTo = (k: string) => {
    const e = box.current?.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`);
    if (!e) return;
    if (e instanceof HTMLDetailsElement && !e.open) slideTo(e, true);
    const s = e.closest(".pstep")!;
    goDown(s.previousElementSibling ? e : s.closest(".pphase")!);
  };
  /** يأشر على طول، والحفظ يمشي بالترتيب وراه. لو ما انحفظ ترجع العلامة */
  const mark = (s: PStep, ids: string[], on: boolean) => {
    const was = isDone(s),
      v = new Set(now.current);
    for (const k of ids)
      if (on) v.add(k);
      else v.delete(k);
    now.current = v;
    setD(v);
    const set = Object.fromEntries(s.items.map((i) => [i.id, v.has(i.id)]));
    line.current = line.current.then(() =>
      call("planTick", { planId, step: s.key, on: on && !s.items.length, set }).then(
        () => {},
        (e: Error) => {
          const b = new Set(now.current);
          for (const k of ids)
            if (on) b.delete(k);
            else b.add(k);
          setD(b);
          toast(e.message, true);
        },
      ),
    );
    const ok = (x: PStep) => (x.items.length ? x.items.every((i) => v.has(i.id)) : v.has(x.key));
    // شال العلامة: التهنئة تختفي، ولو كانت بتطلع بعد شوي ما تطلع
    if (!on && was) {
      clearTimeout(wait.current);
      setFill("");
      setHold("");
      unpraise();
    }
    if (!on || was || !ok(s)) return;
    // بالترتيب: الزر، ثم الخط ينزل للخطوة الجاية، ثم تنتقل «وصلت هنا»، ومعها التهنئة
    const all = steps.filter(ok).length;
    setHold(s.key);
    setFill(s.key);
    clearTimeout(wait.current);
    wait.current = window.setTimeout(() => {
      setFill("");
      praise(
        all === steps.length ? "بالتوفيق في اختبارك" : `خلصت «${s.title}»`,
        all,
        steps.length,
        all === steps.length,
      );
      wait.current = window.setTimeout(() => setHold(""), 1000);
    }, FILL);
  };
  let no = 0;
  return (
    <div className="stackg" ref={box}>
      {canTick && steps.length > 1 && (
        <>
          <div ref={bar} style={{ height: 1, marginBottom: -17 }} />
          <div className={`pprog ${stuck ? "stuck" : ""}`}>
            <div className="row" style={{ flexWrap: "nowrap" }}>
              <b style={{ flex: 1, minWidth: 0 }} aria-live="polite">
                {full ? "خلصت الخطة كاملة" : `خلصت ${n} من ${steps.length}`}
              </b>
              {full ? (
                <span className="btn soft" aria-hidden="true">
                  <Ic n="check" />
                </span>
              ) : next?.i?.open ? (
                <Link className="btn pri" href={`/lesson/${next.i.id}?plan=${planId}`} prefetch={false}>
                  {begun ? "كمّل" : "ابدأ"}
                </Link>
              ) : (
                <button type="button" className="btn pri" onClick={() => next && goTo(next.s.key)}>
                  {begun ? "كمّل" : "ابدأ"}
                </button>
              )}
            </div>
            {/* قطعة لكل خطوة: تمتلي كاملة إذا خلصت الخطوة */}
            <div className="psegs" aria-hidden="true">
              {steps.map((s) => (
                <i key={s.key} className={shows(s) ? "on" : ""} />
              ))}
            </div>
          </div>
        </>
      )}
      {intro && (
        <details className="card fold1 pintro">
          <summary>
            <Ic n="note" />
            <b>قبل ما تبدأ</b>
            <span className="chev">
              <Ic n="chev" />
            </span>
          </summary>
          <div style={{ paddingTop: 12 }}>{intro}</div>
        </details>
      )}
      {phases.map((p, k) => {
        const m = p.steps.filter(shows).length;
        return (
          <section key={k} className="pphase">
            {p.title && (
              <div className="row">
                <h2>
                  <Bd>{p.title}</Bd>
                </h2>
                <span className="sp" />
                {canTick && (
                  <span className={`chip ${m === p.steps.length ? "ok" : ""}`}>
                    {m === p.steps.length ? "خلصت" : `${m} من ${p.steps.length}`}
                  </span>
                )}
              </div>
            )}
            <div className="plist">
              {p.steps.map((s) => {
                const ok = shows(s),
                  at = ++no,
                  cur = canTick && (hold ? hold === s.key : next?.s.key === s.key),
                  hot = hold === s.key && fill !== s.key,
                  lock = ordered && canTick && !ok && steps.indexOf(s) > spot,
                  // كل دروسها من نفس التشابتر؟ ما نعيد اسمه تحت كل درس
                  same = new Set(s.items.map((i) => splitTitle(i.title).chapter)).size < 2,
                  got = s.items.filter((i) => d.has(i.id)).length,
                  meta = [
                    s.kind ? STEP_KINDS[s.kind].st : "",
                    !!s.min && minutesN(s.min),
                    got > 0 && !ok && "بديت فيه",
                  ]
                    .filter(Boolean)
                    .join("، ");
                return (
                  <div
                    key={s.key}
                    className={`pstep ${ok ? "dn" : ""} ${cur && !hold ? "nw" : ""} ${lock ? "lk" : ""} ${hot ? "hot" : ""}`}
                  >
                    {canTick ? (
                      <Tick
                        on={ok}
                        p={s.items.length ? got / s.items.length : d.has(s.key) ? 1 : 0}
                        name={s.title}
                        disabled={lock}
                        onClick={() => mark(s, s.items.length ? s.items.map((i) => i.id) : [s.key], !ok)}
                      >
                        {lock ? <Ic n="lock" /> : <span>{at}</span>}
                      </Tick>
                    ) : (
                      <span className="pck" aria-hidden="true">
                        <span>{at}</span>
                      </span>
                    )}
                    {cur && !hot && <em className="phere">{begun ? "وصلت هنا" : "ابدأ من هنا"}</em>}
                    <details data-k={s.key}>
                      <summary
                        aria-disabled={lock || undefined}
                        onClick={(e) => {
                          if (!lock) return;
                          e.preventDefault();
                          toast(`خلّص «${next?.s.title}» أول، وبعدها تنفتح`);
                        }}
                      >
                        <span>
                          <b>
                            <Bd>{s.title}</Bd>
                          </b>
                          {meta && <small>{meta}</small>}
                        </span>
                        <span className="chev">
                          <Ic n={lock ? "lock" : "chev"} />
                        </span>
                      </summary>
                      <div className="pbody">
                        {s.body}
                        {s.items.length > 0 && (
                          <ul className="pitems">
                            {s.items.map((x) => {
                              const on = d.has(x.id),
                                name = (
                                  <>
                                    <TypeIcon t={x.type} />
                                    <span>
                                      {same ? (
                                        <Bd>{splitTitle(x.title).title}</Bd>
                                      ) : (
                                        <LessonName>{x.title}</LessonName>
                                      )}
                                      {x.open ? (
                                        x.sec > 0 && <small>{duration(x.sec)}</small>
                                      ) : (
                                        <small>قريبًا</small>
                                      )}
                                    </span>
                                  </>
                                );
                              return (
                                <li key={x.id} className={on ? "dn" : ""}>
                                  {x.open ? (
                                    <Link href={`/lesson/${x.id}?plan=${planId}`} prefetch={false}>
                                      {name}
                                    </Link>
                                  ) : (
                                    <span>{name}</span>
                                  )}
                                  {canTick && (
                                    <Press on={on} name={x.title} onClick={() => mark(s, [x.id], !on)} />
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                        {s.ask && (
                          <Link className="pch" href={s.ask.href} prefetch={false}>
                            <Ic n="exam" />
                            <span>
                              {questionsN(s.ask.n)} من <bdi dir="ltr">Chapter {s.ask.ch}</bdi>
                            </span>
                            <Ic n="next" />
                          </Link>
                        )}
                        {canTick && !s.items.length && (
                          <button
                            type="button"
                            className={`btn ${ok ? "" : "pri"}`}
                            onClick={() => mark(s, [s.key], !ok)}
                          >
                            {ok ? (
                              "شيل العلامة"
                            ) : (
                              <>
                                <Ic n="check" /> خلصتها
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </details>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
