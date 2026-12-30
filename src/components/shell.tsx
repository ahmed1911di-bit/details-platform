"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AdminNav } from "@/lib/admin-nav";
import { ago } from "@/lib/fmt";
import { call } from "./client";
import type { IconName } from "./icons";
import { ADMIN_GROUPS } from "@/lib/perms";
import { lockAll, recheck } from "@/lib/offline";
import { useTrap } from "./focus";
import { themeFade } from "./theme-fade";
import { useGlide } from "./glide";
import { MenuGroup } from "./menu-group";
import { PreviewBtn } from "./preview";
import { Bd, Ic, Logo } from "./ui";

type Me = { role: "student" | "assistant" | "admin"; name: string; contact: string } | null;
export type Notif = { id: string; type: string; text: string; link: string; read: boolean; at: string };
const NICON: Record<string, [IconName, string]> = {
  content: ["video", "t-video"],
  ann: ["mega", "t-exam"],
  expiry: ["clock", "t-quiz"],
  reply: ["check", "t-text"],
  answer: ["note", "t-text"],
  refund: ["undo", "t-pdf"],
};

export function NotifRow({ n, onOpen }: { n: Notif; onOpen?: () => void }) {
  const [i, c] = NICON[n.type] ?? NICON.reply;
  return (
    <Link
      className={`it ${n.read ? "" : "new"}`}
      href={n.link}
      onClick={() => {
        onOpen?.();
        if (!n.read) void call("notifsRead", { id: n.id }, true).catch(() => {});
      }}
    >
      <span className={`tic ${c}`}>
        <Ic n={i} />
      </span>
      <span className="ti">
        <span style={{ display: "block" }}>
          <Bd>{n.text}</Bd>
        </span>
        <span className="xs mut" suppressHydrationWarning>
          {ago(n.at)}
        </span>
      </span>
    </Link>
  );
}

const out = async () => {
  await call("logout");
  await lockAll().catch(() => {});
  window.location.replace("/");
};
type L = [href: string, icon: IconName, label: string];
/** كم تطلع القائمة فوق الشاشة وتحتها، عشان تغطي مكان الساعة. نفس الرقم في .drawer */
const UP = 120;
/** قائمة الثلاث خطوط: مقسّمة أقسام. للإدارة تبويبين: لوحة التحكم، والموقع */
function Menu({
  me,
  admin,
  courses,
  mine: owned,
  bank,
  path,
  onClose,
}: {
  me: Me;
  admin: AdminNav | null;
  courses: { slug: string; name: string; tone: number }[];
  mine: boolean;
  bank: string;
  path: string;
  onClose: () => void;
}) {
  const [adm, setAdm] = useState(!!admin && path.startsWith("/admin")),
    box = useRef<HTMLDivElement>(null),
    [to, setTo] = useState(path),
    root = useRef<HTMLDivElement>(null),
    r = useRouter();
  const from = useRef(path),
    lift = useRef<() => void>(undefined),
    end = useRef(0),
    done = useRef(onClose);
  done.current = onClose;
  /** القائمة تنسحب لحظة الضغط، ما تنتظر الصفحة. go: يلحق شريط التحديد يتحرك وهي طالعة */
  const shut = (go = false) => {
    if (end.current) return;
    const p = root.current?.querySelectorAll<HTMLElement>(".pn,.px"),
      b = root.current?.querySelector<HTMLElement>(".bk"),
      fin = () => {
        clearTimeout(end.current);
        done.current();
      };
    if (!p?.length || !b || matchMedia("(prefers-reduced-motion: reduce)").matches) return fin();
    const o = {
      duration: 250,
      delay: go ? 70 : 0,
      easing: "cubic-bezier(.45,0,.75,.5)",
      fill: "both",
    } as const;
    root.current!.classList.add("out");
    b.animate([{ opacity: getComputedStyle(b).opacity }, { opacity: 0 }], o);
    p.forEach((e) => {
      e.animate([{ transform: "none" }, { transform: "translateX(102%)" }], o).onfinish = fin;
    });
    end.current = window.setTimeout(fin, 1200);
  };
  // الصفحة نفتحها بعد ما تبدأ حركة القائمة، عشان تجهيزها ما يقطع الحركة
  const pick = (h: string) => (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (e.defaultPrevented) return shut();
    e.preventDefault();
    setTo(h);
    shut(true);
    requestAnimationFrame(() => requestAnimationFrame(() => r.push(h)));
  };
  /* سفاري الجديد ما يرسم الأشياء المثبّتة ورا الساعة، بس يرسم اللي يمشي مع الصفحة. فالقائمة تمشي مع الصفحة وتبدأ
     من فوق الساعة: يمين لونها، ويسار الصفحة معتّمة. والصفحة ما تنسحب وهي مفتوحة، فتبقى مكانها */
  useLayoutEffect(() => {
    const e = root.current!,
      html = document.documentElement,
      // أول الصفحة: فوقها ما فيه صفحة، فسفاري ما يرسم شيء ورا الساعة. ننزّل الصفحة وننزل معها بنفس القدر: ما يتحرك شيء
      // قدامه، بس يصير فوقها مكان تنرسم فيه القائمة
      up = Math.max(0, UP - Math.round(scrollY));
    const undo = () => {
      if (!html.dataset.up) return;
      html.style.paddingTop = "";
      delete html.dataset.up;
      scrollTo({ top: Math.max(0, scrollY - up), behavior: "instant" });
    };
    if (up) {
      html.dataset.up = String(up);
      html.style.paddingTop = `${up}px`;
      scrollTo({ top: scrollY + up, behavior: "instant" });
    }
    lift.current = undo;
    e.style.top = `${Math.round(scrollY) - UP}px`;
    e.style.height = `${innerHeight + UP * 2}px`;
    // بعد ما تاخذ مكانها، وبدون ما يحرك المتصفح الصفحة عشان يوصل للزر
    e.querySelector<HTMLElement>(".mnh button")?.focus({ preventScroll: true });
    // لو تحركت الصفحة تحتها (انفتحت صفحة ثانية): نثبّتها على الشاشة
    const pin = () => e.classList.add("pin"),
      y = scrollY,
      f = () => Math.abs(scrollY - y) > 2 && pin(),
      z = () => (e.style.height = `${innerHeight + UP * 2}px`);
    addEventListener("scroll", f, { passive: true });
    addEventListener("resize", z);
    return () => {
      removeEventListener("scroll", f);
      removeEventListener("resize", z);
      undo();
    };
  }, []);
  useLayoutEffect(() => {
    if (from.current === path) return;
    root.current!.classList.add("pin");
    lift.current?.();
  }, [path]);
  useEffect(() => {
    if (from.current === path) return;
    from.current = path;
    shut();
  }, [path]);
  useEffect(() => {
    const f = () => shut();
    window.addEventListener("menu-close", f);
    return () => window.removeEventListener("menu-close", f);
  }, []);
  useEffect(
    () => () => {
      clearTimeout(end.current);
      end.current = 0;
    },
    [],
  );
  useGlide(box, `${adm}${to}`);
  useTrap(root);
  useEffect(() => {
    const w = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = w;
    };
  }, []);
  const on = (h: string, p = path) =>
    h === "/" || h === "/admin" ? p === h : p === h || p.startsWith(h + "/");
  const row = (h: string) => ({
    href: h,
    onClick: pick(h),
    className: on(h, to) ? "on" : "",
    "aria-current": on(h) ? ("page" as const) : undefined,
  });
  const link = ([h, i, l]: L) => (
    <Link key={h + l} {...row(h)}>
      <Ic n={i} />
      <span>
        <Bd>{l}</Bd>
      </span>
    </Link>
  );
  const group = (t: string, l: React.ReactNode) => (
    <section key={t}>
      {t && <h3>{t}</h3>}
      {l}
    </section>
  );
  const exams: L[] = [
    [bank, "exam", "بنك الاختبارات"],
    ["/announcements", "mega", "الإعلانات"],
  ];
  const mine: L[] = [
    ["/my", "home", "لوحتي"],
    ["/mistakes", "repeat", "أخطائي"],
    ["/questions", "chat", "أسئلتي"],
    ["/notes", "note", "ملاحظاتي"],
  ];
  return (
    <div className="drawer open" ref={root}>
      <div className="bk" onClick={() => shut()} />
      {/* لون القائمة يكمل فوقها ورا الساعة، وتحتها ورا شريط سفاري */}
      <i className="px" aria-hidden="true" />
      <nav className="pn" aria-label="القائمة">
        <div className="mnh">
          <Logo sm />
          <span className="sp" />
          <button type="button" className="btn icon" onClick={() => shut()} aria-label="إغلاق">
            <Ic n="x" />
          </button>
        </div>
        {admin && (
          <div className="seg" role="group" aria-label="القائمة المعروضة">
            <button type="button" aria-pressed={adm} onClick={() => setAdm(true)}>
              لوحة التحكم
            </button>
            <button type="button" aria-pressed={!adm} onClick={() => setAdm(false)}>
              الموقع
            </button>
          </div>
        )}
        <div
          className="mnb"
          ref={box}
          onClick={(e) => {
            if ((e.target as Element).closest("button")) shut();
          }}
        >
          <i className="glide" aria-hidden="true" />
          {adm && admin ? (
            <>
              {ADMIN_GROUPS.map(([t, keys]) => {
                const l = keys.flatMap((k) => admin.find((x) => x.key === k) ?? []);
                const rows = l.map((x) => (
                  <Link key={x.key} {...row(x.key === "home" ? "/admin" : `/admin/${x.key}`)}>
                    <Ic n={x.icon} />
                    <span>{x.label}</span>
                    {x.n > 0 && <em className="badge">{x.n}</em>}
                  </Link>
                ));
                return (
                  l.length > 0 &&
                  (t ? (
                    <MenuGroup
                      key={t}
                      title={t}
                      on={keys.some((k) => on(k === "home" ? "/admin" : `/admin/${k}`, to))}
                      n={l.reduce((a, x) => a + x.n, 0)}
                    >
                      {rows}
                    </MenuGroup>
                  ) : (
                    group(t, rows)
                  ))
                );
              })}
              {group(
                "شوف الموقع بعين الطالب",
                <>
                  <PreviewBtn to="/my" cls="mnp">
                    كطالب مشترك
                  </PreviewBtn>
                  <PreviewBtn to="/" mode="visitor" cls="mnp">
                    كزائر
                  </PreviewBtn>
                </>,
              )}
            </>
          ) : (
            <>
              {group("", link(["/", "home", "الرئيسية"]))}
              {me?.role === "student" && group("مذاكرتي", mine.map(link))}
              {group(
                owned ? "موادي" : "المواد",
                courses.map((c) => (
                  <Link key={c.slug} {...row(`/courses/${c.slug}`)}>
                    <i className={`mdot cv${c.tone}`}>
                      <Ic n="code" />
                    </i>
                    <span>
                      <Bd>{c.name}</Bd>
                    </span>
                  </Link>
                )),
              )}
              {group("اختبارات وأخبار", exams.map(link))}
              {me ? (
                group(
                  "حسابي",
                  <>
                    {link(["/account", "user", "بيانات حسابي"])}
                    <button type="button" onClick={() => void out()}>
                      <Ic n="logout" />
                      <span>تسجيل خروج</span>
                    </button>
                  </>,
                )
              ) : (
                <Link className="btn pri" href="/login" onClick={() => shut()}>
                  تسجيل / دخول
                </Link>
              )}
            </>
          )}
        </div>
        <div className={`mnf ${adm ? "no" : ""}`} inert={adm}>
          {[
            ["/contact", "تواصل"],
            ["/legal/terms", "الشروط"],
            ["/legal/privacy", "الخصوصية"],
          ].map(([h, l]) => (
            <Link key={h} href={h} onClick={() => shut()}>
              {l}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}

export function Header({
  me,
  admin,
  unread,
  notifs,
  courses,
  mine,
}: {
  admin: AdminNav | null;
  me: Me;
  unread: number;
  notifs: Notif[];
  courses: { slug: string; name: string; tone: number }[];
  /** المواد المعروضة هي مواد الطالب نفسه، مو كل المواد */
  mine: boolean;
}) {
  const path = usePathname(),
    [open, setOpen] = useState(false),
    [bell, setBell] = useState(false),
    [acc, setAcc] = useState(false),
    [off, setOff] = useState(false),
    [seen, setSeen] = useState(false);
  useEffect(() => setSeen(false), [unread]);
  const openBell = () => {
      setBell(!bell);
      setAcc(false);
      if (!bell && unread && !seen) {
        setSeen(true);
        void call("notifsRead").catch(() => setSeen(false));
      }
    },
    fresh = seen ? 0 : unread,
    news = admin?.reduce((a, x) => a + x.n, 0) ?? 0;
  // أول الصفحة: مكان الساعة ياخذ لون أعلاها (globals.css). وهو نازل يرجع لون الموقع، عشان ما يبان تحت آخر الصفحة
  useEffect(() => {
    const html = document.documentElement,
      f = () => {
        const top = scrollY < 160;
        if (top !== (html.dataset.top !== undefined)) {
          if (top) html.dataset.top = "";
          else delete html.dataset.top;
        }
      };
    // لو حدّث الصفحة يرجع لنفس المكان (reload-spot.tsx)
    const keep = () => {
      try {
        const y = Math.round(scrollY - (Number(html.dataset.up) || 0));
        sessionStorage.setItem("spot", JSON.stringify({ u: location.pathname + location.search, y }));
      } catch {
        /* بدون تخزين */
      }
    };
    f();
    addEventListener("scroll", f, { passive: true });
    addEventListener("pagehide", keep);
    return () => {
      removeEventListener("scroll", f);
      removeEventListener("pagehide", keep);
    };
  }, []);
  const first = courses[1]?.slug ?? courses[0]?.slug ?? "java-1";
  useEffect(() => {
    setBell(false);
    setAcc(false);
  }, [path]); // القائمة تقفل نفسها بعد ما يوصل شريط التحديد
  useEffect(() => {
    const f = () => setOff(!navigator.onLine);
    f();
    window.addEventListener("online", f);
    window.addEventListener("offline", f);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production")
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    const re = () => void recheck().catch(() => {});
    re();
    window.addEventListener("online", re);
    return () => {
      window.removeEventListener("online", re);
      window.removeEventListener("online", f);
      window.removeEventListener("offline", f);
    };
  }, []);
  useEffect(() => {
    if (!bell && !open && !acc) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setBell(false);
        setOpen(false);
        setAcc(false);
      }
    };
    const c = (e: MouseEvent) => {
      if (!(e.target as Element).closest(".pop,.bell")) {
        setBell(false);
        setAcc(false);
      }
    };
    window.addEventListener("keydown", k);
    window.addEventListener("click", c);
    return () => {
      window.removeEventListener("keydown", k);
      window.removeEventListener("click", c);
    };
  }, [bell, open, acc]);
  const theme = () => {
    const r = document.documentElement,
      dark =
        r.dataset.theme === "dark" ||
        (!r.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
    const to = dark ? "light" : "dark",
      set = () => {
        r.dataset.theme = to;
      };
    // الألوان تتبدل بتلاشي خفيف بدل نقزة
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) set();
    else if (matchMedia("(pointer: coarse)").matches || !document.startViewTransition) themeFade(set);
    else document.startViewTransition(set);
    document.cookie = `theme=${to};path=/;max-age=31536000;samesite=lax`;
  };
  const staff = me && me.role !== "student";
  const nav: [string, string, string][] = [
    ["/", "الرئيسية", "/"],
    [`/courses/${first}`, "المواد", "/courses"],
    [`/exams/${first}`, "بنك الاختبارات", "/exams"],
    ["/announcements", "الإعلانات", "/announcements"],
  ];
  const on = (m: string) => (m === "/" ? path === "/" : path.startsWith(m));
  return (
    <>
      {off && (
        <div className="offline" role="alert">
          {path === "/downloads"
            ? "ما فيه نت الحين، ومقاطعك المحمّلة تشتغل عادي."
            : "ما فيه اتصال بالإنترنت. بنرجع نحدّث الصفحة لما يرجع."}
        </div>
      )}
      <header className="hd">
        <div className="wrap">
          <div className="hdm">
            <button
              type="button"
              className="btn icon mb bell"
              onClick={() => setOpen(true)}
              aria-label={`القائمة${news ? `، ${news} بانتظارك في لوحة التحكم` : ""}`}
              aria-expanded={open}
            >
              <Ic n="menu" />
              {news > 0 && <em>{news > 99 ? "99+" : news}</em>}
            </button>
            <Link href="/" className="logo" aria-label="ديتيلز — الرئيسية">
              <Logo />
            </Link>
          </div>
          <nav className="nav" aria-label="القائمة الرئيسية">
            {nav.map(([h, l, m]) => (
              <Link key={m} href={h} className={on(m) ? "on" : ""} aria-current={on(m) ? "page" : undefined}>
                {l}
              </Link>
            ))}
          </nav>
          <div className="hact">
            {me && (
              <button
                type="button"
                className="btn icon bell"
                onClick={openBell}
                aria-label={`الإشعارات${fresh ? `، ${fresh} جديدة` : ""}`}
                aria-expanded={bell}
              >
                <Ic n="bell" />
                {fresh > 0 && <em>{fresh > 99 ? "99+" : fresh}</em>}
              </button>
            )}
            <button
              type="button"
              className="btn icon thm"
              onClick={theme}
              aria-label="تبديل الوضع الفاتح والداكن"
            >
              <Ic n="moon" c="tm" />
              <Ic n="sun" c="ts" />
            </button>
            {!me ? (
              <Link className="btn pri" href="/login">
                دخول
              </Link>
            ) : (
              <>
                <Link className="btn hide-m" href={staff ? "/admin" : "/my"}>
                  <Ic n="layers" /> {staff ? "لوحة التحكم" : "لوحتي"}
                </Link>
                <button
                  type="button"
                  className="btn soft bell"
                  onClick={() => {
                    setAcc(!acc);
                    setBell(false);
                  }}
                  aria-label="حسابي"
                  aria-expanded={acc}
                >
                  <Ic n="user" />
                  <span className="hide-m">حسابي</span>
                </button>
              </>
            )}
          </div>
        </div>
        {me && acc && (
          <div className="pop" role="dialog" aria-label="حسابي">
            <div className="it" style={{ cursor: "default", alignItems: "center" }}>
              <span className="ava">{(me.name || "؟").slice(0, 1)}</span>
              <span className="ti">
                <b style={{ display: "block" }}>
                  <Bd>{me.name || "بدون اسم"}</Bd>
                </b>
                <bdi className="sm mut" dir="ltr">
                  {me.contact}
                </bdi>
              </span>
            </div>
            {(
              [
                ["/account", "user", "بيانات حسابي"],
                staff ? ["/admin", "layers", "لوحة التحكم"] : ["/my", "layers", "لوحتي وموادي"],
              ] as [string, IconName, string][]
            ).map(([h, i, l]) => (
              <Link
                className="it"
                key={h}
                href={h}
                onClick={() => setAcc(false)}
                style={{ alignItems: "center" }}
              >
                <Ic n={i} />
                {l}
              </Link>
            ))}
            <button
              type="button"
              className="it"
              style={{ alignItems: "center", color: "var(--bad)" }}
              onClick={() => void out()}
            >
              <Ic n="logout" />
              تسجيل خروج
            </button>
          </div>
        )}
        {bell && (
          <div className="pop">
            <div className="row" style={{ padding: "8px 14px", borderBottom: "1px solid var(--line)" }}>
              <b>الإشعارات</b>
            </div>
            {notifs.map((n) => (
              <NotifRow key={n.id} n={n} onOpen={() => setBell(false)} />
            ))}
            {!notifs.length && <div className="empty">ما عندك إشعارات للحين</div>}
            <Link className="btn" href="/notifications" style={{ margin: 10, display: "flex" }}>
              كل الإشعارات
            </Link>
          </div>
        )}
      </header>
      {open && (
        <Menu
          me={me}
          admin={admin}
          courses={courses}
          mine={mine}
          bank={`/exams/${first}`}
          path={path}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
