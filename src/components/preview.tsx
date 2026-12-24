"use client";
import { useState, type ReactNode } from "react";
import { call, toast } from "./client";
import { Ic } from "./ui";

const go = async (mode: "member" | "visitor" | "off", to: string) => { try { await call("preview", { mode }); window.location.assign(to); } catch (e) { toast((e as Error).message, true); } };
/** يفتح الصفحة كأنك طالب مشترك أو زائر */
export function PreviewBtn({ to, mode = "member", pri, cls, children }: { to: string; mode?: "member" | "visitor"; pri?: boolean; cls?: string; children: ReactNode }) {
  const [b, set] = useState(false);
  return <button type="button" className={cls ?? `btn ${pri ? "pri" : ""} ${b ? "busy" : ""}`} onClick={() => { set(true); void go(mode, to); }}><Ic n="eye" /> {children}</button>;
}
export function PreviewBar({ mode }: { mode: "member" | "visitor" }) {
  const here = () => location.pathname + location.search;
  return (
    <div className="pvbar" role="region" aria-label="معاينة كطالب"><Ic n="eye" /><b>تشوف الموقع كـ</b>
      <span className="pvsw">{([["member", "طالب مشترك"], ["visitor", "زائر"]] as const).map(([m, l]) => <button key={m} aria-pressed={m === mode} onClick={() => m !== mode && void go(m, here())}>{l}</button>)}</span>
      <button className="btn" onClick={() => void go("off", /^\/(lesson|courses|plan|exams)\//.test(location.pathname) ? here() : "/admin")}>خروج</button></div>
  );
}
