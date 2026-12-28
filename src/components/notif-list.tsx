"use client";
import { useState } from "react";
import { addDays, dayOf, today } from "@/lib/fmt";
import { type Notif, NotifRow } from "./shell";

const STEP = 20;
/** الإشعارات مقسّمة بالوقت، وآخر 20 أول شي عشان ما تطول الصفحة */
export function NotifList({ list }: { list: Notif[] }) {
  const [n, setN] = useState(STEP),
    t = today(),
    yes = addDays(t, -1),
    week = addDays(t, -7);
  const when = (x: Notif) => {
    const d = dayOf(new Date(x.at));
    return d >= t ? "اليوم" : d === yes ? "أمس" : d > week ? "هالأسبوع" : "أقدم";
  };
  return (
    <>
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
        <button className="btn" style={{ justifySelf: "center" }} onClick={() => setN(n + STEP)}>
          عرض الأقدم
        </button>
      )}
    </>
  );
}
