"use client";
import { useEffect, useRef, useState } from "react";
import { call } from "./client";

/** يعرض PDF داخل الموقع على أي جهاز (الجوال ما يعرضه داخل iframe) */
export function PdfView({ itemId, mediaId, title }: { itemId: string; mediaId: string; title: string }) {
  const box = useRef<HTMLDivElement>(null), [state, set] = useState<"loading" | "ok" | string>("loading"), [n, again] = useState(0);
  useEffect(() => {
    let dead = false, doc: { destroy(): Promise<void> } | null = null, io: IntersectionObserver | null = null;
    const el = box.current!;
    (async () => {
      set("loading"); el.replaceChildren();
      const [{ url }, pdf] = await Promise.all([call("file", { itemId, mediaId, download: false }), import("pdfjs-dist")]);
      pdf.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const task = pdf.getDocument({ url, standardFontDataUrl: "/pdf/standard_fonts/", cMapUrl: "/pdf/cmaps/", cMapPacked: true, wasmUrl: "/pdf/wasm/" });
      const d = await task.promise;
      doc = task;
      if (dead) return;
      const width = Math.min(900, el.clientWidth - 24), dpr = Math.min(2, devicePixelRatio || 1);
      const first = (await d.getPage(1)).getViewport({ scale: 1 });
      io = new IntersectionObserver((es) => es.forEach(async (e) => {
        if (!e.isIntersecting) return;
        const c = e.target as HTMLCanvasElement;
        io!.unobserve(c);
        const page = await d.getPage(+c.dataset.n!), base = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: (width / base.width) * dpr });
        c.width = vp.width; c.height = vp.height; c.style.height = "auto";
        await page.render({ canvas: c, viewport: vp }).promise;
      }), { root: el, rootMargin: "600px" });
      for (let i = 1; i <= d.numPages; i++) {
        const c = document.createElement("canvas");
        c.dataset.n = String(i); c.width = width; c.height = (width * first.height) / first.width; c.style.width = `${width}px`;
        c.setAttribute("role", "img"); c.setAttribute("aria-label", `${title}، صفحة ${i} من ${d.numPages}`);
        el.append(c); io.observe(c);
      }
      set("ok");
    })().catch((e) => { if (!dead) { console.warn(e); set((e as Error).message || "تعذّر عرض الملف"); } });
    return () => { dead = true; io?.disconnect(); void doc?.destroy(); };
  }, [itemId, mediaId, title, n]);
  return (
    <div>{state === "loading" && <div className="sk" style={{ height: 420 }} role="status" aria-label="جاري تحميل الملف" />}
      {state !== "loading" && state !== "ok" && <div className="card empty"><p>تعذّر عرض الملف.</p><button className="btn" onClick={() => again(n + 1)}>حاول مرة ثانية</button></div>}
      <div ref={box} className="pdfv" tabIndex={0} role="region" aria-label={title} style={state === "ok" ? undefined : { height: 0, padding: 0, overflow: "hidden" }} /></div>
  );
}
