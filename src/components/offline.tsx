"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { bytes, duration, fdate } from "@/lib/fmt";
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
/** صفحة المقاطع المحمّلة: كل شي فيها من الجهاز، فتشتغل بدون نت */
export function Downloads() {
  const [list, setList] = useState<Saved[] | null>(null),
    [cur, setCur] = useState<Saved | null>(null),
    [del, setDel] = useState<Saved | null>(null),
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
  return (
    <>
      {cur && (
        <div className="ofv">
          <Player
            key={cur.id}
            source={{ savedId: cur.id }}
            title={cur.title}
            start={cur.pos}
            duration={cur.duration}
          />
        </div>
      )}
      <div className="grid" style={{ gap: 10 }}>
        {list.map((v) => {
          const job = jobOf(v.id),
            why = lockOf(v);
          return (
            <div className={`card ofc ${cur?.id === v.id ? "on" : ""}`} key={v.id}>
              <button
                className="ofo"
                disabled={!!why}
                onClick={() => {
                  void savedOne(v.id).then((x) => {
                    setCur(x);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  });
                }}
              >
                <span className="tic t-video">
                  <Ic n={why && why !== "part" ? "lock" : "play"} />
                </span>
                <span style={{ flex: 1 }}>
                  <b>
                    <Bd>{v.title}</Bd>
                  </b>
                  <span className="xs mut" style={{ display: "block" }}>
                    <Bd>{v.course}</Bd> · {duration(v.duration)} · {bytes(v.size)}
                  </span>
                  <span className="xs mut" style={{ display: "block" }}>
                    {why
                      ? WHY[why]
                      : `يشتغل بدون نت لين ${fdate(new Date(v.until).toISOString().slice(0, 10))}`}
                  </span>
                </span>
              </button>
              {job && job.state !== "stop" ? (
                <Progress job={job} id={v.id} />
              ) : (
                <div className="row">
                  {why === "part" && (
                    <button className="btn s" onClick={() => void save(v.id)}>
                      <Ic n="dl" /> كمّل التحميل
                    </button>
                  )}
                  <button className="btn s" onClick={() => setDel(v)}>
                    <Ic n="trash" /> حذف من الجهاز
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {del && (
        <Confirm
          title="تحذف المقطع من جهازك؟"
          text="الدرس يبقى موجود في الموقع، وتقدر تحمّله مرة ثانية."
          yes="احذفه"
          onClose={() => setDel(null)}
          onYes={() => {
            if (cur?.id === del.id) setCur(null);
            void drop(del.id).then(() => toast("انحذف من جهازك"));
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
