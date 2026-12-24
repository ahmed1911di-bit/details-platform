"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import type { AdminNav } from "@/lib/admin-nav";
import { ADMIN_GROUPS } from "@/lib/perms";
import { PreviewBtn } from "../preview";
import { Pend } from "../tabs";
import { Ic } from "../ui";

/** قائمة لوحة التحكم في الكمبيوتر. في الجوال تطلع من زر الثلاث خطوط */
export function Side({ list }: { list: AdminNav }) {
  const cur = usePathname().split("/")[2] ?? "home", bar = useRef<HTMLElement>(null);
  useEffect(() => { const b = bar.current, a = b?.querySelector<HTMLElement>(".on"); if (b && a && (a.offsetTop < b.scrollTop || a.offsetTop + a.offsetHeight > b.scrollTop + b.clientHeight)) b.scrollTop = a.offsetTop - b.clientHeight / 2; }, [cur]);
  return (
    <div className="sidew"><nav className="side" ref={bar} aria-label="لوحة التحكم">{ADMIN_GROUPS.map(([t, keys]) => { const l = keys.flatMap((k) => list.find((x) => x.key === k) ?? []); return l.length > 0 && <section key={t}>{t && <h3>{t}</h3>}{l.map((x) => <Link key={x.key} href={x.key === "home" ? "/admin" : `/admin/${x.key}`} className={cur === x.key ? "on" : ""} aria-current={cur === x.key ? "page" : undefined}><Ic n={x.icon} /> <span>{x.label}</span>{x.n > 0 && <span className="badge">{x.n}</span>}<Pend /></Link>)}</section>; })}
      <section><h3>شوف الموقع كـ</h3><PreviewBtn to="/my" cls="sidep">طالب مشترك</PreviewBtn><PreviewBtn to="/" mode="visitor" cls="sidep">زائر</PreviewBtn></section></nav></div>
  );
}
