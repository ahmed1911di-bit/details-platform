"use client";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { call, toast } from "./client";
import { Ic } from "./ui";

const ZOOMS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3],
  FIT = ZOOMS.indexOf(1);
const MAX_PIXELS = 12e6; // حد أمان لذاكرة الجوال لكل صفحة

/** يعرض PDF داخل الموقع على أي جهاز (الجوال ما يعرضه داخل iframe) */
function PdfPages({
  itemId,
  mediaId,
  title,
  zoom,
  onPage,
}: {
  itemId: string;
  mediaId: string;
  title: string;
  zoom: number;
  onPage?: (page: number, total: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null),
    report = useRef(onPage),
    [doc, setDoc] = useState<PDFDocumentProxy | null>(null),
    [err, setErr] = useState(""),
    [n, again] = useState(0);
  useEffect(() => {
    report.current = onPage;
  });

  useEffect(() => {
    let dead = false,
      task: { destroy(): Promise<void> } | null = null;
    setErr("");
    setDoc(null);
    (async () => {
      const [{ url }, pdf] = await Promise.all([
        // بدون درس: من مكتبة الوسائط في لوحة التحكم
        itemId ? call("file", { itemId, mediaId, download: false }) : call("mediaOpen", { id: mediaId }),
        import("pdfjs-dist"),
      ]);
      if (dead) return;
      pdf.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const t = pdf.getDocument({
        url,
        standardFontDataUrl: "/pdf/standard_fonts/",
        cMapUrl: "/pdf/cmaps/",
        cMapPacked: true,
        wasmUrl: "/pdf/wasm/",
      });
      task = t;
      const d = await t.promise;
      if (!dead) setDoc(d);
    })().catch((e) => {
      if (!dead) {
        console.warn(e);
        setErr((e as Error).message || "تعذّر عرض الملف");
      }
    });
    return () => {
      dead = true;
      void task?.destroy();
    };
  }, [itemId, mediaId, n]);

  useEffect(() => {
    if (!doc) return;
    let dead = false,
      stop = () => {};
    const el = box.current!,
      keep = el.scrollHeight > el.clientHeight ? el.scrollTop / el.scrollHeight : 0;
    (async () => {
      const first = (await doc.getPage(1)).getViewport({ scale: 1 });
      if (dead) return;
      const width = Math.floor(Math.min(900, el.clientWidth - 24) * zoom),
        dpr = Math.min(2, devicePixelRatio || 1);
      const tasks = new Map<HTMLCanvasElement, RenderTask>(),
        near = new Set<HTMLCanvasElement>();
      const free = (c: HTMLCanvasElement) => {
        tasks.get(c)?.cancel();
        tasks.delete(c);
        c.width = c.height = 0;
      };
      const draw = async (c: HTMLCanvasElement) => {
        const page = await doc.getPage(+c.dataset.n!);
        if (dead || !near.has(c) || tasks.has(c)) return;
        const base = page.getViewport({ scale: 1 }),
          h = (width * base.height) / base.width;
        const vp = page.getViewport({
          scale: (width / base.width) * Math.min(dpr, Math.sqrt(MAX_PIXELS / (width * h))),
        });
        c.width = vp.width;
        c.height = vp.height;
        c.style.height = `${h}px`;
        const t = page.render({ canvas: c, viewport: vp });
        tasks.set(c, t);
        await t.promise;
      };
      // نرسم الصفحات القريبة فقط ونفرّغ البعيدة، عشان الملفات الطويلة ما تعلّق الجوال
      const io = new IntersectionObserver(
        (es) =>
          es.forEach((e) => {
            const c = e.target as HTMLCanvasElement;
            if (e.isIntersecting) {
              near.add(c);
              draw(c).catch((x) => {
                if ((x as Error).name !== "RenderingCancelledException") console.warn(x);
              });
            } else {
              near.delete(c);
              free(c);
            }
          }),
        { root: el, rootMargin: "800px" },
      );
      const pages = Array.from({ length: doc.numPages }, (_, k) => {
        const c = document.createElement("canvas");
        c.dataset.n = String(k + 1);
        c.style.width = `${width}px`;
        c.style.height = `${(width * first.height) / first.width}px`;
        c.setAttribute("role", "img");
        c.setAttribute("aria-label", `${title}، صفحة ${k + 1} من ${doc.numPages}`);
        return c;
      });
      el.replaceChildren(...pages);
      el.scrollTop = keep * el.scrollHeight;
      el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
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
      stop = () => {
        el.removeEventListener("scroll", where);
        io.disconnect();
        pages.forEach(free);
      };
    })().catch((e) => {
      if (!dead) {
        console.warn(e);
        setErr("تعذّر عرض الملف");
      }
    });
    return () => {
      dead = true;
      stop();
    };
  }, [doc, zoom, title]);

  const ok = doc && !err;
  return (
    <div>
      {!doc && !err && <div className="sk pdfsk" role="status" aria-label="جاري فتح الملف" />}
      {err && (
        <div className="card empty">
          <p>تعذّر عرض الملف. حاول مرة ثانية، أو حمّله على جهازك.</p>
          <button type="button" className="btn" onClick={() => again(n + 1)}>
            حاول مرة ثانية
          </button>
        </div>
      )}
      <div
        ref={box}
        className="pdfv"
        tabIndex={0}
        role="region"
        aria-label={title}
        style={ok ? undefined : { height: 0, padding: 0, overflow: "hidden" }}
      />
    </div>
  );
}

async function downloadFile(itemId: string, mediaId: string) {
  try {
    const { url, marked } = await call("file", { itemId, mediaId, download: true });
    window.location.href = url;
    toast(marked ? "بدأ التحميل. النسخة باسمك" : "بدأ التحميل");
  } catch (e) {
    toast((e as Error).message, true);
  }
}

/** مستعرض PDF داخل الصفحة نفسها: الصفحات، ورقم الصفحة، والتكبير */
export function PdfView({ itemId, mediaId, title }: { itemId: string; mediaId: string; title: string }) {
  const [z, setZ] = useState(FIT),
    [at, setAt] = useState<[number, number] | null>(null);
  return (
    <div className="pdfbox">
      <PdfPages
        itemId={itemId}
        mediaId={mediaId}
        title={title}
        zoom={ZOOMS[z]}
        onPage={(p, t) => setAt([p, t])}
      />
      <div className="pdfbar">
        <span className="sm mut" role="status">
          {at ? `صفحة ${at[0]} من ${at[1]}` : "جاري فتح الملف…"}
        </span>
        <span className="sp" />
        <button
          type="button"
          className="btn icon"
          onClick={() => setZ(z - 1)}
          disabled={!at || z === 0}
          aria-label="تصغير"
        >
          −
        </button>
        <span className="sm" style={{ minWidth: 48, textAlign: "center" }}>
          {ZOOMS[z] * 100}%
        </span>
        <button
          type="button"
          className="btn icon"
          onClick={() => setZ(z + 1)}
          disabled={!at || z === ZOOMS.length - 1}
          aria-label="تكبير"
        >
          +
        </button>
      </div>
    </div>
  );
}

/** صف ملف PDF: زر «عرض» يفتحه تحته في نفس الصفحة، وزر يحمّله. shown: الملف معروض أصلًا فوق */
export function FileButton({
  itemId,
  mediaId,
  label,
  sub,
  open,
  shown,
}: {
  itemId: string;
  mediaId: string;
  label: string;
  sub: string;
  open: boolean;
  shown?: boolean;
}) {
  const [show, setShow] = useState(false),
    [closing, setClosing] = useState(false),
    row = useRef<HTMLDivElement>(null),
    box = useRef<HTMLDivElement>(null),
    pid = useId();
  /** ينطوي بهدوء لين يوصل زره، وبعدها ينشال من الصفحة */
  const hide = () => {
    const e = box.current;
    if (!e || closing) return;
    const end = () => {
      setShow(false);
      setClosing(false);
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return end();
    setClosing(true);
    // الكرت كله ينطوي لين مقاسه وهو مقفول بالضبط، فما فيه نقزة في الآخر. واللي تحت الشاشة ما نحرّكه
    const card = row.current!,
      full = card.offsetHeight,
      gap = parseFloat(getComputedStyle(card).rowGap) || 0,
      seen = innerHeight - card.getBoundingClientRect().top,
      to = full - e.offsetHeight - gap,
      from = Math.min(full, Math.max(seen, to + 160));
    const fade = e.animate([{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], {
      duration: 560,
      fill: "forwards",
    });
    const flat = { overflow: "hidden", alignContent: "flex-start" };
    const a = card.animate(
      [
        { height: `${from}px`, ...flat },
        { height: `${to}px`, ...flat },
      ],
      { duration: 560, easing: "cubic-bezier(.45,.05,.3,1)", fill: "forwards" },
    );
    a.onfinish = () => {
      // لازم ينشال الملف من الصفحة قبل ما نوقف الحركة، وإلا يرجع يبان مفتوح للحظة
      flushSync(end);
      a.cancel();
      fade.cancel();
    };
  };
  useEffect(() => {
    if (show && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      box.current?.animate(
        [
          { opacity: 0, transform: "translateY(-10px)" },
          { opacity: 1, transform: "none" },
        ],
        {
          duration: 300,
          easing: "cubic-bezier(.3,.8,.3,1)",
        },
      );
    if (show)
      row.current?.scrollIntoView({
        block: "nearest",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
  }, [show]);
  const name = (
    <>
      <span className="tic t-pdf">
        <Ic n="pdf" />
      </span>
      <span className="nm">
        <bdi>{label}</bdi>
        <span className="xs mut" style={{ display: "block" }}>
          {sub}
        </span>
      </span>
    </>
  );
  if (!open)
    return (
      <button
        type="button"
        className="file"
        style={{ width: "100%", cursor: "pointer" }}
        onClick={() => toast("اشترك في المادة لفتح الملفات")}
      >
        {name}
        <Ic n="lock" c="lockico" />
      </button>
    );
  return (
    <div className="file pdff" ref={row}>
      {name}
      <span className="acts">
        {!shown && (
          <button
            type="button"
            className="btn soft s"
            onClick={() => (show ? hide() : setShow(true))}
            aria-expanded={show && !closing}
            aria-controls={pid}
            aria-label={`${show && !closing ? "إخفاء" : "عرض"} ${label}`}
          >
            <Ic n={show && !closing ? "x" : "eye"} /> {show && !closing ? "إخفاء" : "عرض"}
          </button>
        )}
        <button
          type="button"
          className="btn s"
          onClick={() => downloadFile(itemId, mediaId)}
          aria-label={`تحميل ${label}`}
        >
          <Ic n="dl" /> تحميل
        </button>
      </span>
      {!shown && (
        <div id={pid} className="pdfin" hidden={!show} ref={box}>
          {show && <PdfView itemId={itemId} mediaId={mediaId} title={label} />}
        </div>
      )}
    </div>
  );
}
