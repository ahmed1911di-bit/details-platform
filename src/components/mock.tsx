"use client";
import { useEffect, useState, type ReactNode } from "react";
import { clock } from "@/lib/fmt";
import { Ic } from "./ui";

type S = { end?: number; open?: boolean };
/** اختبار تجريبي: الطالب يطبع الورقة ويحل بوقته، والحل يبقى مخفي لين يخلص أو يطلبه */
export function MockExam({ id, minutes, children }: { id: string; minutes: number; children: ReactNode }) {
  const key = `mock:${id}`,
    [s, setS] = useState<S | null>(null),
    [now, setNow] = useState(0);
  useEffect(() => {
    let v: S = {};
    try {
      v = JSON.parse(localStorage.getItem(key) ?? "{}");
    } catch {}
    setNow(Date.now());
    setS(v);
  }, [key]);
  useEffect(() => {
    if (!s?.end || s.open) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [s]);
  if (!s) return null;
  const put = (v: S) => {
    setNow(Date.now());
    setS(v);
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {}
  };
  const left = s.end ? Math.max(0, Math.ceil((s.end - now) / 1000)) : 0;
  return (
    <>
      <div className="card mock" role="group" aria-label="مؤقت الاختبار">
        {s.open ? (
          <div className="row">
            <Ic n="check" c="donec" />
            <b>الحل مفتوح لك تحت</b>
            <span className="sp" />
            <button type="button" className="btn" onClick={() => put({})}>
              أعد الاختبار من جديد
            </button>
          </div>
        ) : !s.end ? (
          <>
            <b style={{ fontSize: 18 }}>
              <Ic n="timer" /> جرّبه كأنه اختبارك: {minutes} دقيقة
            </b>
            <p className="sm mut">اطبع الورقة، وابدأ المؤقت، وحل بالقلم. الحل مخفي لين تخلص.</p>
            <div className="row">
              <button
                type="button"
                className="btn pri big"
                onClick={() => put({ end: Date.now() + minutes * 60e3 })}
              >
                ابدأ المؤقت
              </button>
              <button type="button" className="btn" onClick={() => put({ open: true })}>
                ورّني الحل على طول
              </button>
            </div>
          </>
        ) : (
          <>
            <div className={`mclock ${left <= 300 ? "hot" : ""}`} role="timer" aria-live="off">
              <bdi dir="ltr" className="mono">
                {clock(left)}
              </bdi>
            </div>
            <p className="sm mut" style={{ textAlign: "center" }}>
              {left
                ? "ركّز على ورقتك. المؤقت يكمل حتى لو طلعت من الصفحة."
                : "انتهى الوقت. قارن حلك مع نموذج الإجابة."}
            </p>
            <div className="row" style={{ justifyContent: "center" }}>
              <button type="button" className="btn pri" onClick={() => put({ open: true })}>
                {left ? "خلصت، ورّني الحل" : "ورّني الحل"}
              </button>
              {left > 0 && (
                <button type="button" className="btn" onClick={() => put({})}>
                  إلغاء المؤقت
                </button>
              )}
            </div>
          </>
        )}
      </div>
      {s.open && children}
    </>
  );
}
