"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AdminNav } from "@/lib/admin-nav";
import { ago } from "@/lib/fmt";
import { call } from "./client";
import type { IconName } from "./icons";
import { ADMIN_GROUPS } from "@/lib/perms";
import { PreviewBtn } from "./preview";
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

const out = async () => { await call("logout"); window.location.replace("/"); };
type L = [href: string, icon: IconName, label: string];
/** قائمة الثلاث خطوط: مقسّمة أقسام. للإدارة تبويبين: لوحة التحكم، والموقع */
function Menu({ me, admin, courses, bank, path, onClose }: { me: Me; admin: AdminNav | null; courses: { slug: string; name: string; tone: number }[]; bank: string; path: string; onClose: () => void }) {
  const [adm, setAdm] = useState(!!admin && path.startsWith("/admin")), box = useRef<HTMLElement>(null), cur = path.split("/")[2] ?? "home";
  // تفتح عند المكان اللي أنت فيه
  useLayoutEffect(() => { const b = box.current, a = b?.querySelector<HTMLElement>("[aria-current]"); if (b) b.scrollTop = a ? Math.max(0, a.offsetTop - b.clientHeight / 2) : 0; }, [adm]);
  useEffect(() => { const w = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = w; }; }, []);
  const on = (h: string) => (h === "/" ? path === "/" : path === h || path.startsWith(h + "/"));
  const link = ([h, i, l]: L) => <Link key={h + l} href={h} onClick={onClose} aria-current={on(h) ? "page" : undefined}><Ic n={i} /><span><Bd>{l}</Bd></span></Link>;
  const group = (t: string, l: React.ReactNode) => <section key={t}>{t && <h3>{t}</h3>}{l}</section>;
  const exams: L[] = [[bank, "exam", "بنك الاختبارات"], ["/announcements", "mega", "الإعلانات"]];
  const mine: L[] = [["/my", "home", "لوحتي"], ["/mistakes", "repeat", "أخطائي"], ["/notes", "note", "ملاحظاتي"]];
  return (
    <div className="drawer open"><div className="bk" onClick={onClose} /><nav className="pn" aria-label="القائمة">
      <div className="mnh"><Logo sm /><span className="sp" /><button className="btn icon" onClick={onClose} aria-label="إغلاق" autoFocus><Ic n="x" /></button></div>
      {admin && <div className="seg" role="group" aria-label="القائمة المعروضة"><button aria-pressed={adm} onClick={() => setAdm(true)}>لوحة التحكم</button><button aria-pressed={!adm} onClick={() => setAdm(false)}>الموقع</button></div>}
      <div className="mnb" ref={box as React.RefObject<HTMLDivElement>}>
        {adm && admin ? <>{ADMIN_GROUPS.map(([t, keys]) => { const l = keys.flatMap((k) => admin.find((x) => x.key === k) ?? []); return l.length > 0 && group(t, l.map((x) => <Link key={x.key} href={x.key === "home" ? "/admin" : `/admin/${x.key}`} onClick={onClose} aria-current={path.startsWith("/admin") && cur === x.key ? "page" : undefined}><Ic n={x.icon} /><span>{x.label}</span>{x.n > 0 && <em className="badge">{x.n}</em>}</Link>)); })}
          {group("شوف الموقع بعين الطالب", <><PreviewBtn to="/my" cls="mnp">كطالب مشترك</PreviewBtn><PreviewBtn to="/" mode="visitor" cls="mnp">كزائر</PreviewBtn></>)}</>
          : <>{group("", link(["/", "home", "الرئيسية"]))}
            {me?.role === "student" && group("مذاكرتي", mine.map(link))}
            {group(me?.role === "student" ? "موادي" : "المواد", courses.map((c) => <Link key={c.slug} href={`/courses/${c.slug}`} onClick={onClose} aria-current={on(`/courses/${c.slug}`) ? "page" : undefined}><i className={`mdot cv${c.tone}`}><Ic n="code" /></i><span><Bd>{c.name}</Bd></span></Link>))}
            {group("اختبارات وأخبار", exams.map(link))}
            {me ? group("حسابي", <>{link(["/account", "user", "بيانات حسابي"])}<button onClick={() => void out()}><Ic n="logout" /><span>تسجيل خروج</span></button></>) : <Link className="btn pri" href="/login" onClick={onClose}>تسجيل / دخول</Link>}</>}
      </div>
      {!adm && <div className="mnf">{[["/about", "من أنا"], ["/contact", "تواصل"], ["/legal/terms", "الشروط"], ["/legal/privacy", "الخصوصية"]].map(([h, l]) => <Link key={h} href={h} onClick={onClose}>{l}</Link>)}</div>}</nav></div>
  );
}

export function Header({ me, admin, unread, notifs, courses }: { admin: AdminNav | null; me: Me; unread: number; notifs: Notif[]; courses: { slug: string; name: string; tone: number }[] }) {
  const path = usePathname(), [open, setOpen] = useState(false), [bell, setBell] = useState(false), [acc, setAcc] = useState(false), [off, setOff] = useState(false), [seen, setSeen] = useState(false);
  useEffect(() => setSeen(false), [unread]);
  const openBell = () => { setBell(!bell); setAcc(false); if (!bell && unread && !seen) { setSeen(true); void call("notifsRead").catch(() => setSeen(false)); } }, fresh = seen ? 0 : unread, news = admin?.reduce((a, x) => a + x.n, 0) ?? 0;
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
  return (
    <>
      {off && <div className="offline" role="alert">ما فيه اتصال بالإنترنت. بنرجع نحدّث الصفحة لما يرجع.</div>}
      <header className="hd"><div className="wrap">
        <button className="btn icon mb bell" onClick={() => setOpen(true)} aria-label={`القائمة${news ? `، ${news} بانتظارك في لوحة التحكم` : ""}`} aria-expanded={open}><Ic n="menu" />{news > 0 && <em>{news > 99 ? "99+" : news}</em>}</button>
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
          <button className="it" style={{ alignItems: "center", color: "var(--bad)" }} onClick={() => void out()}><Ic n="logout" />تسجيل خروج</button></div>}
        {bell && <div className="pop"><div className="row" style={{ padding: "8px 14px", borderBottom: "1px solid var(--line)" }}><b>الإشعارات</b></div>
          {notifs.map((n) => <NotifRow key={n.id} n={n} onOpen={() => setBell(false)} />)}
          {!notifs.length && <div className="empty">ما عندك إشعارات للحين</div>}
          <Link className="btn" href="/notifications" style={{ margin: 10, display: "flex" }}>كل الإشعارات</Link></div>}
      </header>
      {open && <Menu me={me} admin={admin} courses={courses} bank={`/exams/${first}`} path={path} onClose={() => setOpen(false)} />}
    </>
  );
}

/** شريط تحميل علوي مع أي انتقال، ومع الدروس يطلع معه تنبيه صغير إذا طوّل */
export function NavProgress() {
  const path = usePathname(), [st, setSt] = useState<"" | "on" | "end">(""), [msg, setMsg] = useState(""), live = useRef(false);
  useEffect(() => { if (!live.current) return; live.current = false; setSt("end"); const t = setTimeout(() => setSt(""), 450); return () => clearTimeout(t); }, [path]);
  useEffect(() => {
    let t = 0, k = 0;
    const show = (m: string) => { clearTimeout(k); live.current = true; setMsg(m); setSt("on"); k = window.setTimeout(() => { live.current = false; setSt(""); }, 15_000); };
    const go = (e: Event) => { clearTimeout(t); show((e as CustomEvent<string>).detail); };
    const f = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a");
      if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || a.target || a.hasAttribute("download") || a.origin !== location.origin || a.pathname === location.pathname || a.pathname.startsWith("/api/")) return;
      clearTimeout(t); t = window.setTimeout(() => show(""), 80);
    };
    document.addEventListener("click", f, true); window.addEventListener("nav-start", go);
    return () => { document.removeEventListener("click", f, true); window.removeEventListener("nav-start", go); clearTimeout(t); clearTimeout(k); };
  }, []);
  return st ? <><div className={`navp ${st}`} role="progressbar" aria-label="جاري فتح الصفحة" />{st === "on" && msg && <div className="navt" role="status"><i className="spin" />{msg}</div>}</> : null;
}
