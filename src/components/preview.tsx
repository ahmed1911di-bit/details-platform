"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { call, toast } from "./client";
import { navStart } from "./nav";
import { Ic } from "./ui";

const BACK = "pv-back";
type Spot = { url: string; y: number };
const read = (): Spot | null => {
  try {
    return JSON.parse(sessionStorage.getItem(BACK) ?? "null") as Spot | null;
  } catch {
    return null;
  }
};
const save = (s: Spot | null) => {
  try {
    if (s) sessionStorage.setItem(BACK, JSON.stringify(s));
    else sessionStorage.removeItem(BACK);
  } catch {
    /* بدون تخزين */
  }
};
/** بعد الخروج من المعاينة: يرجعه لنفس المكان اللي كان واقف فيه */
export function PreviewReturn() {
  useEffect(() => {
    const s = read();
    if (!s || s.url !== location.pathname + location.search) return;
    save(null);
    // المحتوى يكتمل على دفعات، فنثبّت المكان لين يستقر أو لين يلمس الشاشة
    const end = performance.now() + 1500,
      stop = () => {
        clearInterval(t);
        ["touchstart", "wheel", "keydown", "pointerdown"].forEach((x) => removeEventListener(x, stop));
      };
    const t = setInterval(() => {
      if (performance.now() > end) return stop();
      if (Math.abs(scrollY - s.y) > 3) window.scrollTo({ top: s.y, behavior: "instant" });
    }, 50);
    ["touchstart", "wheel", "keydown", "pointerdown"].forEach((x) =>
      addEventListener(x, stop, { passive: true }),
    );
    return stop;
  }, []);
  return null;
}

const go = async (mode: "member" | "visitor" | "off", to: string) => {
  navStart();
  try {
    await call("preview", { mode });
    window.location.assign(to);
  } catch (e) {
    toast((e as Error).message, true);
  }
};
/** يفتح الصفحة كأنك طالب مشترك أو زائر */
export function PreviewBtn({
  to,
  mode = "member",
  pri,
  cls,
  children,
}: {
  to: string;
  mode?: "member" | "visitor";
  pri?: boolean;
  cls?: string;
  children: ReactNode;
}) {
  const [b, set] = useState(false);
  return (
    <button
      type="button"
      className={cls ?? `btn ${pri ? "pri" : ""} ${b ? "busy" : ""}`}
      onClick={() => {
        set(true);
        save({ url: location.pathname + location.search, y: scrollY });
        void go(mode, to).then(() => setTimeout(() => set(false), 4000));
      }}
    >
      <Ic n="eye" /> {children}
    </button>
  );
}
export function PreviewBar({ mode }: { mode: "member" | "visitor" }) {
  const here = () => location.pathname + location.search,
    path = usePathname(),
    [cur, setCur] = useState(mode);
  if (path.startsWith("/admin")) return null;
  return (
    <div className="pvbar" role="region" aria-label="معاينة كطالب">
      <Ic n="eye" />
      <b>تشوف الموقع كـ</b>
      <span className="pvsw">
        {(
          [
            ["member", "طالب مشترك"],
            ["visitor", "زائر"],
          ] as const
        ).map(([m, l]) => (
          <button
            type="button"
            key={m}
            aria-pressed={m === cur}
            onClick={() => {
              if (m === cur) return;
              setCur(m);
              void go(m, here());
            }}
          >
            {l}
          </button>
        ))}
      </span>
      <button type="button" className="btn" onClick={() => void go("off", read()?.url ?? "/admin")}>
        خروج
      </button>
    </div>
  );
}
