"use client";
import type Hls from "hls.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { clock } from "@/lib/fmt";
import { call, type CallError, toast } from "./client";
import { keepPos, localLoader, localUrl, lockOf, savedOne } from "@/lib/offline";
import { VideoState } from "./video-state";
import { Bd, Ic } from "./ui";

type Stamp = { sec: number; label: string };
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
/** السرعة اللي اختارها تبقى لكل الفيديوهات على جهازه */
const RKEY = "vrate";
const keptRate = () => {
  try {
    const r = +(localStorage.getItem(RKEY) ?? 1);
    return SPEEDS.includes(r) ? r : 1;
  } catch {
    return 1;
  }
};
/** كم ثانية يقدّم ويرجع، وتنحفظ مثل السرعة */
const STEPS = [5, 10, 15, 30],
  SKEY = "vstep";
const keptStep = () => {
  try {
    const s = +(localStorage.getItem(SKEY) ?? 10);
    return STEPS.includes(s) ? s : 10;
  } catch {
    return 10;
  }
};
/** سهم دائري داخله عدد الثواني */
const Turn = ({ n, fw }: { n: number; fw?: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M12 5a7.5 7.5 0 1 1-7.1 5.1M12 1.8 8.6 5 12 8.2"
      transform={fw ? "matrix(-1 0 0 1 24 0)" : undefined}
    />
    <text x="12" y="15.3">
      {n}
    </text>
  </svg>
);
const BUCKET = 10;
/** قناة بسيطة بين المشغّل وبقية الصفحة (الملاحظات والفواصل) */
export const playerNow = () => (window as unknown as { __pt?: number }).__pt ?? 0;
export const seekTo = (sec: number) => window.dispatchEvent(new CustomEvent("player-seek", { detail: sec }));

/** آخر مكان وقف عنده كل درس في هذه الجلسة: أدق من صفحة محمّلة من قبل */
const LAST = new Map<string, number>();
export function Player({
  source,
  title,
  stamps = [],
  start: given = 0,
  exact,
  track,
  duration = 0,
}: {
  source:
    { itemId: string; mediaId?: string } | { introId: string } | { savedId: string } | { assetId: string };
  title: string;
  stamps?: Stamp[];
  start?: number;
  track?: string;
  duration?: number;
  /** جاي من رابط فيه دقيقة محددة */ exact?: boolean;
}) {
  const [start] = useState(() => (!exact && track ? LAST.get(track) : undefined) ?? given);
  const box = useRef<HTMLDivElement>(null),
    vid = useRef<HTMLVideoElement>(null),
    hls = useRef<Hls | null>(null);
  const [on, setOn] = useState(false),
    [t, setT] = useState(start),
    [len, setLen] = useState(duration),
    [buf, setBuf] = useState(0);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle"),
    [err, setErr] = useState(""),
    [code, setCode] = useState(-1),
    [idle, setIdle] = useState(false);
  const [rate, setRate] = useState(1),
    [step, setStep] = useState(10),
    [levels, setLevels] = useState<{ h: number; i: number }[]>([]),
    [q, setQ] = useState(-1),
    [full, setFull] = useState(false),
    [wait, setWait] = useState(false);
  const key =
    "introId" in source
      ? source.introId
      : "savedId" in source
        ? source.savedId
        : "assetId" in source
          ? source.assetId
          : `${source.itemId}/${source.mediaId ?? ""}`;
  const speed = useRef(1);
  useEffect(() => {
    speed.current = keptRate();
    setRate(speed.current);
    setStep(keptStep());
  }, []);
  const pos = useRef(start),
    watched = useRef(0),
    replayed = useRef(new Set<number>()),
    hideT = useRef(0),
    retries = useRef(0),
    loading = useRef(false);

  const flush = useCallback(
    (last = false) => {
      if ("savedId" in source && watched.current) {
        watched.current = 0;
        void keepPos(source.savedId, Math.floor(pos.current)).catch(() => {});
      }
      if (track && watched.current) LAST.set(track, Math.floor(pos.current));
      if (!track || (!watched.current && !replayed.current.size && !last)) return;
      const body = {
        itemId: track,
        pos: Math.floor(pos.current),
        watched: Math.min(120, Math.round(watched.current)),
        replayed: [...replayed.current].slice(0, 60),
      };
      watched.current = 0;
      replayed.current.clear();
      void call("beat", body, last).catch(() => {});
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [track, key],
  );

  /** يحمّل الرابط الموقّع عند أول تشغيل فقط، ويجدده لو انتهى */
  const load = useCallback(
    async (play: boolean) => {
      if (loading.current) return;
      loading.current = true;
      setState("loading");
      setErr("");
      setCode(-1);
      try {
        const mine = "savedId" in source ? await savedOne(source.savedId) : null;
        if ("savedId" in source && (!mine || lockOf(mine)))
          throw new Error("المقطع مقفل. افتح الموقع والنت شغّال عشان يتجدد.");
        const r = mine
          ? { url: localUrl(mine.id), duration: mine.duration }
          : "introId" in source
            ? await call("introVideo", { mediaId: source.introId })
            : "assetId" in source
              ? await call("mediaOpen", { id: source.assetId })
              : await call("video", source as { itemId: string; mediaId?: string });
        const v = vid.current;
        if (!v) return;
        const { default: H } = await import("hls.js");
        hls.current?.destroy();
        hls.current = null;
        const go = () => {
          setState("ready");
          v.defaultPlaybackRate = v.playbackRate = speed.current;
          if (play) void v.play().catch(() => {});
        };
        const at = Math.max(0, pos.current >= (r.duration || Infinity) - 3 ? 0 : pos.current);
        if (H.isSupported()) {
          const h = new H({
            startPosition: at,
            maxBufferLength: 40,
            capLevelToPlayerSize: true,
            ...(mine && { loader: localLoader(mine) }),
          });
          hls.current = h;
          h.on(H.Events.MANIFEST_PARSED, () => {
            setLevels(h.levels.map((l, i) => ({ h: l.height, i })).filter((l) => l.h));
            go();
          });
          h.on(H.Events.ERROR, (_, d) => {
            if (!d.fatal) return;
            if (d.type === H.ErrorTypes.MEDIA_ERROR && retries.current++ < 2) return h.recoverMediaError();
            h.destroy();
            hls.current = null;
            loading.current = false;
            if (retries.current++ < 4) void load(true);
            else {
              setState("error");
              setErr("تعذّر تشغيل الفيديو. تأكد من الاتصال وحاول مرة ثانية.");
            }
          });
          h.loadSource(r.url);
          h.attachMedia(v);
        } else {
          v.src = r.url;
          v.addEventListener(
            "loadedmetadata",
            () => {
              v.currentTime = at;
              go();
            },
            { once: true },
          );
          v.addEventListener(
            "error",
            () => {
              setState("error");
              setErr("تعذّر تشغيل الفيديو. حاول مرة ثانية.");
            },
            { once: true },
          );
          v.load();
        }
      } catch (e) {
        setState("error");
        setErr((e as Error).message);
        setCode((e as CallError).status ?? -1);
      } finally {
        loading.current = false;
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [key],
  );

  useEffect(() => {
    pos.current = start;
    setT(start);
    return () => {
      flush(true);
      hls.current?.destroy();
      hls.current = null;
    };
  }, [key, start, flush]);
  useEffect(() => {
    const id = setInterval(() => flush(), 10_000),
      off = () => {
        if (document.visibilityState === "hidden") flush(true);
      };
    document.addEventListener("visibilitychange", off);
    window.addEventListener("pagehide", off);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", off);
      window.removeEventListener("pagehide", off);
    };
  }, [flush]);

  const seek = useCallback(
    (x: number) => {
      const v = vid.current,
        max = v?.duration || len || 1e9;
      x = Math.max(0, Math.min(max - 0.5, x));
      const from = pos.current;
      if (x < from - 2)
        for (
          let b = Math.floor(x / BUCKET);
          b <= Math.floor(from / BUCKET) && replayed.current.size < 60;
          b++
        )
          replayed.current.add(b);
      pos.current = x;
      setT(x);
      if (v && state === "ready") v.currentTime = x;
    },
    [len, state],
  );
  const toggle = useCallback(() => {
    const v = vid.current;
    if (!v) return;
    if (state === "idle" || state === "error") {
      retries.current = 0;
      return void load(true);
    }
    if (state === "ready") {
      if (v.paused) void v.play().catch(() => {});
      else v.pause();
    }
  }, [state, load]);
  useEffect(() => {
    const f = (e: Event) => {
      const s = (e as CustomEvent<number>).detail;
      seek(s);
      if (state !== "ready") void load(true);
      else void vid.current?.play().catch(() => {});
      box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    window.addEventListener("player-seek", f);
    return () => window.removeEventListener("player-seek", f);
  }, [seek, load, state]);
  useEffect(() => {
    const f = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  useEffect(() => {
    (window as unknown as { __pt?: number }).__pt = t;
    window.dispatchEvent(new CustomEvent("player-time", { detail: t }));
  }, [t]);

  const fullscreen = async () => {
    const b = box.current!,
      v = vid.current as HTMLVideoElement & { webkitEnterFullscreen?: () => void };
    if (document.fullscreenElement) return document.exitFullscreen();
    try {
      if (!b.requestFullscreen) return v.webkitEnterFullscreen?.(); // iPhone
      await b.requestFullscreen();
      await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })
        .lock?.("landscape")
        .catch(() => {});
    } catch {
      v.webkitEnterFullscreen?.();
    }
  };
  const poke = () => {
    setIdle(false);
    clearTimeout(hideT.current);
    hideT.current = window.setTimeout(() => setIdle(true), 2600);
  };
  const keys = (e: React.KeyboardEvent) => {
    if ((e.target as Element).closest("select,input")) return;
    const m: Record<string, () => void> = {
      " ": toggle,
      k: toggle,
      ArrowRight: () => seek(pos.current + step),
      ArrowLeft: () => seek(pos.current - step),
      l: () => seek(pos.current + 10),
      j: () => seek(pos.current - 10),
      f: () => void fullscreen(),
    };
    if (m[e.key]) {
      e.preventDefault();
      poke();
      m[e.key]();
    }
  };
  const jump = (d: number) => {
    poke();
    seek(pos.current + d);
  };
  /** لمسة على الفيديو والأزرار مخفية: تظهرها بدون ما توقف المقطع */
  const woke = useRef(false);
  const n = len || 1;
  return (
    <div
      ref={box}
      className={`player ${on ? "on" : ""} ${idle ? "idle" : ""}`}
      dir="ltr"
      tabIndex={0}
      role="region"
      aria-label={`مشغّل الفيديو: ${title}`}
      onKeyDown={keys}
      onPointerMove={poke}
      onPointerDown={(e) => {
        woke.current = e.pointerType === "touch" && on && idle;
        poke();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        toast("التحميل غير متاح. المشاهدة داخل الموقع.");
      }}
    >
      {state === "idle" && (
        <div className="scr">
          <b className="sct" dir="auto">
            <Bd>{title}</Bd>
          </b>
        </div>
      )}
      <video
        ref={vid}
        playsInline
        preload="none"
        controlsList="nodownload noremoteplayback"
        disablePictureInPicture
        onClick={() => {
          if (woke.current) woke.current = false;
          else toggle();
        }}
        style={state === "idle" ? { visibility: "hidden" } : undefined}
        onPlay={() => {
          setOn(true);
          poke();
        }}
        onPause={() => {
          setOn(false);
          flush();
        }}
        onEnded={() => {
          setOn(false);
          flush(true);
          if (track) window.dispatchEvent(new CustomEvent("player-ended", { detail: track }));
          if ("itemId" in source)
            window.dispatchEvent(new CustomEvent("player-done", { detail: source.itemId }));
        }}
        onWaiting={() => setWait(true)}
        onPlaying={() => {
          setWait(false);
          retries.current = 0;
        }}
        onLoadedMetadata={(e) => setLen(e.currentTarget.duration || duration)}
        onProgress={(e) => {
          const b = e.currentTarget.buffered;
          if (b.length) setBuf(b.end(b.length - 1));
        }}
        onTimeUpdate={(e) => {
          const c = e.currentTarget.currentTime,
            d = c - pos.current;
          if (d > 0 && d < 3) watched.current += d / e.currentTarget.playbackRate;
          pos.current = c;
          setT(c);
        }}
      />
      {(state === "loading" || (wait && on)) && <span className="spin" />}
      {(state === "idle" || (state === "ready" && !on)) && (
        <button type="button" className="big" onClick={toggle} aria-label="تشغيل">
          <Ic n="play" />
        </button>
      )}
      {state === "ready" &&
        [-step, step].map((d) => (
          <button
            type="button"
            key={d < 0 ? "bk" : "fw"}
            className={`jump ${d < 0 ? "bk" : "fw"}`}
            onClick={() => jump(d)}
            aria-label={`${d < 0 ? "رجوع" : "تقديم"} ${step} ثانية`}
          >
            <Turn n={step} fw={d > 0} />
          </button>
        ))}
      {state === "error" && <VideoState status={code} message={err} onRetry={toggle} />}
      <div className="ctl">
        <div className="bar">
          <div>
            <b style={{ width: `${Math.min(100, (buf / n) * 100)}%` }} />
            <i style={{ width: `${Math.min(100, (t / n) * 100)}%` }} />
            {len > 0 &&
              stamps.map((s) => (
                <u key={s.sec} style={{ left: `${(s.sec / len) * 100}%` }} title={s.label} />
              ))}
            <input
              type="range"
              min={0}
              max={Math.floor(len) || 0}
              value={Math.floor(t)}
              step={1}
              onChange={(e) => seek(+e.target.value)}
              aria-label="مكان التشغيل"
              aria-valuetext={`${clock(t)} من ${clock(len)}`}
            />
          </div>
        </div>
        <div className="row">
          <button type="button" onClick={toggle} aria-label={on ? "إيقاف مؤقت" : "تشغيل"}>
            <Ic n={on ? "pause" : "play"} />
          </button>
          <span className="tm">
            {clock(t)} / {clock(len)}
          </span>
          <span className="sp" />
          <span className="vstep" title="ثواني التقديم والرجوع">
            <Turn n={step} fw />
            <select
              value={step}
              onChange={(e) => {
                const s = +e.target.value;
                setStep(s);
                try {
                  localStorage.setItem(SKEY, String(s));
                } catch {
                  /* بدون تخزين */
                }
              }}
              aria-label="ثواني التقديم والرجوع"
            >
              {STEPS.map((s) => (
                <option key={s} value={s}>
                  {s} {s > 10 ? "ثانية" : "ثواني"}
                </option>
              ))}
            </select>
          </span>
          <select
            value={rate}
            onChange={(e) => {
              const r = +e.target.value;
              setRate(r);
              speed.current = r;
              if (vid.current) vid.current.defaultPlaybackRate = vid.current.playbackRate = r;
              try {
                localStorage.setItem(RKEY, String(r));
              } catch {
                /* بدون تخزين */
              }
            }}
            aria-label="السرعة"
          >
            {SPEEDS.map((r) => (
              <option key={r} value={r}>
                {r}x
              </option>
            ))}
          </select>
          {levels.length > 1 && (
            <select
              value={q}
              onChange={(e) => {
                const x = +e.target.value;
                setQ(x);
                if (hls.current) hls.current.nextLevel = x;
              }}
              aria-label="الجودة"
            >
              <option value={-1}>تلقائي</option>
              {levels.map((l) => (
                <option key={l.i} value={l.i}>
                  {l.h}p
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => void fullscreen()}
            aria-label={full ? "خروج من ملء الشاشة" : "ملء الشاشة"}
          >
            <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ fill: "none" }}>
              <path
                d={full ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"}
              />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

export function Stamps({ list, files }: { list: Stamp[]; files: string[] }) {
  const [t, setT] = useState(-1);
  useEffect(() => {
    const f = (e: Event) => setT((e as CustomEvent<number>).detail);
    window.addEventListener("player-time", f);
    return () => window.removeEventListener("player-time", f);
  }, []);
  const cur = list.reduce((a, s, i) => (t >= s.sec ? i : a), -1);
  return (
    <div className="stamps">
      {list.map((s, i) => (
        <button
          type="button"
          key={s.sec}
          className={i === cur && t > 0 ? "on" : ""}
          onClick={() => {
            seekTo(s.sec);
            if (files.includes(s.label))
              window.dispatchEvent(new CustomEvent("java-file", { detail: s.label }));
          }}
        >
          <bdi className="mono" dir="ltr">
            {clock(s.sec)}
          </bdi>{" "}
          <Bd>{s.label}</Bd>
        </button>
      ))}
    </div>
  );
}
