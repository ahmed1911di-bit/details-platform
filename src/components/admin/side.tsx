"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import type { IconName } from "../icons";
import { Ic } from "../ui";
export function Side({ list }: { list: { key: string; label: string; icon: IconName; locked: boolean; n?: number }[] }) {
  const p = usePathname(), ref = useRef<HTMLElement>(null), cur = p.split("/")[2] ?? "home";
  useEffect(() => { const a = ref.current?.querySelector<HTMLElement>(".on"); if (a && innerWidth <= 860) ref.current!.scrollLeft = a.offsetLeft - ref.current!.clientWidth / 2 + a.clientWidth / 2; }, [cur]);
  return <nav className="side" ref={ref} aria-label="لوحة التحكم">{list.map((x) => <Link key={x.key} href={x.key === "home" ? "/admin" : `/admin/${x.key}`} className={`${cur === x.key ? "on" : ""} ${x.locked ? "lk" : ""}`} aria-current={cur === x.key ? "page" : undefined}><Ic n={x.icon} /> {x.label} {x.locked && <><Ic n="lock" /><span className="sr">مقفلة</span></>}{!!x.n && <span className="badge">{x.n}</span>}</Link>)}</nav>;
}
