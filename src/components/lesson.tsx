"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { clock } from "@/lib/fmt";
import { call, toast, useAct } from "./client";
import { playerNow, seekTo } from "./player";
import { Bd, Ic } from "./ui";

export function LessonActions({ itemId, done, fav, canDone, course }: { itemId: string; done: boolean; fav: boolean; canDone: boolean; course: string }) {
  const [d, setD] = useState(done), [f, setF] = useState(fav), { busy, run } = useAct();
  useEffect(() => { void call("opened", { itemId }).catch(() => {}); }, [itemId]);
  return (
    <>{canDone ? <button className={`btn ${d ? "soft" : "pri"} ${busy ? "busy" : ""}`} aria-pressed={d} onClick={async () => { const v = !d; setD(v); if (!(await run(() => call("done", { itemId, done: v }), v ? `تم! تحدّث تقدّمك في ${course}` : "ألغينا تحديد الإكمال"))) setD(!v); }}><Ic n="check" /> {d ? "مكتمل — تراجع" : "تم"}</button>
      : done ? <span className="chip ok"><Ic n="check" /> مكتمل</span> : null}
      <button className={`btn ${f ? "soft" : ""}`} aria-pressed={f} onClick={async () => { const v = !f; setF(v); if (!(await run(() => call("favorite", { itemId, on: v }), v ? "انضاف للمفضلة" : "انشال من المفضلة"))) setF(!v); }}><Ic n="star" /> {f ? "في المفضلة" : "المفضلة"}</button></>
  );
}

/** فهرس المادة: عمود جانبي في الكمبيوتر، ولوحة منزلقة في الجوال */
export function IndexDrawer({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false), ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    ref.current?.querySelector(".it.cur")?.scrollIntoView({ block: "center" });
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);
  return (
    <><button className="btn idxb" onClick={() => setOpen(true)}><Ic n="list" /> محتوى المادة</button>
      {open && <div className="drawer open"><div className="bk" onClick={() => setOpen(false)} /><div className="pn imap" style={{ padding: 0 }} ref={ref} role="dialog" aria-modal="true" aria-label="محتوى المادة" onClick={(e) => (e.target as Element).closest("a") && setOpen(false)}>
        <div className="row" style={{ padding: 10, position: "sticky", top: 0, background: "var(--card)", zIndex: 2, borderBottom: "1px solid var(--line)" }}><b style={{ flex: 1 }}>محتوى المادة</b><button className="btn icon" onClick={() => setOpen(false)} aria-label="إغلاق" autoFocus><Ic n="x" /></button></div>{children}</div></div>}</>
  );
}
/** زر يخفي عمود المحتوى ويرجّعه بدون ما يوقف الفيديو. الاختيار ينحفظ على الجهاز */
export function IndexToggle({ off }: { off: boolean }) {
  const [h, setH] = useState(off), ref = useRef<HTMLButtonElement>(null);
  const go = () => { const v = !h; setH(v); ref.current?.closest(".wrap")?.querySelector(".lsn")?.setAttribute("data-idx", v ? "off" : "on"); document.cookie = `idx=${v ? "off" : "on"};path=/;max-age=31536000;samesite=lax`; };
  return <button ref={ref} className="btn idxt" onClick={go} aria-expanded={!h}><Ic n="list" /> {h ? "إظهار المحتوى" : "إخفاء المحتوى"}</button>;
}
export function HereButton({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null);
  const go = (smooth: boolean) => {
    const box = ref.current?.closest(".idx,.pn"), cur = box?.querySelector<HTMLElement>(".it.cur");
    if (!box || !cur) return;
    for (let d = cur.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
    box.scrollTo({ top: cur.offsetTop - 160, behavior: smooth ? "smooth" : "auto" });
  };
  useEffect(() => { go(false); }, []);
  return <button className="here" ref={ref} onClick={() => go(true)}><Ic n="pin" /> أنت هنا: {children}</button>;
}

type Note = { id: string; sec: number; text: string };
export function NotesBox({ itemId, initial }: { itemId: string; initial: Note[] }) {
  const [list, setList] = useState(initial), [text, setText] = useState(""), [t, setT] = useState(0), { busy, run } = useAct();
  useEffect(() => { const f = () => setT(Math.floor(playerNow())); f(); window.addEventListener("player-time", f); return () => window.removeEventListener("player-time", f); }, []);
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return toast("اكتب الملاحظة أولًا", true);
    const n = await run(() => call("noteAdd", { itemId, sec: t, text }), (r) => `انحفظت الملاحظة عند ${r.at}`, false);
    if (n) { setList((l) => [...l, n].sort((a, b) => a.sec - b.sec)); setText(""); }
  };
  return (
    <div className="card"><h3><Ic n="note" /> ملاحظاتي على الدرس</h3>
      <form className="row" style={{ flexWrap: "nowrap" }} onSubmit={add}><input value={text} onChange={(e) => setText(e.target.value)} placeholder="اكتب ملاحظة عند هذه الدقيقة…" maxLength={1000} aria-label="ملاحظة" dir="auto" /><button className={`btn pri ${busy ? "busy" : ""}`} style={{ flex: "none" }}><Ic n="plus" /> <bdi className="mono" dir="ltr">{clock(t)}</bdi></button></form>
      <div style={{ marginTop: 10 }}>{list.map((n) => <NoteRow key={n.id} n={n} onGo={() => seekTo(n.sec)} onGone={() => setList((l) => l.filter((x) => x.id !== n.id))} />)}
        {!list.length && <p className="sm mut" style={{ margin: 0 }}>ما عندك ملاحظات للحين. اكتب ملاحظتك وتنحفظ عند الدقيقة اللي أنت فيها.</p>}</div></div>
  );
}
export function NoteRow({ n, onGo, onGone }: { n: Note; onGo?: () => void; onGone?: () => void }) {
  const r = useRouter(), { run } = useAct(), [edit, setEdit] = useState<string | null>(null), [text, setText] = useState(n.text), [gone, setGone] = useState(false);
  if (gone) return null;
  return (
    <div className="note"><button className="nt" onClick={onGo ?? (() => r.push(`/lesson/${(n as Note & { itemId?: string }).itemId}?t=${n.sec}`))} aria-label={`افتح عند ${clock(n.sec)}`}><bdi className="mono" dir="ltr">{clock(n.sec)}</bdi></button>
      {edit === null ? <span style={{ flex: 1, paddingTop: 8, overflowWrap: "anywhere" }}><Bd>{text}</Bd></span>
        : <form className="row" style={{ flex: 1 }} onSubmit={async (e) => { e.preventDefault(); if (await run(() => call("noteEdit", { id: n.id, text: edit }), "تم حفظ الملاحظة", false)) { setText(edit); setEdit(null); } }}><input value={edit} onChange={(e) => setEdit(e.target.value)} autoFocus style={{ flex: "1 1 180px" }} aria-label="تعديل الملاحظة" dir="auto" /><button className="btn pri">حفظ</button><button type="button" className="btn" onClick={() => setEdit(null)}>إلغاء</button></form>}
      {edit === null && <><button className="btn icon" onClick={() => setEdit(text)} aria-label="تعديل"><Ic n="edit" /></button><button className="btn icon" onClick={async () => { if (await run(() => call("noteDelete", { id: n.id }), "انحذفت الملاحظة", false)) { setGone(true); onGone?.(); } }} aria-label="حذف"><Ic n="trash" /></button></>}</div>
  );
}

type SQ = { id: string; type: string; prompt: string; options: string[] };
export function SurveyForm({ itemId, qs }: { itemId: string; qs: SQ[] }) {
  const { busy, run } = useAct();
  return (
    <form className="card form" onSubmit={(e) => { e.preventDefault(); const answers = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; void run(() => call("survey", { itemId, answers }), "شكرًا! وصلتنا إجاباتك"); }}>
      <p className="mut" style={{ margin: 0 }}>دقيقة وحدة من وقتك تساعدنا نطوّر المادة.</p>
      {qs.map((q) => <fieldset className="svq" key={q.id}><legend><Bd>{q.prompt}</Bd></legend>
        {q.type === "rating" ? <div className="stars">{[1, 2, 3, 4, 5].map((n) => <label key={n}><input type="radio" name={q.id} value={n} required aria-label={`${n} من 5`} /><span>{n}</span></label>)}</div>
          : q.type === "choice" ? q.options.map((o) => <label className="opt" key={o}><input type="radio" name={q.id} value={o} required /> <Bd>{o}</Bd></label>)
            : <textarea name={q.id} maxLength={1000} placeholder="اختياري" aria-label={q.prompt} />}</fieldset>)}
      <button className={`btn pri big ${busy ? "busy" : ""}`}>إرسال الاستبيان</button></form>
  );
}
