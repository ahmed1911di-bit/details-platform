"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { clock } from "@/lib/fmt";
import { cheer, praise } from "./cheer";
import { call, toast, useAct } from "./client";
import { playerNow, seekTo } from "./player";
import { cascade } from "./grow";
import { BackLink, navStart } from "./nav";
import { Sheet } from "./sheet";
import { Rich } from "./qx";
import { Bd, Ic } from "./ui";

export function LessonActions({
  itemId,
  done,
  fav,
  canDone,
  course,
  plan,
}: {
  itemId: string;
  done: boolean;
  fav: boolean;
  canDone: boolean;
  course: string;
  /** فاتح الدرس من خطة: يأشر عليه من هنا ويكمل للي بعده بدون ما يرجع لها */
  plan?: {
    title: string;
    href: string;
    step: string;
    /** آخر درس باقي في خطوته */ last: boolean;
    /** كم خطوة تصير خالصة مع هذا الدرس، وكم في الخطة */ count: number[];
    next: Near;
  };
}) {
  const [d, setD] = useState(done),
    [f, setF] = useState(fav),
    { busy, run } = useAct();
  useEffect(() => {
    void call("opened", { itemId }).catch(() => {});
  }, [itemId]);
  // خلص الفيديو لآخره: ينحسب الدرس مكتمل بدون ما يضغط
  useEffect(() => {
    if (!canDone || d) return;
    const f = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== itemId) return;
      setD(true);
      void run(() => call("done", { itemId, done: true }), `خلصت الدرس، وتحدّث تقدّمك في ${course}`).then(
        (x) => {
          if (x) cheer(itemId);
          else setD(false);
        },
      );
    };
    window.addEventListener("player-ended", f);
    return () => window.removeEventListener("player-ended", f);
  }, [canDone, d, itemId, course, run]);
  const { go } = useGo();
  return (
    <>
      {plan && (
        <div className={`pstrip ${d ? "ok" : ""}`}>
          <BackLink cls="pst" href={plan.href}>
            <Ic n="list" />
            <span>
              <b>
                <Bd>{plan.title}</Bd>
              </b>
              <small>
                <Bd>{plan.step}</Bd>
              </small>
            </span>
          </BackLink>
          {canDone && !d ? (
            <button
              type="button"
              className={`btn pri ${busy ? "busy" : ""}`}
              onClick={async (e) => {
                const n = plan.next;
                setD(true);
                // التحديث يمسح المحفوظ من الصفحات، فالدرس اللي بعده والخطة يطلعون بالعدد الجديد
                if (!(await run(() => call("done", { itemId, done: true })))) return setD(false);
                if (plan.last && plan.step) {
                  const [k, all] = plan.count;
                  praise(k === all ? "بالتوفيق في اختبارك" : `خلصت «${plan.step}»`, k, all, k === all);
                }
                cheer(itemId);
                if (n) go(e, n.href, -1);
              }}
            >
              <Ic n="check" /> {plan.next ? "خلصته، اللي بعده" : "خلصته"}
            </button>
          ) : (
            plan.next && (
              <Link className="btn pri" href={plan.next.href} onClick={(e) => go(e, plan.next!.href, -1)}>
                اللي بعده <Ic n="next" />
              </Link>
            )
          )}
        </div>
      )}
      {canDone && plan && !d ? null : canDone ? (
        <button
          type="button"
          className={`btn ${d ? "soft" : "pri"} ${busy ? "busy" : ""}`}
          aria-pressed={d}
          data-done={d || undefined}
          onClick={async () => {
            const v = !d;
            setD(v);
            if (
              !(await run(
                () => call("done", { itemId, done: v }),
                v ? `تم! تحدّث تقدّمك في ${course}` : "ألغينا تحديد الإكمال",
              ))
            )
              setD(!v);
            else if (v) cheer(itemId);
          }}
        >
          <Ic n="check" /> {d ? "مكتمل — تراجع" : "تم"}
        </button>
      ) : done ? (
        <span className="chip ok">
          <Ic n="check" /> مكتمل
        </span>
      ) : null}
      <button
        type="button"
        className={`btn ${f ? "soft" : ""}`}
        aria-pressed={f}
        onClick={async () => {
          const v = !f;
          setF(v);
          if (
            !(await run(() => call("favorite", { itemId, on: v }), v ? "انضاف للمفضلة" : "انشال من المفضلة"))
          )
            setF(!v);
        }}
      >
        <Ic n="star" /> {f ? "في المفضلة" : "المفضلة"}
      </button>
    </>
  );
}

/** فهرس المادة: عمود جانبي في الكمبيوتر، ولوحة منزلقة في الجوال */
/** اتجاه آخر انتقال بين الدروس، عشان الدرس الجديد يدخل من جهته */
const way = { d: 0 };
const OUT = 240;
/** الدرس الحالي يطلع بهدوء، ويبان شريط التحميل، ثم نفتح الجديد */
function useGo() {
  const r = useRouter(),
    [wait, start] = useTransition();
  return {
    wait,
    go: (e: React.MouseEvent, href: string, d: number) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      e.preventDefault();
      way.d = d;
      const s = document.querySelector<HTMLElement>(".stage"),
        still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      s?.style.setProperty("--w", String(d));
      s?.classList.add("go");
      setTimeout(() => s?.classList.remove("go"), 10_000);
      navStart("نفتح لك الدرس");
      setTimeout(() => start(() => r.push(href)), still ? 0 : OUT);
    },
  };
}
/** محتوى الدرس: يبهت أول ما تضغط، والجديد يطلع سطر بعد سطر */
export function Stage({ id, children }: { id: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const e = ref.current!;
    e.classList.remove("go");
    if (way.d) cascade([e], { gap: 65 });
    way.d = 0;
  }, [id]);
  return (
    <div className="stackg stage" ref={ref}>
      {children}
    </div>
  );
}
type Near = { href: string; title: string } | undefined;
function Go({ to, d }: { to: Near; d: 1 | -1 }) {
  const { go, wait } = useGo();
  return to ? (
    <Link
      href={to.href}
      prefetch
      title={to.title}
      className={wait ? "wt" : ""}
      onClick={(e) => go(e, to.href, d)}
    >
      {d > 0 && <Ic n="prev" />}
      <span>{d > 0 ? "السابق" : "التالي"}</span>
      {d < 0 && <Ic n="next" />}
    </Link>
  ) : (
    <span aria-hidden="true" />
  );
}
/** شريط ثابت أسفل الشاشة في الجوال: السابق، وقائمة الدروس، والتالي. في مكانه نفسه بكل الدروس */
export function LessonBar({
  prev,
  next,
  where,
  tone,
  children,
}: {
  prev: Near;
  next: Near;
  where: ReactNode;
  tone: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <nav className="lbar" aria-label="التنقل بين الدروس">
        <Go to={prev} d={1} />
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}>
          <b>
            <Ic n="list" /> محتوى المادة
          </b>
          <small>{where}</small>
        </button>
        <Go to={next} d={-1} />
      </nav>
      {open && (
        <Sheet tone={tone} label="محتوى المادة" onClose={() => setOpen(false)}>
          {children}
        </Sheet>
      )}
    </>
  );
}
/** السابق والتالي في الكمبيوتر، ومعها عنوان الدرس */
export function LessonNear({ prev, next }: { prev: Near; next: Near }) {
  const { go } = useGo();
  return (
    <nav className="lnear" aria-label="الدرس السابق والتالي">
      {(
        [
          [prev, 1, "السابق"],
          [next, -1, "التالي"],
        ] as const
      ).map(([to, d, l]) =>
        to ? (
          <Link
            key={d}
            href={to.href}
            prefetch
            onClick={(e) => go(e, to.href, d)}
            className={d < 0 ? "nx" : ""}
          >
            {d > 0 && <Ic n="prev" />}
            <span>
              <small>{l}</small>
              <b>
                <Bd>{to.title}</Bd>
              </b>
            </span>
            {d < 0 && <Ic n="next" />}
          </Link>
        ) : (
          <span key={d} />
        ),
      )}
    </nav>
  );
}
/** زر يخفي عمود المحتوى ويرجّعه بدون ما يوقف الفيديو. الاختيار ينحفظ على الجهاز */
export function IndexToggle({ off }: { off: boolean }) {
  const [h, setH] = useState(off),
    ref = useRef<HTMLButtonElement>(null);
  const go = () => {
    const v = !h;
    setH(v);
    ref.current
      ?.closest(".wrap")
      ?.querySelector(".lsn")
      ?.setAttribute("data-idx", v ? "off" : "on");
    document.cookie = `idx=${v ? "off" : "on"};path=/;max-age=31536000;samesite=lax`;
  };
  return (
    <button type="button" ref={ref} className="btn idxt" onClick={go} aria-expanded={!h}>
      <Ic n="list" /> {h ? "إظهار المحتوى" : "إخفاء المحتوى"}
    </button>
  );
}
export function HereButton({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null);
  const go = (smooth: boolean) => {
    const box = ref.current?.closest(".idx,.pn"),
      cur = box?.querySelector<HTMLElement>(".it.cur");
    if (!box || !cur) return;
    for (let d = cur.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
    box.scrollTo({
      top: cur.offsetTop - (box.querySelector<HTMLElement>(".imap-h")?.offsetHeight ?? 100) - 64,
      behavior: smooth ? "smooth" : "auto",
    });
  };
  const path = usePathname();
  useEffect(() => {
    go(false);
  }, [path]);
  return (
    <button type="button" className="here" ref={ref} onClick={() => go(true)}>
      <Ic n="pin" /> أنت هنا: {children}
    </button>
  );
}

type Note = { id: string; sec: number; text: string };
export function NotesBox({ itemId, initial }: { itemId: string; initial: Note[] }) {
  const [list, setList] = useState(initial),
    [text, setText] = useState(""),
    [t, setT] = useState(0),
    { busy, run } = useAct();
  useEffect(() => {
    const f = () => setT(Math.floor(playerNow()));
    f();
    window.addEventListener("player-time", f);
    return () => window.removeEventListener("player-time", f);
  }, []);
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return toast("اكتب الملاحظة أولًا", true);
    const n = await run(
      () => call("noteAdd", { itemId, sec: t, text }),
      (r) => `انحفظت الملاحظة عند ${r.at}`,
      false,
    );
    if (n) {
      setList((l) => [...l, n].sort((a, b) => a.sec - b.sec));
      setText("");
    }
  };
  return (
    <div className="card">
      <h2 className="h3">
        <Ic n="note" /> ملاحظاتي على الدرس
      </h2>
      <form className="row" style={{ flexWrap: "nowrap" }} onSubmit={add}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="اكتب ملاحظة عند هذه الدقيقة…"
          maxLength={1000}
          aria-label="ملاحظة"
          dir="auto"
        />
        <button className={`btn pri ${busy ? "busy" : ""}`} style={{ flex: "none" }}>
          <Ic n="plus" />{" "}
          <bdi className="mono" dir="ltr">
            {clock(t)}
          </bdi>
        </button>
      </form>
      <div style={{ marginTop: 10 }}>
        {list.map((n) => (
          <NoteRow
            key={n.id}
            n={n}
            onGo={() => seekTo(n.sec)}
            onGone={() => setList((l) => l.filter((x) => x.id !== n.id))}
          />
        ))}
        {!list.length && (
          <p className="sm mut" style={{ margin: 0 }}>
            ما عندك ملاحظات للحين. اكتب ملاحظتك وتنحفظ عند الدقيقة اللي أنت فيها.
          </p>
        )}
      </div>
    </div>
  );
}
export function NoteRow({ n, onGo, onGone }: { n: Note; onGo?: () => void; onGone?: () => void }) {
  const r = useRouter(),
    { run } = useAct(),
    [edit, setEdit] = useState<string | null>(null),
    [text, setText] = useState(n.text),
    [gone, setGone] = useState(false);
  if (gone) return null;
  return (
    <div className="note">
      <button
        type="button"
        className="nt"
        onClick={onGo ?? (() => r.push(`/lesson/${(n as Note & { itemId?: string }).itemId}?t=${n.sec}`))}
        aria-label={`افتح عند ${clock(n.sec)}`}
      >
        <bdi className="mono" dir="ltr">
          {clock(n.sec)}
        </bdi>
      </button>
      {edit === null ? (
        <span style={{ flex: 1, paddingTop: 8, overflowWrap: "anywhere" }}>
          <Rich>{text}</Rich>
        </span>
      ) : (
        <form
          className="row"
          style={{ flex: 1 }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run(() => call("noteEdit", { id: n.id, text: edit }), "تم حفظ الملاحظة", false)) {
              setText(edit);
              setEdit(null);
            }
          }}
        >
          <input
            value={edit}
            onChange={(e) => setEdit(e.target.value)}
            autoFocus
            style={{ flex: "1 1 180px" }}
            aria-label="تعديل الملاحظة"
            dir="auto"
          />
          <button className="btn pri">حفظ</button>
          <button type="button" className="btn" onClick={() => setEdit(null)}>
            إلغاء
          </button>
        </form>
      )}
      {edit === null && (
        <>
          <button type="button" className="btn icon" onClick={() => setEdit(text)} aria-label="تعديل">
            <Ic n="edit" />
          </button>
          <button
            type="button"
            className="btn icon"
            onClick={async () => {
              if (await run(() => call("noteDelete", { id: n.id }), "انحذفت الملاحظة", false)) {
                setGone(true);
                onGone?.();
              }
            }}
            aria-label="حذف"
          >
            <Ic n="trash" />
          </button>
        </>
      )}
    </div>
  );
}

type SQ = { id: string; type: string; prompt: string; options: string[] };
export function SurveyForm({ itemId, qs }: { itemId: string; qs: SQ[] }) {
  const { busy, run } = useAct();
  return (
    <form
      className="card form"
      onSubmit={(e) => {
        e.preventDefault();
        const answers = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        void run(() => call("survey", { itemId, answers }), "شكرًا! وصلتنا إجاباتك");
      }}
    >
      <p className="mut" style={{ margin: 0 }}>
        دقيقة وحدة من وقتك تساعدنا نطوّر المادة.
      </p>
      {qs.map((q) => (
        <fieldset className="svq" key={q.id}>
          <legend>
            <Bd>{q.prompt}</Bd>
          </legend>
          {q.type === "rating" ? (
            <div className="stars">
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n}>
                  <input type="radio" name={q.id} value={n} required aria-label={`${n} من 5`} />
                  <span>{n}</span>
                </label>
              ))}
            </div>
          ) : q.type === "choice" ? (
            q.options.map((o) => (
              <label className="opt" key={o}>
                <input type="radio" name={q.id} value={o} required /> <Bd>{o}</Bd>
              </label>
            ))
          ) : (
            <textarea name={q.id} maxLength={1000} placeholder="اختياري" aria-label={q.prompt} />
          )}
        </fieldset>
      ))}
      <button className={`btn pri big ${busy ? "busy" : ""}`}>إرسال الاستبيان</button>
    </form>
  );
}
