"use client";
import { useEffect, useState } from "react";
import { bytes, clock } from "@/lib/fmt";
import { call, toast } from "../client";
import { Ic } from "../ui";

export type AssetLite = { id: string; kind: "video" | "pdf"; name: string; size: number; status: string; durationSec: number; uses: string[] };
export async function uploadFile(file: File, kind: "video" | "pdf", onProgress: (p: number) => void): Promise<string> {
  const plan = await call("uploadStart", { kind, name: file.name, size: file.size });
  if (plan.via === "tus") {
    const { Upload } = await import("tus-js-client");
    await new Promise<void>((ok, no) => {
      const u = new Upload(file, { endpoint: plan.endpoint, headers: plan.headers, retryDelays: [0, 3000, 5000, 10000, 20000, 60000], metadata: { filetype: file.type, title: file.name }, onError: () => no(new Error("انقطع الرفع. حاول مرة ثانية.")), onProgress: (a, b) => onProgress((a / b) * 100), onSuccess: () => ok() });
      u.findPreviousUploads().then((p) => { if (p[0]) u.resumeFromPreviousUpload(p[0]); u.start(); }).catch(() => u.start());
    });
  } else await new Promise<void>((ok, no) => {
    const x = new XMLHttpRequest();
    x.open("PUT", plan.url);
    for (const [k, v] of Object.entries(plan.headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress((e.loaded / e.total) * 100);
    x.onload = () => { if (x.status < 300) return ok(); let m = "ما اكتمل الرفع"; try { m = JSON.parse(x.responseText).error ?? m; } catch { /* رد غير متوقع */ } no(new Error(m)); };
    x.onerror = () => no(new Error("انقطع الرفع. تأكد من الاتصال وحاول مرة ثانية."));
    x.send(file);
  });
  await call("uploadFinish", { assetId: plan.assetId });
  return plan.assetId;
}
export const kindOf = (n: string) => (/\.pdf$/i.test(n) ? "pdf" : /\.(mp4|mov|m4v|mkv|webm)$/i.test(n) ? "video" : null);

export function UploadBox({ kind, multiple, onDone }: { kind?: "video" | "pdf"; multiple?: boolean; onDone: (id: string, name: string, k: "video" | "pdf") => void }) {
  const [jobs, setJobs] = useState<{ k: string; name: string; p: number; err?: string }[]>([]), [over, setOver] = useState(false);
  const busy = jobs.some((j) => !j.err && j.p < 101);
  useEffect(() => { if (!busy) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener("beforeunload", f); return () => window.removeEventListener("beforeunload", f); }, [busy]);
  const add = async (files: File[]) => {
    for (const f of multiple ? files : files.slice(0, 1)) {
      const k = kindOf(f.name), key = f.name + f.size + Date.now();
      if (!k || (kind && k !== kind)) { toast(kind === "pdf" ? "اختر ملف PDF" : kind === "video" ? "اختر ملف فيديو" : `الملف ${f.name} غير مدعوم`, true); continue; }
      const set = (v: object) => setJobs((l) => l.map((j) => (j.k === key ? { ...j, ...v } : j)));
      setJobs((l) => [...l, { k: key, name: f.name, p: 0 }]);
      try { const id = await uploadFile(f, k, (p) => set({ p })); set({ p: 101 }); toast(`انرفع ${f.name}`); onDone(id, f.name, k); setTimeout(() => setJobs((l) => l.filter((j) => j.k !== key)), 2500); } catch (e) { set({ err: (e as Error).message }); }
    }
  };
  return (
    <div><label className={`drop ${over ? "over" : ""}`} style={{ padding: 22 }} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]); }}>
      <input type="file" className="sr" multiple={multiple} accept={kind === "pdf" ? ".pdf" : kind === "video" ? "video/*,.mkv" : ".pdf,video/*,.mkv"} onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ""; }} /><Ic n="upload" /> <b>اختر {multiple ? "ملفات" : "ملفًا"} أو اسحبها هنا</b><div className="sm mut">{kind === "pdf" ? "PDF حتى 60 MB" : kind === "video" ? "MP4 أو MOV أو MKV حتى 10 GB" : "فيديو حتى 10 GB، وPDF حتى 60 MB"}</div></label>
      {jobs.map((j) => <div key={j.k} style={{ marginTop: 10 }}><div className="row sm"><bdi style={{ flex: 1, overflowWrap: "anywhere" }}>{j.name}</bdi>{j.err ? <span className="err">{j.err}</span> : <span>{j.p > 100 ? "اكتمل" : `${Math.floor(j.p)}%`}</span>}</div>{!j.err && <div className="prog"><i style={{ width: `${Math.min(100, j.p)}%` }} /></div>}</div>)}</div>
  );
}

export const STATUS_MEDIA: Record<string, [string, string]> = { uploading: ["ما اكتمل رفعه", "bad"], processing: ["يتجهز", "warn"], ready: ["جاهز", "ok"], failed: ["فشل", "bad"] };
/** اختيار ملف من المكتبة أو رفع جديد، مع تنبيه إذا مستخدم في مكان ثاني */
export function MediaPicker({ kind, value, onChange, assets, label }: { kind: "video" | "pdf"; value: string | null; onChange: (id: string | null) => void; assets: AssetLite[]; label: string }) {
  const [extra, setExtra] = useState<AssetLite[]>([]), [up, setUp] = useState(false);
  const list = [...extra.filter((e) => !assets.some((a) => a.id === e.id)), ...assets].filter((a) => a.kind === kind && a.status !== "uploading"), cur = list.find((a) => a.id === value);
  return (
    <div className="stackg" style={{ gap: 8 }}><label style={{ display: "grid", gap: 6, fontWeight: 500 }}>{label}<select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}><option value="">بدون ملف</option>{list.map((a) => <option key={a.id} value={a.id}>{a.name}{a.durationSec ? ` (${clock(a.durationSec)})` : ` (${bytes(a.size)})`}{a.status !== "ready" ? ` — ${STATUS_MEDIA[a.status][0]}` : ""}</option>)}</select></label>
      {cur && cur.uses.length > 0 && <div className="alert warn sm" style={{ display: "block" }}><b>{cur.uses.length === 1 ? "هذا الملف مستخدم في مكان واحد" : cur.uses.length === 2 ? "هذا الملف مستخدم في مكانين" : `هذا الملف مستخدم في ${cur.uses.length} أماكن`}</b>، والربط هنا ما يكرره: {cur.uses.join("، ")}</div>}
      {up ? <UploadBox kind={kind} onDone={(id, name) => { setExtra((l) => [{ id, name, kind, size: 0, status: "processing", durationSec: 0, uses: [] }, ...l]); onChange(id); setUp(false); }} /> : <div><button type="button" className="btn" onClick={() => setUp(true)}><Ic n="upload" /> رفع ملف جديد</button></div>}</div>
  );
}
