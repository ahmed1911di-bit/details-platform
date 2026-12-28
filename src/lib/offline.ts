/**
 * المقاطع المحمّلة: تنحفظ مشفّرة داخل تخزين الموقع في جهاز الطالب، وتشتغل داخل الموقع بدون نت.
 * ما تطلع كملف، ولكل مقطع تاريخ ينقفل عنده إذا ما اتصل الجهاز بالنت وتأكدنا من اشتراكه.
 */
import type { HlsConfig, Loader, LoaderContext } from "hls.js";
import { call, CallError } from "@/components/client";

export type Place = {
  courseId: string;
  course: string;
  section: string;
  number: number | null;
  folder: string;
  order: number;
};
export type Saved = {
  id: string;
  uid: string;
  title: string;
  /** مكانه في المادة. فاضي في أول نسخة من التجربة لين يتصل بالنت */ place?: Place | null;
  /** آخر مرة شغّله */ seen?: number;
  duration: number;
  /** آخر لحظة يشتغل فيها بدون نت */ until: number;
  /** كامل ولا باقي منه */ ready: boolean;
  size: number;
  have: number;
  parts: number;
  height: number;
  list: string;
  key: CryptoKey;
  pos: number;
  at: number;
};
export type Job = {
  id: string;
  pct: number;
  size: number;
  state: "queue" | "run" | "wait" | "stop";
  error?: string;
};
export const PAGE = "/downloads",
  CACHE = "details-offline";
const UID = "off_uid",
  SEEN = "off_seen",
  CHECK = "off_check",
  LOCAL = "/__offline/",
  LANES = 3;
const ls = {
  get(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string | null) {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {
      /* بدون تخزين */
    }
  },
};

/* ---------- التخزين ---------- */
let dbp: Promise<IDBDatabase> | null = null;
const open = () =>
  (dbp ??= new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open("details-offline", 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("vids", { keyPath: "id" });
      r.result.createObjectStore("parts");
    };
    r.onsuccess = () => {
      r.result.onclose = () => (dbp = null);
      ok(r.result);
    };
    r.onerror = () => {
      dbp = null;
      no(r.error);
    };
  }));
async function tx<T>(
  stores: string[],
  mode: IDBTransactionMode,
  run: (t: IDBTransaction) => IDBRequest<T> | void,
): Promise<T> {
  let t: IDBTransaction;
  try {
    t = (await open()).transaction(stores, mode);
  } catch {
    // الآيفون يقطع الاتصال بالتخزين لو طلع من التطبيق ورجع: نفتحه من جديد
    dbp = null;
    t = (await open()).transaction(stores, mode);
  }
  return new Promise<T>((ok, no) => {
    const r = run(t);
    t.oncomplete = () => ok(r ? r.result : (undefined as T));
    t.onerror = t.onabort = () => no(t.error ?? new Error("storage"));
  });
}
const range = (id: string) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);
const get = (id: string) => tx<Saved | undefined>(["vids"], "readonly", (t) => t.objectStore("vids").get(id));
const put = (v: Saved) => tx(["vids"], "readwrite", (t) => t.objectStore("vids").put(v));
export const drop = async (id: string) => {
  await tx(["vids", "parts"], "readwrite", (t) => {
    t.objectStore("vids").delete(id);
    t.objectStore("parts").delete(range(id));
  });
  tell();
};
const all = () => tx<Saved[]>(["vids"], "readonly", (t) => t.objectStore("vids").getAll());
/** مقاطع صاحب الحساب الحالي فقط */
export async function saved(): Promise<Saved[]> {
  const uid = ls.get(UID);
  if (!uid || !("indexedDB" in window)) return [];
  return (await all()).filter((v) => v.uid === uid).sort((a, b) => b.at - a.at);
}
export async function savedOne(id: string) {
  return (await saved()).find((v) => v.id === id) ?? null;
}
export const keepPos = async (id: string, pos: number) => {
  const v = await get(id);
  if (v) await put({ ...v, pos, seen: Date.now() });
};

/* ---------- يبلّغ الصفحة بأي تغيير ---------- */
const jobs = new Map<string, Job>();
const tell = () => window.dispatchEvent(new Event("offline-change"));
export const jobOf = (id: string) => jobs.get(id) ?? null;
export function onChange(f: () => void) {
  window.addEventListener("offline-change", f);
  return () => window.removeEventListener("offline-change", f);
}

/* ---------- الجهاز ---------- */
export const isApple = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isInstalled = () =>
  matchMedia("(display-mode: standalone)").matches ||
  (navigator as unknown as { standalone?: boolean }).standalone === true;
export const canSave = () =>
  "indexedDB" in window &&
  "serviceWorker" in navigator &&
  !!window.crypto?.subtle &&
  ("MediaSource" in window || "ManagedMediaSource" in window);

/* ---------- الصلاحية ---------- */
/** سبب القفل، أو فاضي إذا المقطع يشتغل */
export function lockOf(v: Saved): "" | "ended" | "clock" | "part" {
  if (!v.ready) return "part";
  const now = Date.now();
  // رجّع ساعة الجهاز لورا عشان يمدد المدة
  if (now < Number(ls.get(SEEN) ?? 0) - 3_600_000) return "clock";
  if (now > v.until) return "ended";
  ls.set(SEEN, String(Math.max(now, Number(ls.get(SEEN) ?? 0))));
  return "";
}
/** عند وجود النت: نجدد مدة كل مقطع، ونحذف اللي راح اشتراكه، ونقفل الكل لو طلع من حسابه */
export async function recheck(force = false) {
  if (!("indexedDB" in window) || !navigator.onLine) return;
  if (!force && Date.now() - Number(ls.get(CHECK) ?? 0) < 600_000) return;
  const mine = ls.get(CHECK) === null ? [] : await all().catch(() => []);
  if (!mine.length) return;
  try {
    const r = await call("offlineCheck", { keys: mine.map((v) => v.id) });
    ls.set(CHECK, String(Date.now()));
    ls.set(SEEN, String(r.now));
    ls.set(UID, r.uid);
    for (const v of mine) {
      const until = r.until[v.id];
      if (v.uid !== r.uid || !until) await drop(v.id);
      else {
        const last = await get(v.id);
        if (last) await put({ ...last, until, place: r.place[v.id] });
      }
    }
    tell();
    // الصفحة المحفوظة تتحدث مع كل تحديث للموقع
    if ((await saved()).some((v) => v.ready)) await keepPage().catch(() => {});
  } catch (e) {
    if (e instanceof CallError && e.status === 401) await lockAll();
  }
}
/** خروج من الحساب: المقاطع تنقفل، وترجع لو دخل بنفس الحساب */
export async function lockAll() {
  if (ls.get(CHECK) === null) return;
  ls.set(UID, null);
  ls.set(CHECK, "0");
  if ("caches" in window) await caches.delete(CACHE).catch(() => false);
  tell();
}

/* ---------- التحميل ---------- */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const shown = () =>
  document.visibilityState === "visible"
    ? Promise.resolve()
    : new Promise<void>((ok) => {
        const f = () => {
          if (document.visibilityState !== "visible") return;
          document.removeEventListener("visibilitychange", f);
          ok();
        };
        document.addEventListener("visibilitychange", f);
      });
class Expired extends Error {}
async function pull(url: string, signal: AbortSignal) {
  const r = await fetch(url, { signal });
  if (r.status === 403 || r.status === 404) throw new Expired();
  if (!r.ok) throw new Error(String(r.status));
  return r;
}
/** أعلى جودة لين 720: واضحة للكود وحجمها معقول */
async function plan(master: string, signal: AbortSignal) {
  const text = await (await pull(master, signal)).text(),
    lines = text.split(/\r?\n/);
  const v = lines
    .map((l, i) => ({
      h: +(/RESOLUTION=\d+x(\d+)/.exec(l)?.[1] ?? 0),
      u: lines[i + 1],
      ok: l.startsWith("#EXT-X-STREAM-INF"),
    }))
    .filter((x) => x.ok && x.u && !x.u.startsWith("#"))
    .sort((a, b) => a.h - b.h);
  const pick = v.filter((x) => x.h <= 720).at(-1) ?? v[0],
    from = pick ? new URL(pick.u, new URL(master, location.href)).href : new URL(master, location.href).href,
    body = pick ? await (await pull(from, signal)).text() : text;
  if (!body.includes("#EXTINF") || body.includes("#EXT-X-BYTERANGE")) throw new Error("format");
  const urls: string[] = [],
    ref = (u: string) => `p${urls.push(new URL(u, from).href) - 1}`;
  const list = body
    .split(/\r?\n/)
    .map((l) =>
      l.startsWith("#")
        ? l.replace(/URI="([^"]+)"/, (_, u) => `URI="${ref(u)}"`)
        : l.trim()
          ? ref(l.trim())
          : l,
    )
    .join("\n");
  return { urls, list, height: pick?.h ?? 0 };
}
const iv = (n: number) => {
  const b = new Uint8Array(12);
  new DataView(b.buffer).setUint32(8, n);
  return b;
};
const stops = new Map<string, AbortController>();
/* الطابور: مقطع ورا مقطع، عشان اللي يخلص يصير جاهز على طول */
const line: string[] = [];
let busy = false;
/** اللي طلبها في هذي المرة، عشان نقول له «6 من 20» */
const batch = new Set<string>();
export const inBatch = (id: string) => batch.has(id);
export async function saveAll(ids: string[]) {
  for (const id of ids) {
    if (line.includes(id) || (jobs.has(id) && jobs.get(id)!.state !== "stop")) continue;
    line.push(id);
    batch.add(id);
    jobs.set(id, { id, pct: 0, size: 0, state: "queue" });
  }
  tell();
  if (busy) return;
  busy = true;
  try {
    for (let id = line.shift(); id; id = line.shift()) {
      const e = await save(id);
      if (!e || e === "skip") continue;
      // وقف بسبب النت أو المساحة: الباقي ما راح ينجح، فنوقف كله ويكمّل متى ما بغى
      for (const x of line.splice(0)) jobs.delete(x);
      break;
    }
  } finally {
    busy = false;
    batch.clear();
    tell();
  }
}
export function stopAll(ids: string[]) {
  for (const id of ids) {
    const at = line.indexOf(id);
    if (at >= 0) {
      line.splice(at, 1);
      jobs.delete(id);
    }
    batch.delete(id);
    stops.get(id)?.abort();
  }
  tell();
}
/** فاضي = تم أو وقّفه بنفسه. skip = هذا المقطع بس ما ينفع. stop = مشكلة توقف الكل */
async function save(id: string): Promise<"" | "skip" | "stop"> {
  const ac = new AbortController(),
    { signal } = ac;
  const set = (j: Partial<Job>) => {
    jobs.set(id, { ...(jobs.get(id) ?? { id, pct: 0, size: 0, state: "run" }), ...j });
    tell();
  };
  stops.set(id, ac);
  jobs.delete(id);
  set({ state: "run" });
  // الشاشة تبقى مفتوحة لين يخلص، لأن الآيفون يوقف التحميل لو انقفلت
  let lamp: { release(): Promise<void> } | null = null;
  const light = async () => {
    try {
      if (document.visibilityState === "visible") lamp = await navigator.wakeLock.request("screen");
    } catch {
      /* الجهاز ما يدعمها */
    }
  };
  document.addEventListener("visibilitychange", light);
  void light();
  try {
    void navigator.storage?.persist?.().catch(() => false);
    let info = await call("offlineGet", { key: id }),
      p = await plan(info.url, signal);
    ls.set(UID, info.uid);
    ls.set(CHECK, String(Date.now()));
    ls.set(SEEN, String(info.now));
    const old = await get(id);
    let v: Saved;
    if (old && old.uid === info.uid && old.list === p.list)
      v = { ...old, until: info.until, place: info.place };
    else {
      if (old) await drop(id);
      v = {
        id,
        uid: info.uid,
        title: info.title,
        place: info.place,
        duration: info.duration,
        until: info.until,
        ready: false,
        size: 0,
        have: 0,
        parts: p.urls.length,
        height: p.height,
        list: p.list,
        key: await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]),
        pos: 0,
        at: Date.now(),
      };
    }
    await put(v);
    const have = new Set(
      (
        await tx<IDBValidKey[]>(["parts"], "readonly", (t) => t.objectStore("parts").getAllKeys(range(id)))
      ).map((k) => (k as [string, number])[1]),
    );
    const todo = p.urls.map((_, n) => n).filter((n) => !have.has(n));
    const show = () => set({ pct: Math.floor((have.size / v.parts) * 100), size: v.size, state: "run" });
    show();
    let fresh: Promise<void> | null = null;
    /** الرابط ينتهي بعد مدة: نجيب واحد جديد ونكمّل من نفس المكان */
    const renew = () =>
      (fresh ??= (async () => {
        info = await call("offlineGet", { key: id });
        p = await plan(info.url, signal);
        if (p.list !== v.list) throw new Error("changed");
      })().finally(() => (fresh = null)));
    const lane = async () => {
      for (let n = todo.shift(); n !== undefined; n = todo.shift()) {
        for (let tries = 0; ; tries++) {
          signal.throwIfAborted();
          try {
            const plain = await (await pull(p.urls[n], signal)).arrayBuffer(),
              box = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv(n) }, v.key, plain);
            signal.throwIfAborted();
            const at = n;
            v = { ...v, size: v.size + box.byteLength, have: have.size + 1 };
            await tx(["vids", "parts"], "readwrite", (t) => {
              t.objectStore("parts").put(box, [id, at]);
              t.objectStore("vids").put(v);
            });
            have.add(n);
            show();
            break;
          } catch (e) {
            signal.throwIfAborted();
            if ((e as Error).name === "QuotaExceededError") throw e;
            if (tries >= 8) throw e;
            if (e instanceof Expired) await renew();
            else {
              set({ state: "wait" });
              await sleep(Math.min(15_000, 800 * 2 ** tries));
              await shown();
            }
          }
        }
      }
    };
    await Promise.all(Array.from({ length: LANES }, lane));
    await keepPage();
    v = { ...v, ready: true, have: v.parts, at: Date.now() };
    await put(v);
    jobs.delete(id);
    return "";
  } catch (e) {
    ac.abort();
    const stopped = (e as Error).name === "AbortError";
    if (stopped) {
      jobs.delete(id);
      return "";
    }
    set({
      state: "stop",
      error:
        (e as Error).name === "QuotaExceededError"
          ? "ما فيه مساحة كافية في جهازك. فضّ مساحة وكمّل."
          : e instanceof CallError
            ? e.message
            : "وقف التحميل. تأكد من النت وكمّل، واللي تحمّل محفوظ.",
    });
    return e instanceof CallError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 429
      ? "skip"
      : "stop";
  } finally {
    document.removeEventListener("visibilitychange", light);
    void (lamp as { release(): Promise<void> } | null)?.release().catch(() => {});
    if (stops.get(id) === ac) stops.delete(id);
    tell();
  }
}

/* ---------- نسخة من صفحة المحمّلة تفتح بدون نت ---------- */
export async function keepPage() {
  if (!("caches" in window)) return;
  const res = await fetch(PAGE, { headers: { accept: "text/html" } });
  if (!res.ok || res.redirected) throw new Error("page");
  const c = await caches.open(CACHE),
    seen = new Set<string>(),
    find = (s: string, base: string) => {
      for (const m of s.matchAll(
        /(?:\/_next\/)?static\/(?:chunks|media|css)\/[\w./~%()-]+?\.(?:js|css|woff2)/g,
      ))
        next.add(m[0].startsWith("/") ? m[0] : `/_next/${m[0]}`);
      for (const m of s.matchAll(/url\(["']?(\.\.?\/[^"')]+\.woff2)/g))
        next.add(new URL(m[1], base).pathname);
    };
  let next = new Set<string>();
  find(await res.clone().text(), location.origin);
  while (next.size) {
    const now = [...next].filter((u) => !seen.has(u));
    next = new Set();
    await Promise.all(
      now.map(async (u) => {
        seen.add(u);
        const hit = await c.match(u),
          r = hit ?? (await fetch(u));
        if (!r.ok) return;
        if (/\.(js|css)$/.test(u)) find(await r.clone().text(), new URL(u, location.origin).href);
        if (!hit) await c.put(u, r);
      }),
    );
  }
  await c.put(PAGE, res);
  for (const k of await c.keys()) {
    const u = new URL(k.url).pathname;
    if (u !== PAGE && !seen.has(u)) await c.delete(k);
  }
}

/* ---------- التشغيل من الجهاز ---------- */
export const localUrl = (id: string) => `${location.origin}${LOCAL}${id}/list.m3u8`;
export function localLoader(v: Saved): HlsConfig["loader"] {
  return class implements Loader<LoaderContext> {
    context: LoaderContext | null = null;
    stats = {
      aborted: false,
      loaded: 0,
      retry: 0,
      total: 0,
      chunkCount: 0,
      bwEstimate: 0,
      loading: { start: 0, first: 0, end: 0 },
      parsing: { start: 0, end: 0 },
      buffering: { start: 0, first: 0, end: 0 },
    };
    load(ctx: LoaderContext, _: unknown, cb: Parameters<Loader<LoaderContext>["load"]>[2]) {
      this.context = ctx;
      this.stats.loading.start = performance.now();
      void (async () => {
        await sleep(0); // المشغّل يتوقع الرد بعد ما يخلص الطلب، مو في نفس اللحظة
        const n = /\/p(\d+)$/.exec(new URL(ctx.url).pathname)?.[1];
        let data: string | ArrayBuffer;
        if (n === undefined)
          data = ctx.url.endsWith("/v.m3u8")
            ? v.list
            : `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=${Math.max(1, Math.round((v.size * 8) / (v.duration || 1)))}${v.height ? `,RESOLUTION=${Math.round((v.height * 16) / 9)}x${v.height}` : ""}\nv.m3u8\n`;
        else {
          const box = await tx<ArrayBuffer | undefined>(["parts"], "readonly", (t) =>
            t.objectStore("parts").get([v.id, +n]),
          );
          if (!box) throw new Error("missing");
          data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv(+n) }, v.key, box);
        }
        if (this.stats.aborted) return;
        const s = this.stats,
          size = typeof data === "string" ? data.length : data.byteLength;
        s.loaded = s.total = size;
        s.loading.first = s.loading.end = performance.now();
        cb.onSuccess({ url: ctx.url, data, code: 200 }, s, ctx, null);
      })().catch(() => {
        if (!this.stats.aborted) cb.onError({ code: 404, text: "missing" }, ctx, null, this.stats);
      });
    }
    abort() {
      this.stats.aborted = true;
    }
    destroy() {
      this.stats.aborted = true;
      this.context = null;
    }
  } as unknown as HlsConfig["loader"];
}
