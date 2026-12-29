"use client";
import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { StepKind } from "@/db/schema";
import { count, minutesN, questionsN } from "@/lib/fmt";
import { STEP_KINDS } from "@/lib/labels";
import { arrange, WAY, WAYS, wayFor, type Way } from "@/lib/plan";
import { call, toast } from "./client";
import { slideTo } from "./folds";
import { calm, cascade, freshen, goDown, onReach, settle, spots } from "./grow";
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
  kind?: StepKind;
  /** كم تاخذ تقريبًا بالدقايق */
  min?: number;
  /** أسئلة من البنك حددها أحمد لهذي الخطوة */
  ask?: { href: string; ch: number; n: number };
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
const byTime = (l: PPhase[]) => {
  const s = l.flatMap((p) => p.steps);
  return s.every((x) => !x.kind) ? s.length > 2 : s.filter((x) => x.ch && x.kind === "chapter").length > 2;
};
const lessonsN = (n: number) => count(n, "درس واحد", "درسان", "دروس", "درسًا");
/** الخطة: شريط فوق يقول وين وصلت ووش التالي، وخطوات مقفلة يفتحها بنفسه */
export function PlanView({
  planId,
  intro,
  phases,
  on,
  canTick,
  left,
  saved,
  ordered,
  links,
}: {
  planId: string;
  intro: ReactNode;
  phases: PPhase[];
  on: string[];
  canTick: boolean;
  /** كم يوم باقي على الاختبار */
  left: number | null;
  saved: Way | null;
  /** كل خطوة مقفلة لين يخلص اللي قبلها */
  ordered: boolean;
  /** للمراجعة الأخيرة */
  links: { href: string; icon: "repeat" | "exam" | "timer"; t: string }[];
}) {
  const [d, setD] = useState(new Set(on)),
    [way, setWay] = useState<Way>(() => (!byTime(phases) ? "all" : (saved ?? wayFor(left)))),
    // الزر يتلون لحظة الضغط، والخطوات القديمة تروح بهدوء قبل ما تجي الجديدة
    [to, setTo] = useState(way),
    plan = useMemo(() => {
      const steps = phases.flatMap((p) => p.steps);
      return way === "all" ? { groups: phases, review: "", skip: [] as PStep[] } : arrange(steps, way, left);
    }, [phases, way, left]),
    // الفترات توزع التشابترز، فما لها معنى في خطة قسّمها أحمد على مقاطع وكويزات بنفسه
    many = byTime(phases),
    all = useMemo(() => plan.groups.flatMap((p) => p.steps), [plan]),
    n = all.filter((s) => d.has(s.key)).length,
    next = all.find((s) => !d.has(s.key)),
    full = n === all.length;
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
  // رجع للصفحة من زر الرجوع: المتصفح يجيبها على الفترة القديمة، فنصححها قبل ما تنرسم
  useLayoutEffect(() => {
    const w = document.cookie.match(new RegExp(`(?:^|; )${WAY}=(\\w+)`))?.[1] as Way | undefined;
    if (!many || !w || !WAYS.some(([k]) => k === w)) return;
    setWay(w);
    setTo(w);
  }, [many]);
  /* تبديل الفترة: القديم يروح، والباقي (الشريط، «قبل ما تبدأ»، آخر الصفحة) ينزلق لمكانه،
     والخطوات الجديدة تطلع سطر بعد سطر، واللي تحت الشاشة يطلع لما توصله */
  const was = useRef<ReturnType<typeof spots>>(undefined),
    wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  const all$ = (q: string) => [...(box.current?.querySelectorAll(q) ?? [])];
  const parts = () => all$(":scope>.pway>.ptip,:scope>.pphase,:scope>.pskip");
  const stay = () => {
    const l = all$(":scope>.pprog,:scope>.pintro");
    for (let n = box.current?.nextElementSibling; n; n = n.nextElementSibling) l.push(n);
    return [...l, ...document.querySelectorAll("footer")];
  };
  const pick = (k: Way) => {
    if (k === to) return;
    setTo(k);
    document.cookie = `${WAY}=${k}; path=/plan/${planId}; max-age=10368000; samesite=lax`;
    clearTimeout(wait.current);
    // رجع بسرعة للفترة الظاهرة: خطواتها ترجع تبين مثل ما كانت
    if (k === way) return parts().forEach((e) => e.getAnimations().forEach((a) => a.cancel()));
    const swap = () => {
      was.current = spots(stay());
      setWay(k);
    };
    if (calm()) return swap();
    for (const e of parts())
      e.animate([{}, { opacity: 0 }], { duration: 130, easing: "ease-in", fill: "forwards" });
    wait.current = setTimeout(swap, 130);
  };
  useEffect(() => () => clearTimeout(wait.current), []);
  useLayoutEffect(() => {
    const w = was.current;
    was.current = undefined;
    if (w) {
      [...parts(), ...w.keys()].forEach((e) => e.getAnimations().forEach((a) => a.cancel()));
      // الخطوات الجديدة تنزلق مع «قبل ما تبدأ» بنفس المسافة، فما يركب شي فوق شي
      const top = all$(":scope>.pprog,:scope>.pintro").at(-1),
        d = top ? w.get(top)! - spots([top]).get(top)! : 0;
      cascade(parts(), { gap: 70, more: Math.abs(d) });
      for (const [e, y] of spots(all$(":scope>.pphase"))) w.set(e, y + d);
      settle(w);
    }
    return onReach(all$(".pphase>.row,.pstep,.prev1,.pskip"));
  }, [way]);
  // «خلصت 2 من 7» و«التالي» وعدّاد كل قسم: لما يتغير نصها يطلع الجديد بهدوء
  const texts = useRef(new Map<Element, string | null>());
  useLayoutEffect(() => {
    const l = new Map(all$(".pprog b,.ptx,.pphase>.row>.chip").map((e) => [e, e.textContent]));
    freshen([...l].filter(([e, t]) => texts.current.has(e) && texts.current.get(e) !== t).map(([e]) => e));
    texts.current = l;
  });
  const el = (k: string) =>
    box.current?.querySelector<HTMLDetailsElement>(`details[data-k="${CSS.escape(k)}"]`);
  const goTo = (k: string) => {
    const e = el(k);
    if (!e) return;
    if (!e.open) slideTo(e, true);
    // أول خطوة في قسمها: يوقف عند عنوان القسم عشان يبين كامل
    const s = e.closest(".pstep")!;
    goDown(s.previousElementSibling ? e : s.closest(".pphase")!);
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
    // خلصها: تنقفل. واللي بعدها يفتحها بنفسه أو من زر «كمّل»
    const e = el(k);
    if (e?.open) slideTo(e, false);
    if (all.every((s) => now.has(s.key))) toast("خلصت الخطة كاملة!");
  };
  let i = 0;
  return (
    <div className="stackg" ref={box}>
      {many && (
        <div className="pway">
          <b>كم باقي معك؟</b>
          <div className="bkseg" role="radiogroup" aria-label="كم باقي معك؟">
            {WAYS.map(([k, t]) => (
              <button type="button" role="radio" aria-checked={to === k} key={k} onClick={() => pick(k)}>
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
                <button type="button" className="btn pri" onClick={() => goTo(next.key)}>
                  {n ? "كمّل" : "ابدأ"}
                </button>
              )}
            </div>
            <Bar p={Math.round((n / all.length) * 100)} />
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
                  now = next?.key === s.key && canTick,
                  lock = ordered && canTick && !ok && !now,
                  meta = [
                    s.kind && s.kind !== "chapter" && STEP_KINDS[s.kind].st,
                    s.chapter &&
                      (!s.kind || s.kind === "chapter") &&
                      canTick &&
                      `إنجاز التشابتر ${s.chapter.p}%`,
                    s.items.length > 1 && lessonsN(s.items.length),
                    !!s.min && minutesN(s.min),
                  ]
                    .filter(Boolean)
                    .join("، ");
                return (
                  <div
                    key={s.key}
                    className={`pstep ${ok ? "dn" : ""} ${now ? "nw" : ""} ${lock ? "lk" : ""}`}
                  >
                    {canTick ? (
                      <button
                        type="button"
                        className="pck"
                        aria-pressed={ok}
                        disabled={lock}
                        aria-label={`${ok ? "إلغاء علامة" : "خلصت"} ${s.title}`}
                        onClick={() => void tick(s.key)}
                      >
                        {ok ? <Ic n="check" /> : lock ? <Ic n="lock" /> : <span>{no}</span>}
                      </button>
                    ) : (
                      <span className="pck" aria-hidden="true">
                        <span>{no}</span>
                      </span>
                    )}
                    <details data-k={s.key} open={all.length === 1}>
                      <summary
                        aria-disabled={lock || undefined}
                        onClick={(e) => {
                          if (!lock) return;
                          e.preventDefault();
                          toast(`خلّص «${next?.title}» أول، وبعدها تنفتح`);
                        }}
                      >
                        <span>
                          {now && <em className="phere">{n ? "وصلت هنا" : "ابدأ من هنا"}</em>}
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
                                    <span className="chip warn">
                                      <Ic n="lock" /> قريبًا
                                    </span>
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                        {s.ask ? (
                          <Link className="pch" href={s.ask.href} prefetch={false}>
                            <Ic n="exam" />
                            <span>
                              {questionsN(s.ask.n)} من <bdi dir="ltr">Chapter {s.ask.ch}</bdi>
                            </span>
                            <Ic n="next" />
                          </Link>
                        ) : (
                          s.bank && <Ask b={s.bank} way={way} />
                        )}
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
                          <button
                            type="button"
                            className={`btn ${ok ? "" : "pri"}`}
                            onClick={() => void tick(s.key)}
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
