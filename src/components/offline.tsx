"use client";
import { flushSync } from "react-dom";
import { fold } from "./folds";
import { below } from "./motion";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { bytes, clock, count, duration, fdate } from "@/lib/fmt";
import { shortTitle } from "@/lib/labels";
import {
  canSave,
  drop,
  inBatch,
  isApple,
  isInstalled,
  type Job,
  jobOf,
  lockOf,
  onChange,
  PAGE,
  recheck,
  saveAll,
  type Saved,
  saved,
  savedOne,
  stopAll,
} from "@/lib/offline";
import { type Piece, unkey } from "@/lib/offline-key";
import { call, Confirm, Modal, toast } from "./client";
import { Player } from "./player";
import { Sheet } from "./sheet";
import { Bd, Bar, Ic } from "./ui";

/* نسخة وحدة من حالة المحمّلات لكل الصفحة: تنقرا مرة وحدة مهما كثرت الأزرار */
type Snap = { seen: boolean; list: Saved[]; ready: Set<string> };
const NONE: Snap = { seen: false, list: [], ready: new Set() };
let snap = NONE,
  off: (() => void) | null = null,
  reading = false,
  again = false;
const subs = new Set<() => void>();
async function read() {
  if (reading) return void (again = true);
  reading = true;
  const list = await saved().catch(() => []);
  reading = false;
  // الدرس محمّل، أو واحد من فيديوهات حله
  snap = {
    seen: true,
    list,
    ready: new Set(list.filter((v) => v.ready).flatMap((v) => [v.id, unkey(v.id).itemId])),
  };
  subs.forEach((f) => f());
  if (again) {
    again = false;
    void read();
  }
}
const sub = (f: () => void) => {
  subs.add(f);
  off ??= onChange(() => void read());
  if (!snap.seen) void read();
  return () => {
    subs.delete(f);
    if (subs.size) return;
    off?.();
    off = null;
    snap = NONE;
  };
};
const useSnap = () =>
  useSyncExternalStore(
    sub,
    () => snap,
    () => NONE,
  );
/** كلمة «محمّل» جنب الدرس في الفهرس */
/** «محمّل» جنب كل مقطع محفوظ في هذا الجهاز، في كل القوائم. ستايل واحد بدل مكوّن في كل سطر */
export function SavedMarks() {
  const { ready } = useSnap(),
    l = [...ready].filter((x) => /^[0-9a-f-]{36}$/.test(x));
  return l.length ? (
    <style>{`${l.map((x) => `[data-sv="${x}"]::after`).join(",")}{content:" · محمّل";color:var(--ok)}`}</style>
  ) : null;
}

const Going = ({
  text,
  size,
  pct,
  stop,
  tip = true,
}: {
  text: string;
  size: number;
  pct: number;
  stop: () => void;
  tip?: boolean;
}) => (
  <div className="ofp" role="status">
    <div className="row">
      <span className="sm" style={{ flex: 1 }}>
        {text}
        {size > 0 && <span className="mut"> ({bytes(size)})</span>}
      </span>
      <button type="button" className="btn s" onClick={stop}>
        إيقاف
      </button>
    </div>
    <Bar p={pct} />
    {tip && <p className="xs mut">خل الموقع مفتوح لين يخلص، وتنقّل فيه عادي.</p>}
  </div>
);
const Progress = ({ job, id }: { job: Job; id: string }) => (
  <Going
    text={
      job.state === "queue"
        ? "ينتظر دوره"
        : job.state === "wait"
          ? "النت ضعيف، نحاول نكمّل…"
          : `يتحمّل ${job.pct}%`
    }
    size={job.size}
    pct={job.pct}
    stop={() => stopAll([id])}
  />
);
/** قبل أول تحميل: الجهاز يدعم؟ والآيفون مضيف الموقع لشاشته؟ */
function useGate() {
  const [go, setGo] = useState<(() => void) | null>(null);
  const ask = (run: () => void) => {
    if (!canSave()) toast("حدّث نظام جوالك أو متصفحك عشان يشتغل التحميل.", true);
    else if (isApple() && !isInstalled()) setGo(() => run);
    else run();
  };
  const box = go && (
    <Modal title="قبل ما تحمّل" onClose={() => setGo(null)}>
      <p>ضيف الموقع لشاشة جوالك أول، وحمّل من الأيقونة. كذا المقاطع تبقى محفوظة وما يمسحها سفاري.</p>
      <ol className="ofs">
        <li>
          اضغط زر المشاركة{" "}
          <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 15V3M8 7l4-4 4 4M8 10H5v11h14V10h-3" />
          </svg>{" "}
          في سفاري أو كروم. لو ما شفته، تلقاه داخل النقاط الثلاث.
        </li>
        <li>اختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).</li>
        <li>افتح ديتيلز من الأيقونة، وسجّل دخولك، وارجع لنفس المكان.</li>
      </ol>
      <div className="row">
        <button type="button" className="btn pri" onClick={() => setGo(null)}>
          تمام
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setGo(null);
            go();
          }}
        >
          حمّل هنا وبس
        </button>
      </div>
      <p className="xs mut" style={{ marginTop: 10 }}>
        لو حمّلت هنا، المقاطع ما تطلع لك في التطبيق، والمتصفح يمسحها إذا ما فتحت الموقع 7 أيام.
      </p>
    </Modal>
  );
  return { ask, box };
}

/** زر التحميل تحت الفيديو */
export function SaveVideo({ id }: { id: string }) {
  const s = useSnap(),
    { ask, box } = useGate();
  if (!s.seen) return null;
  const v = s.list.find((x) => x.id === id),
    job = jobOf(id);
  if (job && job.state !== "stop") return <Progress job={job} id={id} />;
  if (v?.ready)
    return (
      <Link className="btn soft ofl" href={PAGE}>
        <Ic n="check" /> محمّل، شوف مقاطعك المحمّلة
      </Link>
    );
  return (
    <>
      <button type="button" className="btn" onClick={() => ask(() => void saveAll([id]))}>
        <Ic n="dl" /> {v ? "كمّل التحميل" : "تحميل للمشاهدة بدون نت"}
      </button>
      {job?.error && (
        <p className="ofe sm" role="alert">
          {job.error}
        </p>
      )}
      {box}
    </>
  );
}

const pieces = (n: number) => count(n, "مقطع واحد", "مقطعين", "مقاطع", "مقطع");
/** أول سطر داخل أي خانة في المادة: يحمّل مقاطعها كلها أو اللي يختاره منها */
export function SaveSection({ list, name }: { list: Piece[]; name: string }) {
  const s = useSnap(),
    { ask, box } = useGate(),
    [size, setSize] = useState<Record<string, number> | null>(null),
    [sheet, setSheet] = useState(false),
    at = useRef<HTMLDivElement>(null);
  // الحجم ينحسب أول ما يفتح الخانة، مو مع فتح الصفحة
  useEffect(() => {
    const o = new IntersectionObserver((e) => {
      if (!e.some((x) => x.isIntersecting)) return;
      o.disconnect();
      void call("offlineSizes", { keys: list.map((x) => x.k) }).then(setSize, () => {});
    });
    o.observe(at.current!);
    return () => o.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const sum = (l: Piece[]) => (size ? l.reduce((a, x) => a + (size[x.k] ?? 0), 0) : 0),
    left = list.filter((x) => !s.ready.has(x.k)),
    jobs = list.flatMap((x) => jobOf(x.k) ?? []),
    live = jobs.filter((j) => j.state !== "stop"),
    err = jobs.find((j) => j.error)?.error,
    mine = list.filter((x) => inBatch(x.k)),
    got = mine.filter((x) => s.ready.has(x.k)).length,
    now = live.find((j) => j.state !== "queue");
  const body = live.length ? (
    <div className="ofsec">
      <Going
        text={
          !now
            ? "تنتظر دورها"
            : now.state === "wait"
              ? "النت ضعيف، نحاول نكمّل…"
              : `يتحمّل ${Math.min(got + 1, mine.length)} من ${mine.length}`
        }
        size={
          s.list.filter((v) => v.ready && mine.some((x) => x.k === v.id)).reduce((a, v) => a + v.size, 0) +
          (now?.size ?? 0)
        }
        pct={((got + (now?.pct ?? 0) / 100) / Math.max(1, mine.length)) * 100}
        stop={() => stopAll(list.map((x) => x.k))}
      />
    </div>
  ) : !left.length ? (
    <Link className="ofrow ok" href={PAGE}>
      <Ic n="check" />
      <span className="oft">
        <b>المقاطع محمّلة</b>
        <span className="xs mut">{pieces(list.length)}، تشتغل بدون نت</span>
      </span>
      <span className="sm mut">شوفها</span>
      <Ic n="next" />
    </Link>
  ) : (
    <>
      <button type="button" className="ofrow" onClick={() => ask(() => setSheet(true))}>
        <Ic n="dl" />
        <span className="oft">
          <b>{left.length < list.length ? "حمّل باقي المقاطع" : "حمّل المقاطع"}</b>
          <span className="xs mut">
            {pieces(left.length)}
            {sum(left) > 0 && ` · حوالي ${bytes(sum(left))}`}
          </span>
        </span>
      </button>
      {err && (
        <p className="ofe sm ofsec" role="alert">
          {err}
        </p>
      )}
    </>
  );
  return (
    <div ref={at}>
      {body}
      {box}
      {sheet && <Choose name={name} list={left} sum={sum} onClose={() => setSheet(false)} />}
    </div>
  );
}
/** يختار وش يحمّل من الخانة: الشرح واللابات محددة، والتتوريال يحددها لو يبيها */
function Choose({
  name,
  list,
  sum,
  onClose,
}: {
  name: string;
  list: Piece[];
  sum: (l: Piece[]) => number;
  onClose: () => void;
}) {
  const dirs = groups(list, (x) => x.f),
    extra = (f: string) => /توتوريال|تتوريال|tutorial/i.test(f),
    [on, setOn] = useState(
      () => new Set(dirs.map(([f]) => f).filter((f) => !extra(f) || dirs.every(([x]) => extra(x)))),
    ),
    [room, setRoom] = useState(Infinity);
  useEffect(() => {
    void navigator.storage
      ?.estimate?.()
      .then((e) => setRoom((e.quota ?? Infinity) - (e.usage ?? 0)))
      .catch(() => {});
  }, []);
  const pick = list.filter((x) => on.has(x.f)),
    need = sum(pick);
  return (
    <Sheet label="وش تبي تحمّل؟" tone="fit" onClose={onClose}>
      <div className="ofch">
        <p className="sm mut">
          <Bd>{name}</Bd>
          {dirs.length > 1 && <span style={{ display: "block" }}>شيل اللي ما تحتاجه عشان توفّر مساحة.</span>}
        </p>
        {dirs.map(([f, l]) => (
          <label key={f}>
            {dirs.length > 1 && (
              <input
                type="checkbox"
                checked={on.has(f)}
                onChange={() => {
                  const x = new Set(on);
                  if (!x.delete(f)) x.add(f);
                  setOn(x);
                }}
              />
            )}
            <b>
              <Bd>{f || (dirs.length > 1 ? "بدون مجلد" : "كل المقاطع")}</Bd>
            </b>
            <span className="sm mut">
              {pieces(l.length)}
              {sum(l) > 0 && ` · ${bytes(sum(l))}`}
            </span>
          </label>
        ))}
        {need > room && (
          <p className="ofe sm" role="alert">
            المساحة المتاحة للموقع في جهازك ما تكفي. اختر أقل، أو فضّ مساحة.
          </p>
        )}
        <button
          type="button"
          className="btn pri big"
          disabled={!pick.length}
          onClick={() => {
            onClose();
            void saveAll(pick.map((x) => x.k));
          }}
        >
          <Ic n="dl" /> حمّل {pick.length ? pieces(pick.length) : ""}
          {need > 0 && ` (${bytes(need)})`}
        </button>
      </div>
    </Sheet>
  );
}

const WHY = {
  ended: "انتهت مدته. افتح الموقع والنت شغّال عشان يتجدد إذا اشتراكك ساري.",
  clock: "تاريخ جوالك متغيّر. افتح الموقع والنت شغّال مرة وحدة.",
  part: "ما اكتمل تحميله.",
};
const total = (l: Saved[]) => bytes(l.reduce((a, v) => a + v.size, 0)),
  byPlace = (a: Saved, b: Saved) => (a.place?.order ?? 1e6) - (b.place?.order ?? 1e6);
/** يجمّع بنفس ترتيب القائمة */
function groups<T>(list: T[], key: (x: T) => string) {
  const m = new Map<string, T[]>();
  for (const x of list) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return [...m];
}
/** صفحة المقاطع المحمّلة: مادة، ثم تشابتر، ثم دروسه بترتيب المادة. كل شي فيها من الجهاز فتشتغل بدون نت */
export function Downloads() {
  const { seen, list } = useSnap(),
    [cur, setCur] = useState<Saved | null>(null),
    [del, setDel] = useState<Saved[] | null>(null),
    [course, setCourse] = useState("");
  useEffect(() => {
    const ask = () => void recheck(true).catch(() => {});
    ask();
    window.addEventListener("online", ask);
    return () => window.removeEventListener("online", ask);
  }, []);
  if (!seen) return null;
  if (!list.length)
    return (
      <div className="card empty nw">
        ما حمّلت أي مقطع للحين. افتح الدرس واضغط «تحميل للمشاهدة بدون نت»، ويطلع لك هنا.
        {isApple() && isInstalled() && (
          <p style={{ margin: "10px 0 0" }}>
            حمّلت من سفاري أو كروم؟ الآيفون يفصلها عن التطبيق، فحمّلها مرة ثانية من هنا.
          </p>
        )}
      </div>
    );
  const play = (v: Saved) =>
    void savedOne(v.id).then((x) => {
      setCur(x);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  const last = list.filter((v) => v.seen && v.pos > 0 && !lockOf(v)).sort((a, b) => b.seen! - a.seen!)[0],
    all = groups([...list].sort(byPlace), (v) => v.place?.course ?? "").sort((a, b) =>
      a[0].localeCompare(b[0]),
    ),
    name = all.some(([k]) => k === course) ? course : (last?.place?.course ?? "") || all[0][0],
    mine = (all.find(([k]) => k === name) ?? all[0])[1],
    chapters = groups(mine, (v) => v.place?.section ?? ""),
    ready = mine.filter((v) => !lockOf(v)),
    next = cur && ready[ready.findIndex((v) => v.id === cur.id) + 1],
    // نفس التاريخ للكل؟ نكتبه مرة وحدة فوق بدل ما يتكرر مع كل مقطع
    until = ready.length ? Math.min(...ready.map((v) => v.until)) : 0;
  /** ينطوي مكانه بهدوء أول، وبعدها ينحذف من الجهاز */
  const remove = async (l: Saved[]) => {
    const ids = new Set(l.map((v) => v.id)),
      all = (e: Element) => {
        const r = [...e.querySelectorAll<HTMLElement>("[data-vid]")];
        return r.length > 0 && r.every((x) => ids.has(x.dataset.vid!));
      };
    stopAll([...ids]);
    // آخر واحد في مجلده أو قسمه؟ ينطوي المجلد أو القسم كله
    let e = [...document.querySelectorAll<HTMLElement>(".ofg [data-vid]")].find((x) =>
      ids.has(x.dataset.vid!),
    );
    while (e && !e.matches(".ofg") && e.parentElement && all(e.parentElement)) e = e.parentElement;
    await new Promise((r) => setTimeout(r, 140));
    const shut = (x: HTMLElement) => new Promise<void>((ok) => fold(x, false, ok)),
      player = cur && ids.has(cur.id) ? document.querySelector<HTMLElement>(".ofv") : null;
    if (player) await shut(player);
    if (e) await shut(e);
    try {
      await Promise.all(l.map((v) => drop(v.id)));
      if (player) {
        // بطاقة «كمّل من حيث وقفت» ترجع مكان المشغل: تتوسع بهدوء
        flushSync(() => setCur(null));
        const go = document.querySelector<HTMLElement>(".ofgo");
        if (go) fold(go, true);
      }
      toast("انحذف من جهازك");
    } catch {
      if (e) e.style.display = "";
      if (player) player.style.display = "";
      toast("تعذّر الحذف. حاول مرة ثانية.", true);
    }
  };
  const row = (v: Saved) => {
    const job = jobOf(v.id),
      busy = job && job.state !== "stop",
      why = lockOf(v),
      done = v.duration ? Math.min(100, (v.pos / v.duration) * 100) : 0;
    return (
      <div className={`ofr ${cur?.id === v.id ? "on" : ""}`} key={v.id} data-vid={v.id}>
        <div className="ofl2">
          <button type="button" className="ofo" disabled={!!why} onClick={() => play(v)}>
            <span className="tic t-video">
              <Ic n={why && why !== "part" ? "lock" : why ? "dl" : "play"} />
            </span>
            <span className="oft">
              <b>
                <Bd>{shortTitle(v.title)}</Bd>
              </b>
              <span className="xs mut">
                {duration(v.duration)} · {bytes(v.size)}
              </span>
              {why && !busy && <span className="xs ofw">{WHY[why]}</span>}
              {!why && done > 1 && (
                <i className="ofb" aria-label={`شفت ${Math.round(done)}%`}>
                  <i style={{ width: `${done}%` }} />
                </i>
              )}
            </span>
          </button>
          {why === "part" && !busy && (
            <button type="button" className="btn s" onClick={() => void saveAll([v.id])}>
              كمّل
            </button>
          )}
          {!busy && (
            <button
              type="button"
              className="ofx"
              onClick={() => setDel([v])}
              aria-label={`حذف ${shortTitle(v.title)} من الجهاز`}
            >
              <Ic n="trash" />
            </button>
          )}
        </div>
        {busy && <Progress job={job} id={v.id} />}
      </div>
    );
  };
  return (
    <>
      {cur ? (
        <div className="ofv">
          <Player
            key={cur.id}
            source={{ savedId: cur.id }}
            title={shortTitle(cur.title)}
            start={cur.pos >= cur.duration - 5 ? 0 : cur.pos}
            duration={cur.duration}
          />
          <div className="row">
            <b style={{ flex: 1, minWidth: 0 }}>
              <Bd>{shortTitle(cur.title)}</Bd>
            </b>
            {next && (
              <button type="button" className="btn s" onClick={() => play(next)}>
                المقطع التالي <Ic n="next" />
              </button>
            )}
          </div>
        </div>
      ) : (
        last &&
        last.pos < last.duration - 5 &&
        list.length > 1 && (
          <button type="button" className="card ofo ofgo" onClick={() => play(last)}>
            <span className="tic t-video">
              <Ic n="play" />
            </span>
            <span className="oft">
              <span className="xs mut">كمّل من حيث وقفت</span>
              <b>
                <Bd>{shortTitle(last.title)}</Bd>
              </b>
            </span>
            <span className="sm mut" dir="ltr">
              {clock(last.pos)}
            </span>
          </button>
        )
      )}
      {all.length > 1 && (
        <div className="ofcs" role="group" aria-label="المواد">
          {all.map(([k, l]) => (
            <button
              type="button"
              key={k}
              aria-pressed={k === name}
              onClick={(e) => {
                const box = e.currentTarget.parentElement!;
                flushSync(() => setCourse(k));
                if (k !== name) below(box);
              }}
            >
              <Bd>{k || "مقاطع ثانية"}</Bd> <small>{l.length}</small>
            </button>
          ))}
        </div>
      )}
      <p className="sm mut ofsum">
        {pieces(mine.length)} · {total(mine)}
        {until > 0 && ` · تشتغل بدون نت لين ${fdate(new Date(until))}`}
      </p>
      {isApple() && !isInstalled() && (
        <p className="alert info sm" style={{ margin: 0 }}>
          هذي محفوظة في المتصفح بس، وما تطلع في أيقونة ديتيلز. تبيها هناك؟ افتح الأيقونة وحمّلها منها.
        </p>
      )}
      <div className="ofg" key={name}>
        {chapters.map(([title, l]) => {
          const p = l[0].place,
            dirs = groups(l, (v) => v.place?.folder ?? ""),
            short = p?.number != null ? (title.split("|")[1]?.trim() ?? title) : title;
          return (
            <details className="card ofk" key={title}>
              <summary>
                {p?.number != null && <span className="ofn">{p.number}</span>}
                <span className="oft">
                  <b>
                    <Bd>{short || "مقاطع محمّلة"}</Bd>
                  </b>
                  <span className="xs mut">
                    {pieces(l.length)} · {total(l)}
                  </span>
                </span>
                <span className="chev">
                  <Ic n="chev" />
                </span>
              </summary>
              <div className="ofkb">
                {dirs.map(([d, x]) => (
                  <div key={d}>
                    {d && dirs.length > 1 && <h4 className="ofd">{d}</h4>}
                    {x.map(row)}
                  </div>
                ))}
                {l.length > 1 && (
                  <button type="button" className="ofall" onClick={() => setDel(l)}>
                    <Ic n="trash" /> حذف {pieces(l.length)} من الجهاز
                  </button>
                )}
              </div>
            </details>
          );
        })}
      </div>
      {del && (
        <Confirm
          title={del.length > 1 ? `تحذف ${pieces(del.length)} من جهازك؟` : "تحذف المقطع من جهازك؟"}
          text={`يفضى لك ${total(del)}. الدروس تبقى في الموقع، وتقدر تحمّلها مرة ثانية.`}
          yes="احذف"
          onClose={() => setDel(null)}
          onYes={() => {
            void remove(del);
            setDel(null);
          }}
        />
      )}
    </>
  );
}
/** سطر في لوحة الطالب، يظهر بس إذا عنده مقاطع محمّلة */
export function SavedLink() {
  const n = useSnap().list.length;
  if (!n) return null;
  return (
    <Link className="file" href={PAGE} style={{ color: "var(--ink)" }}>
      <span className="tic t-video">
        <Ic n="dl" />
      </span>
      <span style={{ flex: 1 }}>
        المقاطع المحمّلة
        <span className="xs mut" style={{ display: "block" }}>
          تشتغل بدون نت
        </span>
      </span>
      <Ic n="next" />
    </Link>
  );
}
