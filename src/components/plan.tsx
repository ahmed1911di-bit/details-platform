"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { count, questionsN } from "@/lib/fmt";
import { arrange, WAYS, wayFor, type Way } from "@/lib/plan";
import { call, toast } from "./client";
import { slideTo } from "./folds";
import { Bar, Bd, Ic, LessonName, TypeIcon, type ItemKind } from "./ui";

export type PStep = {
  key: string;
  title: string;
  body: ReactNode;
  chapter: { href: string; title: string; p: number } | null;
  pri?: 1 | 2 | 3;
  ch?: number;
  /** أسئلة التشابتر في البنك. weight: كم منها مهم أو جاء في فاينل */
  bank: { href: string; ch: number; all: number; top: number; fin: number } | null;
  weight: number;
  items: { id: string; title: string; type: ItemKind; done: boolean; open: boolean }[];
};
export type PPhase = { title: string; steps: PStep[] };
const TIP: Record<Exclude<Way, "all">, string> = {
  w: "عندك وقت: شف الشرح، وحل الكويزات، وبعدها أسئلة التشابتر من البنك.",
  d3: "ركّز على اللي عليه أسئلة. ارجع للشرح في اللي ما فهمته بس، وحل أسئلة الفاينل.",
  n: "لا تبدأ شي جديد. راجع الأساسي، وحل المهم، ونم بدري.",
};
/** وش يحل من البنك، حسب الوقت اللي معه */
function Ask({ b, way }: { b: NonNullable<PStep["bank"]>; way: Way }) {
  const l: [string, string, number][] =
    way === "all" || way === "w"
      ? [["", "كل أسئلة", b.all]]
      : [
          ...(b.top ? ([["&from=top", "المهم جدًا من", b.top]] as [string, string, number][]) : []),
          ...(b.fin
            ? ([
                [
                  `&from=final${way === "n" ? "&n=10" : ""}`,
                  "أسئلة الفاينل من",
                  way === "n" ? Math.min(10, b.fin) : b.fin,
                ],
              ] as [string, string, number][])
            : []),
        ];
  return (l.length ? l : ([["&n=10", "أسئلة من", Math.min(10, b.all)]] as [string, string, number][])).map(
    ([q, t, n]) => (
      <Link className="pch" key={q} href={`${b.href}${q}`} prefetch={false}>
        <Ic n="exam" />
        <span>
          {t} <bdi dir="ltr">Chapter {b.ch}</bdi>، {questionsN(n)}
        </span>
        <Ic n="next" />
      </Link>
    ),
  );
}
const lessonsN = (n: number) => count(n, "درس واحد", "درسان", "دروس", "درسًا");
/** الخطة: شريط فوق يقول وين وصلت ووش التالي، وخطوات مقفلة إلا اللي عليها الدور */
export function PlanView({
  planId,
  intro,
  phases,
  on,
  canTick,
  left,
  links,
}: {
  planId: string;
  intro: ReactNode;
  phases: PPhase[];
  on: string[];
  canTick: boolean;
  /** كم يوم باقي على الاختبار */
  left: number | null;
  /** للمراجعة الأخيرة */
  links: { href: string; icon: "repeat" | "exam" | "timer"; t: string }[];
}) {
  const [d, setD] = useState(new Set(on)),
    [way, setWay] = useState<Way>(() => (phases.flatMap((p) => p.steps).length < 3 ? "all" : wayFor(left))),
    plan = useMemo(() => {
      const steps = phases.flatMap((p) => p.steps);
      return way === "all" ? { groups: phases, review: "", skip: [] as PStep[] } : arrange(steps, way, left);
    }, [phases, way, left]),
    many = phases.flatMap((p) => p.steps).length > 2,
    all = useMemo(() => plan.groups.flatMap((p) => p.steps), [plan]),
    n = all.filter((s) => d.has(s.key)).length,
    next = all.find((s) => !d.has(s.key)),
    full = n === all.length;
  const box = useRef<HTMLDivElement>(null),
    start = useRef(canTick && n ? next?.key : all[0]?.key),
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
  const KEY = `plan-way:${planId}`;
  const choose = (w: Way) => {
    const steps = phases.flatMap((p) => p.steps),
      to = w === "all" ? steps : arrange(steps, w, left).groups.flatMap((g) => g.steps);
    start.current = to.find((x) => !d.has(x.key))?.key;
    setWay(w);
  };
  useEffect(() => {
    try {
      const w = localStorage.getItem(KEY) as Way | null;
      if (many && w && WAYS.some(([k]) => k === w)) choose(w);
    } catch {
      /* بدون تخزين */
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    box.current
      ?.querySelectorAll(".pphase,.ptip,.pskip")
      .forEach((x) => x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" }));
  }, [way]);
  const el = (k: string) =>
    box.current?.querySelector<HTMLDetailsElement>(`details[data-k="${CSS.escape(k)}"]`);
  const goTo = (k: string, scroll = true) => {
    const e = el(k);
    if (!e) return;
    if (!e.open) slideTo(e, true);
    if (scroll)
      setTimeout(
        () =>
          e.scrollIntoView({
            block: "start",
            behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
          }),
        60,
      );
  };
  const tick = async (k: string) => {
    const v = !d.has(k),
      now = new Set(d);
    if (v) now.add(k);
    else now.delete(k);
    setD(now);
    try {
      await call("planTick", { planId, step: k, on: v });
    } catch (e) {
      setD(d);
      toast((e as Error).message, true);
      return;
    }
    if (!v) return;
    // خلصها: تنقفل، وتنفتح اللي بعدها
    const e = el(k),
      to = all.find((s) => !now.has(s.key));
    if (e?.open) slideTo(e, false);
    if (to) goTo(to.key, false);
    else toast("خلصت الخطة كاملة!");
  };
  let i = 0;
  return (
    <div className="stackg" ref={box}>
      {many && (
        <div className="pway">
          <b>كم باقي معك؟</b>
          <div className="bkseg" role="radiogroup" aria-label="كم باقي معك؟">
            {WAYS.map(([k, t]) => (
              <button
                type="button"
                role="radio"
                aria-checked={way === k}
                key={k}
                onClick={() => {
                  choose(k);
                  try {
                    localStorage.setItem(KEY, k);
                  } catch {
                    /* بدون تخزين */
                  }
                }}
              >
                {t}
              </button>
            ))}
          </div>
          {way !== "all" && <p className="ptip">{TIP[way]}</p>}
        </div>
      )}
      {canTick && all.length > 1 && (
        <>
          <div ref={bar} style={{ height: 1, marginBottom: -17 }} />
          <div className={`pprog ${stuck ? "stuck" : ""}`}>
            <div className="row" style={{ flexWrap: "nowrap" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>{full ? "خلصت الخطة كاملة" : `خلصت ${n} من ${all.length}`}</b>
                {next && (
                  <span className="ptx">
                    التالي: <Bd>{next.title}</Bd>
                  </span>
                )}
              </div>
              {next && (
                <button className="btn pri" onClick={() => goTo(next.key)}>
                  {n ? "كمّل" : "ابدأ"}
                </button>
              )}
            </div>
            <Bar p={Math.round((n / all.length) * 100)} />
          </div>
        </>
      )}
      {intro && (
        <details className="card fold1 pintro" open={!n}>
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
      {plan.groups.map((p, k) => {
        const m = p.steps.filter((s) => d.has(s.key)).length;
        return (
          <section key={`${way}${k}`} className="pphase">
            {p.title && (
              <div className="row">
                <h2>
                  <Bd>{p.title}</Bd>
                </h2>
                <span className="sp" />
                {canTick ? (
                  <span className={`chip ${m === p.steps.length ? "ok" : ""}`}>
                    {m === p.steps.length ? "خلصت" : `${m} من ${p.steps.length}`}
                  </span>
                ) : (
                  <span className="chip">
                    {count(p.steps.length, "خطوة واحدة", "خطوتان", "خطوات", "خطوة")}
                  </span>
                )}
              </div>
            )}
            <div className="plist">
              {p.steps.map((s) => {
                const ok = d.has(s.key),
                  no = ++i,
                  meta = [
                    s.chapter && canTick && `إنجاز التشابتر ${s.chapter.p}%`,
                    s.items.length > 0 && lessonsN(s.items.length),
                  ]
                    .filter(Boolean)
                    .join("، ");
                return (
                  <div
                    key={s.key}
                    className={`pstep ${ok ? "dn" : ""} ${next?.key === s.key && canTick ? "nw" : ""}`}
                  >
                    {canTick ? (
                      <button
                        className="pck"
                        aria-pressed={ok}
                        aria-label={`${ok ? "إلغاء علامة" : "خلصت"} ${s.title}`}
                        onClick={() => void tick(s.key)}
                      >
                        {ok ? <Ic n="check" /> : <span>{no}</span>}
                      </button>
                    ) : (
                      <span className="pck" aria-hidden="true">
                        <span>{no}</span>
                      </span>
                    )}
                    <details data-k={s.key} open={!many || start.current === s.key}>
                      <summary>
                        <span>
                          <b>
                            <Bd>{s.title}</Bd>
                          </b>
                          {meta && <small>{meta}</small>}
                        </span>
                        <span className="chev">
                          <Ic n="chev" />
                        </span>
                      </summary>
                      <div className="pbody">
                        {s.body}
                        {s.items.length > 0 && (
                          <ul className="pitems">
                            {s.items.map((x) => (
                              <li key={x.id}>
                                {x.open ? (
                                  <Link href={`/lesson/${x.id}?plan=${planId}`} prefetch={false}>
                                    <TypeIcon t={x.type} />
                                    <span>
                                      <LessonName>{x.title}</LessonName>
                                    </span>
                                    {x.done ? <Ic n="check" c="donec" /> : <Ic n="next" c="mut" />}
                                  </Link>
                                ) : (
                                  <span>
                                    <TypeIcon t={x.type} />
                                    <span>
                                      <LessonName>{x.title}</LessonName>
                                    </span>
                                    <span className="chip warn">قريبًا</span>
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                        {s.bank && <Ask b={s.bank} way={way} />}
                        {s.chapter && (
                          <Link className="pch" href={s.chapter.href}>
                            <Ic n="layers" />
                            <span>
                              <Bd>{`كل دروس ${s.chapter.title}`}</Bd>
                            </span>
                            <Ic n="next" />
                          </Link>
                        )}
                        {canTick && (
                          <button className={`btn ${ok ? "" : "pri"}`} onClick={() => void tick(s.key)}>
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
      {plan.review && (
        <section className="pphase">
          <div className="row">
            <h2>{plan.review}</h2>
          </div>
          <div className="card prev1">
            {links.map((l) => (
              <Link className="pch" key={l.href} href={l.href} prefetch={false}>
                <Ic n={l.icon} />
                <span>{l.t}</span>
                <Ic n="next" />
              </Link>
            ))}
          </div>
        </section>
      )}
      {plan.skip.length > 0 && (
        <p className="pskip mut sm">
          خلها للأخير إذا بقى معك وقت:{" "}
          {plan.skip.map((s, k) => (
            <span key={s.key}>
              {k > 0 && "، "}
              <Bd>{s.title}</Bd>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
