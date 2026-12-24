"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ago } from "@/lib/fmt";
import { call } from "./client";
import type { IconName } from "./icons";
import { Bd, Ic, Logo } from "./ui";

type Me = { role: "student" | "assistant" | "admin"; name: string; contact: string } | null;
type Notif = { id: string; type: string; text: string; link: string; read: boolean; at: string };
const NICON: Record<string, [IconName, string]> = { content: ["video", "t-video"], ann: ["mega", "t-exam"], expiry: ["clock", "t-quiz"], reply: ["check", "t-text"] };

export function NotifRow({ n, onOpen }: { n: Notif; onOpen?: () => void }) {
  const [i, c] = NICON[n.type] ?? NICON.reply;
  return (
    <Link className={`it ${n.read ? "" : "new"}`} href={n.link} onClick={() => { onOpen?.(); if (!n.read) void call("notifsRead", { id: n.id }, true).catch(() => {}); }}>
      <span className={`tic ${c}`}><Ic n={i} /></span><span className="ti"><span style={{ display: "block" }}><Bd>{n.text}</Bd></span><span className="xs mut">{ago(n.at)}</span></span>
    </Link>
  );
}

export function Header({ me, unread, notifs, courses }: { me: Me; unread: number; notifs: Notif[]; courses: { slug: string; name: string }[] }) {
  const path = usePathname(), [open, setOpen] = useState(false), [bell, setBell] = useState(false), [acc, setAcc] = useState(false), [off, setOff] = useState(false), [seen, setSeen] = useState(false);
  useEffect(() => setSeen(false), [unread]);
  const openBell = () => { setBell(!bell); setAcc(false); if (!bell && unread && !seen) { setSeen(true); void call("notifsRead").catch(() => setSeen(false)); } }, fresh = seen ? 0 : unread;
  const first = courses[1]?.slug ?? courses[0]?.slug ?? "java-1";
  useEffect(() => { setOpen(false); setBell(false); setAcc(false); }, [path]);
  useEffect(() => {
    const f = () => setOff(!navigator.onLine);
    f();
    window.addEventListener("online", f); window.addEventListener("offline", f);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => { window.removeEventListener("online", f); window.removeEventListener("offline", f); };
  }, []);
  useEffect(() => {
    if (!bell && !open && !acc) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { setBell(false); setOpen(false); setAcc(false); } };
    const c = (e: MouseEvent) => { if (!(e.target as Element).closest(".pop,.bell")) { setBell(false); setAcc(false); } };
    window.addEventListener("keydown", k); window.addEventListener("click", c);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("click", c); };
  }, [bell, open, acc]);
  const theme = () => {
    const r = document.documentElement, dark = r.dataset.theme === "dark" || (!r.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
    const to = dark ? "light" : "dark", set = () => { r.dataset.theme = to; };
    // الألوان تتبدل بتلاشي خفيف بدل نقزة
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(set); else set();
    document.cookie = `theme=${to};path=/;max-age=31536000;samesite=lax`;
  };
  const staff = me && me.role !== "student";
  const nav: [string, string, string][] = [["/", "الرئيسية", "/"], [`/courses/${first}`, "المواد", "/courses"], [`/exams/${first}`, "بنك الاختبارات", "/exams"], ["/announcements", "الإعلانات", "/announcements"], ["/about", "من أنا", "/about"]];
  const on = (m: string) => (m === "/" ? path === "/" : path.startsWith(m));
  const menu: [string, string][] = [["/", "الرئيسية"], ...courses.map((c) => [`/courses/${c.slug}`, c.name] as [string, string]), [`/exams/${first}`, "بنك الاختبارات"], ["/announcements", "الإعلانات"],
    ...(me?.role === "student" ? [["/my", "لوحتي"], ["/mistakes", "أخطائي"], ["/notes", "ملاحظاتي"], ["/account", "حسابي"]] as [string, string][] : []),
    ...(staff ? [["/admin", "لوحة التحكم"], ["/account", "حسابي"]] as [string, string][] : []), ...(!me ? [["/login", "تسجيل / دخول"]] as [string, string][] : []), ["/about", "من أنا"], ["/contact", "تواصل"]];
  return (
    <>
      {off && <div className="offline" role="alert">ما فيه اتصال بالإنترنت. بنرجع نحدّث الصفحة لما يرجع.</div>}
      <header className="hd"><div className="wrap">
        <button className="btn icon mb" onClick={() => setOpen(true)} aria-label="القائمة" aria-expanded={open}><Ic n="menu" /></button>
        <Link href="/" className="logo" aria-label="ديتيلز — الرئيسية"><Logo /></Link>
        <nav className="nav" aria-label="القائمة الرئيسية">{nav.map(([h, l, m]) => <Link key={m} href={h} className={on(m) ? "on" : ""} aria-current={on(m) ? "page" : undefined}>{l}</Link>)}</nav>
        <div className="hact">
          {me && <button className="btn icon bell" onClick={openBell} aria-label={`الإشعارات${fresh ? `، ${fresh} جديدة` : ""}`} aria-expanded={bell}><Ic n="bell" />{fresh > 0 && <em>{fresh > 99 ? "99+" : fresh}</em>}</button>}
          <button className="btn icon thm" onClick={theme} aria-label="تبديل الوضع الفاتح والداكن"><Ic n="moon" c="tm" /><Ic n="sun" c="ts" /></button>
          {!me ? <Link className="btn pri" href="/login">دخول</Link> : <><Link className="btn hide-m" href={staff ? "/admin" : "/my"}><Ic n="layers" /> {staff ? "لوحة التحكم" : "لوحتي"}</Link>
            <button className="btn soft bell" onClick={() => { setAcc(!acc); setBell(false); }} aria-label="حسابي" aria-expanded={acc}><Ic n="user" /><span className="hide-m">حسابي</span></button></>}
        </div>
      </div>
        {me && acc && <div className="pop" role="dialog" aria-label="حسابي">
          <div className="it" style={{ cursor: "default", alignItems: "center" }}><span className="ava">{(me.name || "؟").slice(0, 1)}</span><span className="ti"><b style={{ display: "block" }}><Bd>{me.name || "بدون اسم"}</Bd></b><bdi className="sm mut" dir="ltr">{me.contact}</bdi></span></div>
          {([["/account", "user", "بيانات حسابي"], staff ? ["/admin", "layers", "لوحة التحكم"] : ["/my", "layers", "لوحتي وموادي"]] as [string, IconName, string][]).map(([h, i, l]) => <Link className="it" key={h} href={h} onClick={() => setAcc(false)} style={{ alignItems: "center" }}><Ic n={i} />{l}</Link>)}
          <button className="it" style={{ alignItems: "center", color: "var(--bad)" }} onClick={async () => { await call("logout"); window.location.replace("/"); }}><Ic n="logout" />تسجيل خروج</button></div>}
        {bell && <div className="pop"><div className="row" style={{ padding: "8px 14px", borderBottom: "1px solid var(--line)" }}><b>الإشعارات</b></div>
          {notifs.map((n) => <NotifRow key={n.id} n={n} onOpen={() => setBell(false)} />)}
          {!notifs.length && <div className="empty">ما عندك إشعارات للحين</div>}
          <Link className="btn" href="/notifications" style={{ margin: 10, display: "flex" }}>كل الإشعارات</Link></div>}
      </header>
      {open && <div className="drawer open"><div className="bk" onClick={() => setOpen(false)} /><nav className="pn" aria-label="القائمة"><div className="row" style={{ marginBottom: 8 }}><Logo sm /><span className="sp" /><button className="btn icon" onClick={() => setOpen(false)} aria-label="إغلاق" autoFocus><Ic n="x" /></button></div>
        {menu.map(([h, l]) => <Link key={h + l} href={h} onClick={() => setOpen(false)}><Bd>{l}</Bd></Link>)}</nav></div>}
    </>
  );
}

/** شريط تقدّم علوي أثناء الانتقال للصفحات العامة (الصفحات الخاصة لها هيكل تحميل) */
export function NavProgress() {
  const path = usePathname(), [on, setOn] = useState(false);
  useEffect(() => setOn(false), [path]);
  useEffect(() => {
    let t = 0;
    const f = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a");
      if (!a || e.defaultPrevented && !a.href || e.metaKey || e.ctrlKey || e.shiftKey || a.target || a.hasAttribute("download") || a.origin !== location.origin || a.pathname === location.pathname) return;
      clearTimeout(t); t = window.setTimeout(() => setOn(true), 120); window.setTimeout(() => setOn(false), 12_000);
    };
    document.addEventListener("click", f, true);
    return () => { document.removeEventListener("click", f, true); clearTimeout(t); };
  }, [path]);
  return on ? <div className="navp" role="progressbar" aria-label="جاري فتح الصفحة" /> : null;
}
