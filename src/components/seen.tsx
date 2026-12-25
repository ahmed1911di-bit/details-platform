"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { call } from "./client";

/** فتح الصفحة يكفي عشان يروح العدد من القائمة */
export function Seen({ what }: { what: "questions" | "answers" | "notifs" }) {
  const r = useRouter(),
    did = useRef(false);
  useEffect(() => {
    if (did.current) return;
    did.current = true;
    void (what === "notifs" ? call("notifsRead") : call("seen", { what }))
      .then(() => r.refresh())
      .catch(() => {});
  }, [what, r]);
  return null;
}
