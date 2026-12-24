"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { IconName } from "../icons";
import { Sheet } from "../sheet";
import { Pend } from "../tabs";
import { Ic } from "../ui";

type P = { key: string; label: string; icon: IconName; locked: boolean; n?: number };
/** في الكمبيوتر عمود جانبي، وفي الجوال زر ثابت فوق يفتح كل الصفحات مرتبة في قائمة وحدة */
const GROUPS: [string, string[]][] = [
  ["المحتوى", ["home", "content", "media", "bulk", "quizzes", "plans", "announcements"]],
  ["الطلاب", ["students", "questions", "answers", "surveys", "replays", "groups"]],
  ["المبيعات", ["sales", "coupons", "refunds"]],
  ["الإدارة", ["settings", "terms", "assistants", "log"]],
];
export function Side({ list }: { list: P[] }) {
  const p = usePathname(), [open, setOpen] = useState(false), cur = p.split("/")[2] ?? "home", now = list.find((x) => x.key === cur) ?? list[0], news = list.reduce((a, x) => a + (x.n ?? 0), 0);
  const bar = useRef<HTMLElement>(null);
  useEffect(() => { const b = bar.current, a = b?.querySelector<HTMLElement>(".on"); if (b && a && (a.offsetTop < b.scrollTop || a.offsetTop + a.offsetHeight > b.scrollTop + b.clientHeight)) b.scrollTop = a.offsetTop - b.clientHeight / 2; }, [cur]);
  const link = (x: P) => <Link key={x.key} href={x.key === "home" ? "/admin" : `/admin/${x.key}`} className={`${cur === x.key ? "on" : ""} ${x.locked ? "lk" : ""}`} aria-current={cur === x.key ? "page" : undefined}><Ic n={x.icon} /> <span>{x.label}</span> {x.locked && <><Ic n="lock" /><span className="sr">مقفلة</span></>}{!!x.n && <span className="badge">{x.n}</span>}<Pend /></Link>;
  return (
    <div className="sidew"><nav className="side" ref={bar} aria-label="لوحة التحكم">{list.map(link)}</nav>
      <button className="sidem" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}><Ic n={now.icon} /><b>{now.label}</b>{news > 0 && <span className="badge">{news}</span>}<span className="sp" /><span className="sm mut">كل الصفحات</span><Ic n="chev" /></button>
      {open && <Sheet label="لوحة التحكم" onClose={() => setOpen(false)}>{GROUPS.map(([t, keys]) => <div className="sgrp" key={t}><h3>{t}</h3><div>{list.filter((x) => keys.includes(x.key)).map(link)}</div></div>)}</Sheet>}</div>
  );
}
