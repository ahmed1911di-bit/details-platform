"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { bytes, clock, count, duration, fdate } from "@/lib/fmt";
import { shortTitle } from "@/lib/labels";
import {
  canSave,
  drop,
  isApple,
  isInstalled,
  type Job,
  jobOf,
  lockOf,
  onChange,
  PAGE,
  pause,
  recheck,
  save,
  type Saved,
  saved,
  savedOne,
} from "@/lib/offline";
import { Confirm, Modal, toast } from "./client";
import { Player } from "./player";
import { Bd, Bar, Ic } from "./ui";

/** حالة مقطع واحد: محفوظ، أو يتحمّل الحين */
function useOne(id: string) {
  const [v, setV] = useState<Saved | null>(null),
    [job, setJob] = useState<Job | null>(null),
    [seen, setSeen] = useState(false);
  useEffect(() => {
    const f = () => {
      setJob(jobOf(id));
      void savedOne(id)
        .then(setV)
        .catch(() => {})
        .finally(() => setSeen(true));
    };
    f();
    return onChange(f);
  }, [id]);
  return { v, job, seen };
}
const Progress = ({ job, id }: { job: Job; id: string }) => (
  <div className="ofp" role="status">
    <div className="row">
      <span className="sm" style={{ flex: 1 }}>
        {job.state === "wait" ? "النت ضعيف، نحاول نكمّل…" : `يتحمّل ${job.pct}%`}
        {job.size > 0 && <span className="mut"> ({bytes(job.size)})</span>}
      </span>
      <button className="btn s" onClick={() => pause(id)}>
        إيقاف
      </button>
    </div>
    <Bar p={job.pct} />
    <p className="xs mut">خل الصفحة مفتوحة لين يخلص. تقدر تتنقل داخل الموقع عادي.</p>
  </div>
);

/** زر التحميل تحت الفيديو */
export function SaveVideo({ id }: { id: string }) {
  const { v, job, seen } = useOne(id),
    [how, setHow] = useState(false),
    [ok, setOk] = useState(true);
  useEffect(() => setOk(canSave()), []);
  if (!seen) return null;
  const go = () => {
    setHow(false);
    void save(id);
  };
  if (job && job.state !== "stop") return <Progress job={job} id={id} />;
  if (v?.ready)
    return (
      <Link className="btn soft ofl" href={PAGE}>
        <Ic n="check" /> محمّل، شوف مقاطعك المحمّلة
      </Link>
    );
  return (
    <>
      <button
        className="btn"
        onClick={() => {
          if (!ok) return toast("حدّث نظام جوالك أو متصفحك عشان يشتغل التحميل.", true);
          if (isApple() && !isInstalled()) return setHow(true);
          go();
        }}
      >
        <Ic n="dl" /> {v ? "كمّل التحميل" : "تحميل للمشاهدة بدون نت"}
      </button>
      {job?.error && (
        <p className="ofe sm" role="alert">
          {job.error}
        </p>
      )}
      {how && (
        <Modal title="قبل ما تحمّل" onClose={() => setHow(false)}>
          <p>ضيف الموقع لشاشة جوالك أول، وحمّل من الأيقونة. كذا المقاطع تبقى محفوظة وما يمسحها سفاري.</p>
          <ol className="ofs">
            <li>
              اضغط زر المشاركة{" "}
              <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 15V3M8 7l4-4 4 4M8 10H5v11h14V10h-3" />
              </svg>{" "}
              في سفاري. لو ما شفته، تلقاه داخل النقاط الثلاث.
            </li>
            <li>اختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).</li>
            <li>افتح ديتيلز من الأيقونة، وسجّل دخولك، وارجع لهذا الدرس.</li>
          </ol>
          <div className="row">
            <button className="btn pri" onClick={() => setHow(false)}>
              تمام
            </button>
            <button className="btn" onClick={go}>
              حمّل هنا وبس
            </button>
          </div>
          <p className="xs mut" style={{ marginTop: 10 }}>
            لو حمّلت هنا، سفاري يمسح المقطع إذا ما فتحت الموقع 7 أيام.
          </p>
        </Modal>
      )}
    </>
  );
}

const WHY = {
  ended: "انتهت مدته. افتح الموقع والنت شغّال عشان يتجدد إذا اشتراكك ساري.",
  clock: "تاريخ جوالك متغيّر. افتح الموقع والنت شغّال مرة وحدة.",
  part: "ما اكتمل تحميله.",
};
const pieces = (n: number) => count(n, "مقطع واحد", "مقطعين", "مقاطع", "مقطع"),
  total = (l: Saved[]) => bytes(l.reduce((a, v) => a + v.size, 0)),
  byPlace = (a: Saved, b: Saved) => (a.place?.order ?? 1e6) - (b.place?.order ?? 1e6);
/** يجمّع بنفس ترتيب القائمة */
function groups<T>(list: T[], key: (x: T) => string) {
  const m = new Map<string, T[]>();
  for (const x of list) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return [...m];
}
/** صفحة المقاطع المحمّلة: مادة، ثم تشابتر، ثم دروسه بترتيب المادة. كل شي فيها من الجهاز فتشتغل بدون نت */
export function Downloads() {
  const [list, setList] = useState<Saved[] | null>(null),
    [cur, setCur] = useState<Saved | null>(null),
    [del, setDel] = useState<Saved[] | null>(null),
    [course, setCourse] = useState(""),
    [, bump] = useState(0);
  useEffect(() => {
    const f = () => {
      bump((n) => n + 1);
      void saved()
        .then(setList)
        .catch(() => setList([]));
    };
    f();
    const ask = () => void recheck(true).catch(() => {}),
      off = onChange(f);
    ask();
    window.addEventListener("online", ask);
    return () => {
      off();
      window.removeEventListener("online", ask);
    };
  }, []);
  if (!list) return null;
  if (!list.length)
    return (
      <div className="card empty">
        ما حمّلت أي مقطع للحين. افتح الدرس واضغط «تحميل للمشاهدة بدون نت»، ويطلع لك هنا.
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
    few = mine.length <= 5 || chapters.length === 1,
    ready = mine.filter((v) => !lockOf(v)),
    next = cur && ready[ready.findIndex((v) => v.id === cur.id) + 1],
    // نفس التاريخ للكل؟ نكتبه مرة وحدة فوق بدل ما يتكرر مع كل مقطع
    until = ready.length ? Math.min(...ready.map((v) => v.until)) : 0;
  const row = (v: Saved) => {
    const job = jobOf(v.id),
      busy = job && job.state !== "stop",
      why = lockOf(v),
      done = v.duration ? Math.min(100, (v.pos / v.duration) * 100) : 0;
    return (
      <div className={`ofr ${cur?.id === v.id ? "on" : ""}`} key={v.id}>
        <div className="ofl2">
          <button className="ofo" disabled={!!why} onClick={() => play(v)}>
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
            <button className="btn s" onClick={() => void save(v.id)}>
              كمّل
            </button>
          )}
          {!busy && (
            <button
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
              <button className="btn s" onClick={() => play(next)}>
                المقطع التالي <Ic n="next" />
              </button>
            )}
          </div>
        </div>
      ) : (
        last &&
        last.pos < last.duration - 5 &&
        list.length > 1 && (
          <button className="card ofo ofgo" onClick={() => play(last)}>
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
            <button key={k} aria-pressed={k === name} onClick={() => setCourse(k)}>
              <Bd>{k || "مقاطع ثانية"}</Bd> <small>{l.length}</small>
            </button>
          ))}
        </div>
      )}
      <p className="sm mut ofsum">
        {pieces(mine.length)} · {total(mine)}
        {until > 0 && ` · تشتغل بدون نت لين ${fdate(new Date(until))}`}
      </p>
      <div className="ofg" key={name}>
        {chapters.map(([title, l]) => {
          const p = l[0].place,
            dirs = groups(l, (v) => v.place?.folder ?? ""),
            short = p?.number != null ? (title.split("|")[1]?.trim() ?? title) : title;
          return (
            <details
              className="card ofk"
              key={title}
              open={few || l.some((v) => v.id === cur?.id || jobOf(v.id)) || undefined}
            >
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
                  <button className="ofall" onClick={() => setDel(l)}>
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
            if (del.some((v) => v.id === cur?.id)) setCur(null);
            del.forEach((v) => pause(v.id));
            void Promise.all(del.map((v) => drop(v.id))).then(() => toast("انحذف من جهازك"));
            setDel(null);
          }}
        />
      )}
    </>
  );
}
/** سطر في لوحة الطالب، يظهر بس إذا عنده مقاطع محمّلة */
export function SavedLink() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const f = () =>
      void saved().then(
        (l) => setN(l.length),
        () => {},
      );
    f();
    return onChange(f);
  }, []);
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
