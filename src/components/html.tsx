"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { HTML_SANDBOX, HTML_STATE_MAX } from "@/lib/html";
import { call, Confirm, toast } from "./client";
import { Ic } from "./ui";

type State = Record<string, string>;
const isState = (x: unknown): x is State =>
  !!x &&
  typeof x === "object" &&
  !Array.isArray(x) &&
  Object.values(x).every((v) => typeof v === "string") &&
  JSON.stringify(x).length <= HTML_STATE_MAX * 2;
const local = {
  key: (i: string) => `html:${i}`,
  get(i: string): State | null {
    try {
      const x = JSON.parse(localStorage.getItem(this.key(i)) ?? "null");
      return isState(x) ? x : null;
    } catch {
      return null;
    }
  },
  set(i: string, s: State | null) {
    try {
      if (s && Object.keys(s).length) localStorage.setItem(this.key(i), JSON.stringify(s));
      else localStorage.removeItem(this.key(i));
    } catch {
      /* التخزين مقفل في المتصفح */
    }
  },
};

/** ملف HTML مرفوع يظهر كجزء من صفحة الدرس، داخل إطار معزول */
export function HtmlView({
  itemId,
  mediaId,
  title,
  download,
}: {
  itemId: string;
  mediaId: string;
  title: string;
  download: boolean;
}) {
  const ref = useRef<HTMLIFrameElement>(null),
    [url, setUrl] = useState(""),
    [err, setErr] = useState(false),
    [n, again] = useState(0),
    [h, setH] = useState(0),
    [full, setFull] = useState(false);
  const [some, setSome] = useState(false),
    [ask, setAsk] = useState(false),
    first = useRef<State>({}),
    user = useRef(false),
    next = useRef<State | null>(null),
    timer = useRef<ReturnType<typeof setTimeout>>(undefined),
    warned = useRef(false);

  /** يحفظ آخر نسخة: للطالب في حسابه، وللزائر في متصفحه */
  const flush = useCallback(
    async (leaving = false) => {
      clearTimeout(timer.current);
      const data = next.current;
      if (!data) return;
      next.current = null;
      if (!user.current) return local.set(itemId, data);
      try {
        await call("htmlSave", { itemId, data }, leaving && JSON.stringify(data).length < 20_000);
        warned.current = false;
      } catch (e) {
        next.current ??= data;
        if (!warned.current && !leaving) {
          warned.current = true;
          toast(`ما انحفظ تقدمك: ${(e as Error).message}`, true);
        }
        if (!leaving) timer.current = setTimeout(() => void flush(), 10_000);
      }
    },
    [itemId],
  );
  useEffect(() => {
    const hide = () => {
        if (document.visibilityState === "hidden") void flush(true);
      },
      bye = () => void flush(true);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", bye);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", bye);
      void flush(true);
      clearTimeout(timer.current);
    };
  }, [flush]);
  useEffect(() => {
    let dead = false;
    setErr(false);
    setUrl("");
    setH(0);
    Promise.all([call("file", { itemId, mediaId, download: false }), call("htmlLoad", { itemId })]).then(
      ([f, s]) => {
        if (dead) return;
        user.current = s.user;
        const mine = local.get(itemId);
        first.current = s.data ?? mine ?? {};
        if (s.user && mine) {
          if (!s.data) {
            next.current = mine;
            void flush();
          }
          local.set(itemId, null);
        } // تقدمه وهو زائر ينتقل لحسابه
        setSome(Object.keys(first.current).length > 0);
        setUrl(f.url);
      },
      () => {
        if (!dead) setErr(true);
      },
    );
    return () => {
      dead = true;
    };
  }, [itemId, mediaId, n, flush]);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      const f = ref.current,
        m = e.data as {
          details?: string;
          h?: number;
          y?: number;
          frame?: number;
          esc?: number;
          store?: unknown;
        } | null;
      if (!f || e.source !== f.contentWindow || m?.details !== "html") return;
      if (m.store !== undefined) {
        if (!isState(m.store)) return;
        next.current = m.store;
        setSome(Object.keys(m.store).length > 0);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void flush(), 800);
      } else if (m.frame) setH(0);
      else if (m.esc) setFull(false);
      else if (Number.isFinite(m.h)) setH(Math.min(60_000, Math.max(120, m.h!)));
      else if (Number.isFinite(m.y)) {
        const box = f.parentElement!;
        if (box.scrollHeight > box.clientHeight + 1)
          box.scrollTo({ top: f.offsetTop + m.y!, behavior: "smooth" });
        else
          window.scrollTo({
            top: window.scrollY + f.getBoundingClientRect().top + m.y! - 80,
            behavior: "smooth",
          });
      }
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [flush]);
  useEffect(() => {
    if (!full) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
    };
    window.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = "";
    };
  }, [full]);
  const restart = async () => {
    next.current = {};
    await flush();
    local.set(itemId, null);
    setAsk(false);
    again((x) => x + 1);
  };
  const save = async () => {
    try {
      window.location.href = (await call("file", { itemId, mediaId, download: true })).url;
      toast("بدأ التحميل");
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  if (err)
    return (
      <div className="card empty">
        <p>تعذّر عرض الصفحة.</p>
        <button type="button" className="btn" onClick={() => again(n + 1)}>
          حاول مرة ثانية
        </button>
      </div>
    );
  return (
    <div className={`htmlv ${full ? "full" : ""}`}>
      <div className="hbar">
        <b className="sm ttl">{full ? <bdi>{title}</bdi> : null}</b>
        {some && (
          <button type="button" className="btn s" onClick={() => setAsk(true)}>
            <Ic n="repeat" /> ابدأ من جديد
          </button>
        )}
        {download && (
          <button type="button" className="btn s" onClick={save}>
            <Ic n="dl" /> تحميل
          </button>
        )}
        <button type="button" className="btn s" onClick={() => setFull(!full)}>
          {full ? (
            <>
              <Ic n="x" /> إغلاق
            </>
          ) : (
            <>
              <Ic n="full" /> تكبير
            </>
          )}
        </button>
      </div>
      <div className="hbox">
        {url ? (
          <iframe
            key={url}
            name={JSON.stringify({ details: first.current })}
            ref={ref}
            src={url}
            title={title}
            sandbox={HTML_SANDBOX}
            allow="clipboard-write *; fullscreen *"
            referrerPolicy="no-referrer"
            className={h ? "" : "fr"}
            style={h ? { height: h } : undefined}
          />
        ) : (
          <div className="sk" style={{ height: 420 }} role="status" aria-label="جاري فتح الصفحة" />
        )}
      </div>
      {ask && (
        <Confirm
          title="ابدأ من جديد"
          text="ينمسح تقدمك المحفوظ في هذه الصفحة وما يرجع."
          yes="امسح وابدأ من جديد"
          onClose={() => setAsk(false)}
          onYes={() => void restart()}
        />
      )}
    </div>
  );
}
