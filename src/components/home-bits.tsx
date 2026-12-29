"use client";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { call, toast } from "./client";
import { navStart } from "./nav";
import { Ic } from "./ui";

/** يطلع للمدير وهو يعاين مسودة الرئيسية */
export function DraftBar() {
  const [busy, setBusy] = useState(""),
    path = usePathname();
  if (path.startsWith("/admin")) return null;
  const go = async (to: "save" | "edit") => {
    setBusy(to);
    navStart();
    try {
      await call("homeDraft", { to });
      window.location.assign(to === "save" ? "/" : "/admin/settings?t=home");
    } catch (e) {
      toast((e as Error).message, true);
      setBusy("");
    }
  };
  return (
    <div className="pvbar dfb" role="region" aria-label="معاينة قبل الحفظ">
      <b>
        <Ic n="eye" /> معاينة، ما انحفظت للحين
      </b>
      <button
        type="button"
        className={`btn ${busy === "edit" ? "busy" : ""}`}
        onClick={() => void go("edit")}
      >
        كمّل التعديل
      </button>
      <button
        type="button"
        className={`btn pri ${busy === "save" ? "busy" : ""}`}
        onClick={() => void go("save")}
      >
        احفظها
      </button>
    </div>
  );
}
