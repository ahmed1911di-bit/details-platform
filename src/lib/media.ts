/**
 * الوسائط: فيديو (Bunny Stream أو محلي بـ HLS) وملفات PDF وHTML (S3/R2 أو قرص محلي).
 * الرفع مباشر من المتصفح برابط موقّع، والتشغيل برابط موقّع قصير العمر. ما فيه رابط mp4 مباشر.
 */
import { spawn } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, open, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { AwsClient } from "aws4fetch";
import { eq } from "drizzle-orm";
import { db, mediaAssets, users } from "@/db";
import { bad } from "./api";
import { sessionHolds } from "./auth";
import { sign, verify } from "./crypto";
import { env, need } from "./env";
import { canStamp, stampPdf } from "./stamp";
import { decodeHtml, embedHtml, HTML_SANDBOX, isHtml } from "./html";

export type Asset = typeof mediaAssets.$inferSelect;
export const MAX_VIDEO = 10e9,
  MAX_PDF = 60e6,
  MAX_HTML = 20e6;
const PLAY_TTL = 2 * 3600,
  FILE_TTL = 600;
const dir = (...p: string[]) => path.join(/*turbopackIgnore: true*/ path.resolve(env.storageDir()), ...p);

/* ---------- Bunny ---------- */
const bunny = async (method: string, p: string, body?: object) => {
  const r = await fetch(`https://video.bunnycdn.com/library/${need("BUNNY_LIBRARY_ID")}${p}`, {
    method,
    headers: {
      AccessKey: need("BUNNY_API_KEY"),
      "content-type": "application/json",
      accept: "application/json",
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`Bunny ${method} ${p}: ${r.status}`);
  return r.json();
};
/** توقيع مجلد الفيديو كامل (HMAC-SHA256) عشان كل مقاطع HLS تورث التصريح */
export function bunnyUrl(host: string, key: string, guid: string, expires: number) {
  const tokenPath = `/${guid}/`;
  const sig = createHmac("sha256", key)
    .update(tokenPath)
    .update(String(expires))
    .update(`token_path=${tokenPath}`)
    .digest("base64url");
  return `https://${host}/bcdn_token=HS256-${sig}&token_path=${encodeURIComponent(tokenPath)}&expires=${expires}/${guid}/playlist.m3u8`;
}

/* ---------- S3 / R2 ---------- */
const s3 = () =>
  new AwsClient({
    accessKeyId: need("S3_ACCESS_KEY_ID"),
    secretAccessKey: need("S3_SECRET_ACCESS_KEY"),
    region: env.get("S3_REGION", "auto"),
    service: "s3",
  });
const s3Url = (key: string) => `${need("S3_ENDPOINT").replace(/\/$/, "")}/${need("S3_BUCKET")}/${key}`;
async function presign(
  method: "GET" | "PUT",
  key: string,
  ttl: number,
  q: Record<string, string> = {},
  headers: Record<string, string> = {},
) {
  const u = new URL(s3Url(key));
  u.searchParams.set("X-Amz-Expires", String(ttl));
  for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  return (await s3().sign(u.toString(), { method, headers, aws: { signQuery: true, allHeaders: true } })).url;
}

/* ---------- الرفع ---------- */
/** ملف مستند (PDF أو HTML) محفوظ كما هو، بعكس الفيديو اللي يتحول */
type Kind = Asset["kind"];
const localPath = (a: Asset) => (a.kind === "video" ? dir("incoming", a.id) : dir(a.kind, a.ref));
const maxOf = (k: Kind) => (k === "video" ? MAX_VIDEO : k === "pdf" ? MAX_PDF : MAX_HTML);
const MIME = { pdf: "application/pdf", html: "text/html" } as const;

export type UploadPlan =
  | { assetId: string; via: "tus"; endpoint: string; headers: Record<string, string> }
  | { assetId: string; via: "put"; url: string; headers: Record<string, string> };

export async function startUpload(kind: Kind, name: string, size: number): Promise<UploadPlan> {
  const ext = path.extname(name).toLowerCase();
  if (kind === "video" && ![".mp4", ".mov", ".m4v", ".mkv", ".webm"].includes(ext))
    throw bad("صيغة الفيديو لازم تكون MP4 أو MOV أو MKV أو WebM");
  if (kind === "pdf" && ext !== ".pdf") throw bad("الملف لازم يكون PDF");
  if (kind === "html" && ext !== ".html" && ext !== ".htm") throw bad("الملف لازم يكون HTML");
  if (size <= 0 || size > maxOf(kind))
    throw bad(
      { video: "حجم الفيديو أكبر من 10 GB", pdf: "حجم الملف أكبر من 60 MB", html: "حجم الملف أكبر من 20 MB" }[
        kind
      ],
    );
  const id = crypto.randomUUID();
  const row = { id, kind, name: name.slice(0, 200), size };

  if (kind === "video" && env.video() === "bunny") {
    const v = await bunny("POST", "/videos", { title: name });
    await db.insert(mediaAssets).values({ ...row, provider: "bunny", ref: v.guid });
    const expire = Math.floor(Date.now() / 1000) + 86400,
      lib = need("BUNNY_LIBRARY_ID");
    return {
      assetId: id,
      via: "tus",
      endpoint: "https://video.bunnycdn.com/tusupload",
      headers: {
        AuthorizationSignature: createHash("sha256")
          .update(`${lib}${need("BUNNY_API_KEY")}${expire}${v.guid}`)
          .digest("hex"),
        AuthorizationExpire: String(expire),
        VideoId: v.guid,
        LibraryId: lib,
      },
    };
  }
  if (kind !== "video" && env.storage() === "s3") {
    const key = `${kind}/${id}.${kind}`;
    await db.insert(mediaAssets).values({ ...row, provider: "s3", ref: key });
    return {
      assetId: id,
      via: "put",
      url: await presign("PUT", key, 3600, {}, { "content-type": MIME[kind] }),
      headers: { "content-type": MIME[kind] },
    };
  }
  await db
    .insert(mediaAssets)
    .values({ ...row, provider: "local", ref: kind === "video" ? id : `${id}.${kind}` });
  return {
    assetId: id,
    via: "put",
    url: `/api/upload/${id}?t=${sign({ id }, "upload", 6 * 3600)}`,
    headers: {},
  };
}

export async function receiveLocal(a: Asset, body: ReadableStream) {
  const file = localPath(a);
  await mkdir(path.dirname(file), { recursive: true });
  const max = maxOf(a.kind);
  let n = 0;
  const cap = new Transform({
    transform(c, _e, cb) {
      n += c.length;
      cb(n > max ? new Error("too large") : null, c);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body as never), cap, createWriteStream(file));
  } catch {
    await rm(file, { force: true });
    throw bad("ما اكتمل رفع الملف. حاول مرة ثانية.");
  }
}

async function readDoc(a: Asset): Promise<Buffer> {
  if (a.provider !== "s3") return readFile(localPath(a));
  const r = await s3().fetch(s3Url(a.ref));
  if (!r.ok) throw bad("تعذّر فتح الملف");
  return Buffer.from(await r.arrayBuffer());
}

/** بعد اكتمال الرفع: نتحقق من نوع الملف الفعلي (مو الامتداد) */
export async function finishUpload(a: Asset) {
  const set = (v: Partial<Asset>) => db.update(mediaAssets).set(v).where(eq(mediaAssets.id, a.id));
  if (a.provider === "bunny") return void (await set({ status: "processing" }));
  const head = Buffer.alloc(12);
  let size = a.size;
  if (a.provider === "s3") {
    const r = await s3().fetch(s3Url(a.ref), { headers: { range: "bytes=0-11" } });
    if (!r.ok) throw bad("ما وصل الملف. حاول الرفع مرة ثانية.");
    Buffer.from(await r.arrayBuffer()).copy(head);
    size = Number(r.headers.get("content-range")?.split("/")[1] ?? a.size);
  } else {
    const file = localPath(a);
    const h = await open(file).catch(() => null);
    if (!h) throw bad("ما وصل الملف. حاول الرفع مرة ثانية.");
    await h.read(head, 0, 12, 0);
    await h.close();
    size = (await stat(file)).size;
  }
  if (a.kind !== "video") {
    const right =
      size <= maxOf(a.kind) &&
      (a.kind === "pdf"
        ? head.subarray(0, 5).toString("latin1") === "%PDF-"
        : isHtml(decodeHtml(await readDoc(a))));
    const locked = right && a.kind === "pdf" && !(await canStamp(await readDoc(a)));
    if (!right || locked) {
      const error = locked
        ? "الملف مقفل بكلمة مرور، وما نقدر نكتب عليه اسم الطالب. احفظه بدون كلمة مرور وارفعه مرة ثانية."
        : a.kind === "pdf"
          ? "الملف مو PDF صحيح"
          : "الملف مو صفحة HTML صحيحة";
      await set({ status: "failed", error });
      if (a.provider === "s3") await s3().fetch(s3Url(a.ref), { method: "DELETE" });
      else await rm(localPath(a), { force: true });
      throw bad(error);
    }
    return void (await set({ status: "ready", size }));
  }
  const isVideo = head.subarray(4, 8).toString("latin1") === "ftyp" || head.readUInt32BE(0) === 0x1a45dfa3;
  if (!isVideo) {
    await set({ status: "failed", error: "الملف مو فيديو صحيح" });
    await rm(dir("incoming", a.id), { force: true });
    throw bad("الملف مو فيديو صحيح");
  }
  await set({ status: "processing", size });
  void transcode(a).catch(async (e) => {
    console.error("transcode", a.id, e);
    await set({ status: "failed", error: "تعذّرت معالجة الفيديو" });
  });
}

const run = (cmd: string, args: string[]) =>
  new Promise<string>((ok, no) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "",
      err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err = (err + d).slice(-2000)));
    p.on("error", no);
    p.on("close", (c) => (c === 0 ? ok(out) : no(new Error(err))));
  });

/** تحويل محلي إلى HLS بجودات متعددة (لبيئة التجربة أو سيرفر خاص) */
export async function transcode(a: Asset) {
  const src = dir("incoming", a.id),
    out = dir("hls", a.id);
  const probe = JSON.parse(
    await run("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration:stream=codec_type,width,height",
      "-of",
      "json",
      src,
    ]),
  );
  const v = probe.streams.find((s: { codec_type: string }) => s.codec_type === "video");
  if (!v) throw new Error("no video stream");
  const audio = probe.streams.some((s: { codec_type: string }) => s.codec_type === "audio");
  const ladder = [
    [360, 700],
    [720, 2200],
    [1080, 4200],
  ].filter(([h]) => h <= Math.max(360, v.height));
  await rm(out, { recursive: true, force: true });
  let master = "#EXTM3U\n#EXT-X-VERSION:3\n";
  const args = ["-y", "-v", "error", "-i", src];
  for (const [h, k] of ladder) {
    await mkdir(path.join(out, String(h)), { recursive: true });
    args.push(
      "-map",
      "0:v:0",
      ...(audio ? ["-map", "0:a:0", "-c:a", "aac", "-b:a", "128k", "-ac", "2"] : []),
      "-vf",
      `scale=-2:${h}`,
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-profile:v",
      "high",
      "-pix_fmt",
      "yuv420p",
      "-b:v",
      `${k}k`,
      "-maxrate",
      `${Math.round(k * 1.2)}k`,
      "-bufsize",
      `${k * 2}k`,
      "-force_key_frames",
      "expr:gte(t,n_forced*6)",
      "-hls_time",
      "6",
      "-hls_playlist_type",
      "vod",
      "-hls_segment_filename",
      path.join(out, String(h), "s%04d.ts"),
      path.join(out, String(h), "index.m3u8"),
    );
    const w = Math.round((v.width * h) / v.height / 2) * 2;
    master += `#EXT-X-STREAM-INF:BANDWIDTH=${(k + 128) * 1200},RESOLUTION=${w}x${h}\n${h}/index.m3u8\n`;
  }
  await run("ffmpeg", args);
  await writeFile(path.join(out, "playlist.m3u8"), master);
  await db
    .update(mediaAssets)
    .set({ status: "ready", durationSec: Math.round(Number(probe.format.duration)), error: null })
    .where(eq(mediaAssets.id, a.id));
  await rm(src, { force: true });
}

/** يحدّث حالة الفيديو ومدته من Bunny (المدة من الفيديو نفسه، مو مكتوبة يدويًا) */
export async function refreshAsset(a: Asset) {
  if (a.provider !== "bunny" || a.status === "ready" || a.status === "failed") return;
  const v = await bunny("GET", `/videos/${a.ref}`);
  if (v.status === 4)
    await db
      .update(mediaAssets)
      .set({ status: "ready", durationSec: v.length, size: v.storageSize || a.size })
      .where(eq(mediaAssets.id, a.id));
  else if (v.status === 5 || v.status === 6)
    await db
      .update(mediaAssets)
      .set({ status: "failed", error: "تعذّرت معالجة الفيديو" })
      .where(eq(mediaAssets.id, a.id));
}

/** حجم المقطع اللي يتحمّل داخل الموقع (720 أو أقل)، تقريبي: من الملفات نفسها، أو من مدته عند Bunny */
const SIZES = new Map<string, number>();
export async function saveSize(a: Pick<Asset, "id" | "provider" | "durationSec">) {
  if (a.provider === "bunny") return a.durationSec * 175_000;
  const was = SIZES.get(a.id);
  if (was) return was;
  const hs = (await readdir(dir("hls", a.id)).catch(() => []))
      .filter((x) => /^\d+$/.test(x))
      .map(Number)
      .sort((x, y) => x - y),
    h = hs.filter((x) => x <= 720).at(-1) ?? hs[0];
  if (!h) return 0;
  const at = dir("hls", a.id, String(h)),
    n = (await Promise.all((await readdir(at)).map((x) => stat(path.join(at, x))))).reduce(
      (s, x) => s + x.size,
      0,
    );
  SIZES.set(a.id, n);
  return n;
}

/* ---------- التشغيل والتحميل ---------- */
/** tag: بصمة جلسة الطالب. الرابط ما يشتغل إلا مع نفس جلسته، والزائر ما له بصمة (دروسه مجانية للكل) */
export function playbackUrl(a: Asset, tag: string | null = null) {
  if (a.kind !== "video" || a.status !== "ready") throw bad("الفيديو لسا يتجهز. جرّب بعد دقائق.");
  if (a.provider === "bunny")
    return bunnyUrl(
      need("BUNNY_CDN_HOST"),
      need("BUNNY_TOKEN_KEY"),
      a.ref,
      Math.floor(Date.now() / 1000) + PLAY_TTL,
    );
  return `/api/stream/${sign({ m: a.id, ...(tag && { s: tag }) }, "stream", PLAY_TTL)}/playlist.m3u8`;
}
export async function fileUrl(a: Asset, download: boolean, mark: string | null = null) {
  if (a.kind === "html")
    return `/api/html/${sign({ m: a.id, d: download, ...(mark && { w: mark }) }, "html", FILE_TTL)}`;
  const cd = `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(a.name)}`;
  if (a.provider === "s3" && !mark)
    return presign("GET", a.ref, FILE_TTL, {
      "response-content-disposition": cd,
      "response-content-type": "application/pdf",
    });
  return `/api/file/${sign({ m: a.id, d: download, ...(mark && { w: mark }) }, "file", FILE_TTL)}`;
}
export async function streamFile(ticket: string, parts: string[]) {
  const t = verify<{ m: string; s?: string }>(ticket, "stream");
  if (!t) return new Response("انتهت صلاحية الرابط", { status: 403 });
  if (t.s && !(await sessionHolds(t.s))) return new Response("الرابط لصاحبه بس", { status: 403 });
  const rel = parts.join("/");
  if (!/^(playlist\.m3u8|\d{3,4}\/(index\.m3u8|s\d{4}\.ts))$/.test(rel) || !/^[0-9a-f-]{36}$/.test(t.m))
    return new Response("غير موجود", { status: 404 });
  const file = dir("hls", t.m, rel);
  const s = await stat(file).catch(() => null);
  if (!s) return new Response("غير موجود", { status: 404 });
  const m3u8 = rel.endsWith("m3u8");
  return new Response(
    m3u8 ? new Uint8Array(await readFile(file)) : (Readable.toWeb(createReadStream(file)) as ReadableStream),
    {
      headers: {
        "content-type": m3u8 ? "application/vnd.apple.mpegurl" : "video/mp2t",
        "content-length": String(s.size),
        "cache-control": "private, max-age=3600",
      },
    },
  );
}
export async function sendLocalFile(ticket: string) {
  const t = verify<{ m: string; d: boolean; w?: string }>(ticket, "file");
  const [a] = t ? await db.select().from(mediaAssets).where(eq(mediaAssets.id, t.m)) : [];
  if (!t || !a || a.kind !== "pdf" || (a.provider !== "local" && !t.w))
    return new Response("انتهت صلاحية الرابط", { status: 403 });
  const headers = {
    "content-type": "application/pdf",
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
    "content-disposition": `${t.d ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(a.name)}`,
  };
  if (t.w) {
    const buf = await readDoc(a).catch(() => null);
    if (!buf) return new Response("غير موجود", { status: 404 });
    const o = await owner(t.w),
      out = await stampPdf(buf, o.name, o.contact);
    // ملف قديم ما ينفتح للكتابة: ينعرض في الصفحة، وما ينحفظ بدون اسم
    if (!out && t.d) return new Response("تعذّر تجهيز نسختك من الملف. كلّم المدرّس.", { status: 409 });
    return new Response((out ?? new Uint8Array(buf)) as BodyInit, { headers });
  }
  const file = dir("pdf", a.ref);
  const s = await stat(file).catch(() => null);
  if (!s) return new Response("غير موجود", { status: 404 });
  return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
    headers: { ...headers, "content-length": String(s.size) },
  });
}
async function owner(id: string) {
  const [u] =
    id === "guest"
      ? []
      : await db
          .select({ name: users.name, phone: users.phone, email: users.email })
          .from(users)
          .where(eq(users.id, id));
  return u ? { name: u.name ?? "", contact: u.phone ?? u.email ?? "" } : { name: "ديتيلز", contact: "" };
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** نسخة HTML المحمّلة: نفس السطر أسفل الصفحة */
async function markHtml(src: string, id: string) {
  const o = await owner(id),
    tag = `<div dir="rtl" style="all:initial;display:block;direction:rtl;text-align:center;padding:12px;font:12px sans-serif;color:#73737f">${[
      o.name,
      o.contact,
    ]
      .filter(Boolean)
      .map((x) => `<bdi>${esc(x)}</bdi>`)
      .join(" - ")}</div>`,
    at = src.toLowerCase().lastIndexOf("</body>");
  return at < 0 ? src + tag : src.slice(0, at) + tag + src.slice(at);
}
/** يعرض ملف HTML معزولًا: يشتغل فيه الجافاسكربت، لكن ما يوصل لحساب الطالب ولا لبيانات الموقع */
export async function sendHtml(ticket: string) {
  const t = verify<{ m: string; d: boolean; w?: string }>(ticket, "html");
  const [a] = t ? await db.select().from(mediaAssets).where(eq(mediaAssets.id, t.m)) : [];
  if (!t || !a || a.kind !== "html" || a.status !== "ready")
    return new Response("انتهت صلاحية الرابط", { status: 403 });
  const buf = await readDoc(a).catch(() => null);
  if (!buf) return new Response("غير موجود", { status: 404 });
  return new Response(
    t.d
      ? "\uFEFF" + (await markHtml(decodeHtml(buf).replace(/^\uFEFF/, ""), t.w ?? "guest"))
      : embedHtml(decodeHtml(buf)),
    {
      headers: {
        "content-type": t.d ? "application/octet-stream" : "text/html; charset=utf-8",
        "cache-control": "private, no-store",
        "x-robots-tag": "noindex, nofollow",
        "referrer-policy": "no-referrer",
        "content-security-policy": `sandbox ${HTML_SANDBOX}; frame-ancestors 'self'`,
        "content-disposition": `${t.d ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(a.name)}`,
      },
    },
  );
}
export async function deleteAsset(a: Asset) {
  if (a.provider === "bunny") await bunny("DELETE", `/videos/${a.ref}`).catch((e) => console.error(e));
  else if (a.provider === "s3") await s3().fetch(s3Url(a.ref), { method: "DELETE" });
  else
    await Promise.all([
      rm(dir("hls", a.id), { recursive: true, force: true }),
      rm(dir("incoming", a.id), { force: true }),
      a.kind !== "video" ? rm(localPath(a), { force: true }) : null,
    ]);
  await db.delete(mediaAssets).where(eq(mediaAssets.id, a.id));
}
