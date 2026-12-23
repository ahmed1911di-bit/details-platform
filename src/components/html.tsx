"use client";
import { useEffect, useRef, useState } from "react";
import { HTML_SANDBOX } from "@/lib/html";
import { call, toast } from "./client";
import { Ic } from "./ui";

/** ملف HTML مرفوع يظهر كجزء من صفحة الدرس، داخل إطار معزول */
export function HtmlView({ itemId, mediaId, title, download }: { itemId: string; mediaId: string; title: string; download: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null), [url, setUrl] = useState(""), [err, setErr] = useState(false), [n, again] = useState(0), [h, setH] = useState(0), [full, setFull] = useState(false);
  useEffect(() => {
    let dead = false;
    setErr(false); setUrl(""); setH(0);
    call("file", { itemId, mediaId, download: false }).then((r) => { if (!dead) setUrl(r.url); }, () => { if (!dead) setErr(true); });
    return () => { dead = true; };
  }, [itemId, mediaId, n]);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      const f = ref.current, m = e.data as { details?: string; h?: number; y?: number; frame?: number; esc?: number } | null;
      if (!f || e.source !== f.contentWindow || m?.details !== "html") return;
      if (m.frame) setH(0);
      else if (m.esc) setFull(false);
      else if (Number.isFinite(m.h)) setH(Math.min(60_000, Math.max(120, m.h!)));
      else if (Number.isFinite(m.y)) {
        const box = f.parentElement!;
        if (box.scrollHeight > box.clientHeight + 1) box.scrollTo({ top: f.offsetTop + m.y!, behavior: "smooth" });
        else window.scrollTo({ top: window.scrollY + f.getBoundingClientRect().top + m.y! - 80, behavior: "smooth" });
      }
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, []);
  useEffect(() => {
    if (!full) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    window.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  }, [full]);
  const save = async () => {
    try { window.location.href = (await call("file", { itemId, mediaId, download: true })).url; toast("بدأ التحميل"); } catch (e) { toast((e as Error).message, true); }
  };
  if (err) return <div className="card empty"><p>تعذّر عرض الصفحة.</p><button className="btn" onClick={() => again(n + 1)}>حاول مرة ثانية</button></div>;
  return (
    <div className={`htmlv ${full ? "full" : ""}`}>
      <div className="hbar"><b className="sm ttl">{full ? <bdi>{title}</bdi> : null}</b>{download && <button className="btn s" onClick={save}><Ic n="dl" /> تحميل</button>}<button className="btn s" onClick={() => setFull(!full)}>{full ? <><Ic n="x" /> إغلاق</> : <><Ic n="full" /> تكبير</>}</button></div>
      <div className="hbox">{url ? <iframe ref={ref} src={url} title={title} sandbox={HTML_SANDBOX} allow="clipboard-write *; fullscreen *" referrerPolicy="no-referrer" className={h ? "" : "fr"} style={h ? { height: h } : undefined} /> : <div className="sk" style={{ height: 420 }} role="status" aria-label="جاري فتح الصفحة" />}</div>
    </div>
  );
}
