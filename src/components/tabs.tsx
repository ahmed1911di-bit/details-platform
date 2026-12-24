"use client";
import Link, { useLinkStatus } from "next/link";
import type { ReactNode } from "react";

/** علامة إن الرابط انضغط وينتظر الصفحة: الستايل يلوّن المكان الجديد على طول */
export const Pend = () => (useLinkStatus().pending ? <i className="pend" aria-hidden="true" /> : null);
/** تبويبات تتلون أول ما تنضغط، وصفحاتها محمّلة من قبل */
export function TabLinks({ list }: { list: { href: string; label: ReactNode; on: boolean }[] }) {
  return <nav className="tabs">{list.map((x) => <Link key={x.href} href={x.href} prefetch scroll={false} className={x.on ? "on" : ""} aria-current={x.on ? "page" : undefined}><bdi>{x.label}</bdi><Pend /></Link>)}</nav>;
}
