"use client";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { call, toast, Toaster } from "./client";
import { Ic } from "./ui";

const ZOOMS = [1, 1.25, 1.5, 2, 2.5, 3];
const MAX_PIXELS = 12e6; // حد أمان لذاكرة الجوال لكل صفحة

/** يعرض PDF داخل الموقع على أي جهاز (الجوال ما يعرضه داخل iframe) */
export function PdfView({ itemId, mediaId, title, zoom = 1, full, onPage }: { itemId: string; mediaId: string; title: string; zoom?: number; full?: boolean; onPage?: (page: number, total: number) => void }) {
  const box = useRef<HTMLDivElement>(null), report = useRef(onPage), [doc, setDoc] = useState<PDFDocumentProxy | null>(null), [err, setErr] = useState(""), [n, again] = useState(0);
  useEffect(() => { report.current = onPage; });

  useEffect(() => {
    let dead = false, task: { destroy(): Promise<void> } | null = null;
    setErr(""); setDoc(null);
    (async () => {
      const [{ url }, pdf] = await Promise.all([call("file", { itemId, mediaId, download: false }), import("pdfjs-dist")]);
      if (dead) return;
      pdf.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const t = pdf.getDocument({ url, standardFontDataUrl: "/pdf/standard_fonts/", cMapUrl: "/pdf/cmaps/", cMapPacked: true, wasmUrl: "/pdf/wasm/" });
      task = t;
      const d = await t.promise;
      if (!dead) setDoc(d);
    })().catch((e) => { if (!dead) { console.warn(e); setErr((e as Error).message || "تعذّر عرض الملف"); } });
    return () => { dead = true; void task?.destroy(); };
  }, [itemId, mediaId, n]);

  useEffect(() => {
    if (!doc) return;
    let dead = false, stop = () => {};
    const el = box.current!, keep = el.scrollHeight > el.clientHeight ? el.scrollTop / el.scrollHeight : 0;
    (async () => {
      const first = (await doc.getPage(1)).getViewport({ scale: 1 });
      if (dead) return;
      const width = Math.floor(Math.min(900, el.clientWidth - 24) * zoom), dpr = Math.min(2, devicePixelRatio || 1);
      const tasks = new Map<HTMLCanvasElement, RenderTask>(), near = new Set<HTMLCanvasElement>();
      const free = (c: HTMLCanvasElement) => { tasks.get(c)?.cancel(); tasks.delete(c); c.width = c.height = 0; };
      const draw = async (c: HTMLCanvasElement) => {
        const page = await doc.getPage(+c.dataset.n!);
        if (dead || !near.has(c) || tasks.has(c)) return;
        const base = page.getViewport({ scale: 1 }), h = (width * base.height) / base.width;
        const vp = page.getViewport({ scale: (width / base.width) * Math.min(dpr, Math.sqrt(MAX_PIXELS / (width * h))) });
        c.width = vp.width; c.height = vp.height; c.style.height = `${h}px`;
        const t = page.render({ canvas: c, viewport: vp });
        tasks.set(c, t);
        await t.promise;
      };
      // نرسم الصفحات القريبة فقط ونفرّغ البعيدة، عشان الملفات الطويلة ما تعلّق الجوال
      const io = new IntersectionObserver((es) => es.forEach((e) => {
        const c = e.target as HTMLCanvasElement;
        if (e.isIntersecting) { near.add(c); draw(c).catch((x) => { if ((x as Error).name !== "RenderingCancelledException") console.warn(x); }); } else { near.delete(c); free(c); }
      }), { root: el, rootMargin: "800px" });
      const pages = Array.from({ length: doc.numPages }, (_, k) => {
        const c = document.createElement("canvas");
        c.dataset.n = String(k + 1); c.style.width = `${width}px`; c.style.height = `${(width * first.height) / first.width}px`;
        c.setAttribute("role", "img"); c.setAttribute("aria-label", `${title}، صفحة ${k + 1} من ${doc.numPages}`);
        return c;
      });
      el.replaceChildren(...pages);
      el.scrollTop = keep * el.scrollHeight; el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
      pages.forEach((c) => io.observe(c));
      let last = 0;
      const where = () => {
        const mid = el.scrollTop + el.clientHeight / 2;
        let p = pages.findIndex((c) => c.offsetTop + c.offsetHeight > mid) + 1;
        if (!p) p = pages.length;
        if (p !== last) report.current?.((last = p), pages.length);
      };
      where();
      el.addEventListener("scroll", where, { passive: true });
      stop = () => { el.removeEventListener("scroll", where); io.disconnect(); pages.forEach(free); };
    })().catch((e) => { if (!dead) { console.warn(e); setErr("تعذّر عرض الملف"); } });
    return () => { dead = true; stop(); };
  }, [doc, zoom, title]);

  const ok = doc && !err;
  return (
    <div className={full ? "pdfw" : undefined}>
      {!doc && !err && <div className="sk" style={{ height: 420 }} role="status" aria-label="جاري فتح الملف" />}
      {err && <div className="card empty"><p>تعذّر عرض الملف. حاول مرة ثانية، أو حمّله على جهازك.</p><button className="btn" onClick={() => again(n + 1)}>حاول مرة ثانية</button></div>}
      <div ref={box} className="pdfv" tabIndex={0} role="region" aria-label={title} style={ok ? undefined : { height: 0, padding: 0, overflow: "hidden", flex: "none" }} />
    </div>
  );
}

async function downloadFile(itemId: string, mediaId: string) {
  try {
    const { url } = await call("file", { itemId, mediaId, download: true });
    window.location.href = url;
    toast("بدأ التحميل");
  } catch (e) { toast((e as Error).message, true); }
}

/** مستعرض PDF بملء الشاشة: عرض وتكبير وتحميل */
function PdfModal({ itemId, mediaId, title, onClose }: { itemId: string; mediaId: string; title: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), close = useRef(onClose), [z, setZ] = useState(0), [at, setAt] = useState<[number, number] | null>(null);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const d = ref.current!, cancel = (e: Event) => { e.preventDefault(); close.current(); };
    if (!d.open) d.showModal();
    d.addEventListener("cancel", cancel);
    document.body.style.overflow = "hidden";
    return () => { d.removeEventListener("cancel", cancel); document.body.style.overflow = ""; if (d.open) d.close(); };
  }, []);
  return (
    <dialog ref={ref} aria-label={`عرض ${title}`} className="pdfd">
      <header><b className="ttl"><bdi>{title}</bdi></b><button className="btn pri" onClick={() => downloadFile(itemId, mediaId)}><Ic n="dl" /> تحميل</button><button className="btn icon" onClick={onClose} aria-label="إغلاق"><Ic n="x" /></button></header>
      <PdfView full itemId={itemId} mediaId={mediaId} title={title} zoom={ZOOMS[z]} onPage={(p, t) => setAt([p, t])} />
      <footer><span className="sm mut" role="status">{at ? `صفحة ${at[0]} من ${at[1]}` : "جاري فتح الملف…"}</span><span className="sp" />
        <button className="btn icon" onClick={() => setZ(z - 1)} disabled={!at || z === 0} aria-label="تصغير">−</button><span className="sm" style={{ minWidth: 48, textAlign: "center" }}>{ZOOMS[z] * 100}%</span><button className="btn icon" onClick={() => setZ(z + 1)} disabled={!at || z === ZOOMS.length - 1} aria-label="تكبير">+</button></footer>
      <Toaster />
    </dialog>
  );
}

/** صف ملف PDF: زر يعرضه داخل الموقع وزر يحمّله */
export function FileButton({ itemId, mediaId, label, sub, open }: { itemId: string; mediaId: string; label: string; sub: string; open: boolean }) {
  const [show, setShow] = useState(false);
  const name = <><span className="tic t-pdf"><Ic n="pdf" /></span><span className="nm"><bdi>{label}</bdi><span className="xs mut" style={{ display: "block" }}>{sub}</span></span></>;
  if (!open) return <button className="file" style={{ width: "100%", cursor: "pointer" }} onClick={() => toast("اشترك في المادة لفتح الملفات")}>{name}<Ic n="lock" c="lockico" /></button>;
  return (
    <div className="file pdff">{name}
      <span className="acts"><button className="btn soft s" onClick={() => setShow(true)} aria-label={`عرض ${label}`}><Ic n="eye" /> عرض</button><button className="btn s" onClick={() => downloadFile(itemId, mediaId)} aria-label={`تحميل ${label}`}><Ic n="dl" /> تحميل</button></span>
      {show && <PdfModal itemId={itemId} mediaId={mediaId} title={label} onClose={() => setShow(false)} />}
    </div>
  );
}
