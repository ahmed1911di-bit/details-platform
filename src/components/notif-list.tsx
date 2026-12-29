"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { addDays, dayOf, today } from "@/lib/fmt";
import { cascade } from "./grow";
import { type Notif, NotifRow } from "./shell";

const STEP = 20;
/** الإشعارات مقسّمة بالوقت، وآخر 20 أول شي عشان ما تطول الصفحة */
export function NotifList({ list }: { list: Notif[] }) {
  const box = useRef<HTMLDivElement>(null),
    had = useRef(STEP);
  const [n, setN] = useState(STEP),
    t = today(),
    yes = addDays(t, -1),
    week = addDays(t, -7);
  // الأقدم يطلع سطر بعد سطر
  useLayoutEffect(() => {
    if (n > had.current)
      cascade([...box.current!.querySelectorAll(".ngrp .card > *")].slice(had.current), { flat: true });
    had.current = n;
  }, [n]);
  const when = (x: Notif) => {
    const d = dayOf(new Date(x.at));
    return d >= t ? "اليوم" : d === yes ? "أمس" : d > week ? "هالأسبوع" : "أقدم";
  };
  return (
    <div className="stackg" ref={box}>
      {[...Map.groupBy(list.slice(0, n), when)].map(([k, l]) => (
        <section key={k} className="ngrp">
          <h2>{k}</h2>
          <div className="card">
            {l.map((x) => (
              <NotifRow key={x.id} n={x} />
            ))}
          </div>
        </section>
      ))}
      {list.length > n && (
        <button
          type="button"
          className="btn"
          style={{ justifySelf: "center" }}
          onClick={() => setN(n + STEP)}
        >
          عرض الأقدم
        </button>
      )}
    </div>
  );
}
