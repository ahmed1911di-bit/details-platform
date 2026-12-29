"use client";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Bd, Ic } from "./ui";

/** شريط إعلان فوق الرئيسية. إذا قفله الزائر ما يرجع له لين يتغير كلامه */
export function TopBar({ text, url, label, k }: { text: string; url: string; label: string; k: string }) {
  const [off, setOff] = useState(false),
    path = usePathname();
  if (path !== "/" || off) return null;
  return (
    <div className="topbar" role="region" aria-label="إعلان">
      <div className="wrap">
        <span>
          <Bd>{text}</Bd>{" "}
          {url && (
            <a href={url} {...(url.startsWith("https:") ? { target: "_blank", rel: "noopener" } : {})}>
              {label || "التفاصيل"}
            </a>
          )}
        </span>
        <button
          type="button"
          aria-label="إخفاء الإعلان"
          onClick={() => {
            setOff(true);
            document.cookie = `bar-off=${k}; path=/; max-age=7776000; samesite=lax`;
          }}
        >
          <Ic n="x" />
        </button>
      </div>
    </div>
  );
}
