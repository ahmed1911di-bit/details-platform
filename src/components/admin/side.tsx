"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AdminNav } from "@/lib/admin-nav";
import { ADMIN_GROUPS } from "@/lib/perms";
import { PreviewBtn } from "../preview";
import { useGlide } from "../glide";
import { MenuGroup } from "../menu-group";
import { Ic } from "../ui";

/** قائمة لوحة التحكم في الكمبيوتر. في الجوال تطلع من زر الثلاث خطوط */
export function Side({ list }: { list: AdminNav }) {
  const cur = usePathname().split("/")[2] ?? "home",
    bar = useRef<HTMLElement>(null),
    [to, setTo] = useState(cur);
  useEffect(() => setTo(cur), [cur]);
  useEffect(() => {
    if (to === cur) return;
    const t = setTimeout(() => setTo(cur), 12_000);
    return () => clearTimeout(t);
  }, [to, cur]);
  useGlide(bar, to);
  return (
    <div className="sidew">
      <nav className="side" ref={bar} aria-label="لوحة التحكم">
        <i className="glide" aria-hidden="true" />
        {ADMIN_GROUPS.map(([t, keys]) => {
          const l = keys.flatMap((k) => list.find((x) => x.key === k) ?? []);
          const rows = l.map((x) => (
            <Link
              key={x.key}
              href={x.key === "home" ? "/admin" : `/admin/${x.key}`}
              className={to === x.key ? "on" : ""}
              onClick={(e) => {
                if (!e.defaultPrevented && !e.metaKey && !e.ctrlKey && !e.shiftKey) setTo(x.key);
              }}
              aria-current={cur === x.key ? "page" : undefined}
            >
              <Ic n={x.icon} /> <span>{x.label}</span>
              {x.n > 0 && <span className="badge">{x.n}</span>}
            </Link>
          ));
          return (
            l.length > 0 &&
            (t ? (
              <MenuGroup key={t} title={t} on={keys.includes(to)} n={l.reduce((a, x) => a + x.n, 0)}>
                {rows}
              </MenuGroup>
            ) : (
              <section key={t}>{rows}</section>
            ))
          );
        })}
        <section>
          <h3>شوف الموقع كـ</h3>
          <PreviewBtn to="/my" cls="sidep">
            طالب مشترك
          </PreviewBtn>
          <PreviewBtn to="/" mode="visitor" cls="sidep">
            زائر
          </PreviewBtn>
        </section>
      </nav>
    </div>
  );
}
