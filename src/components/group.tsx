"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { sar, sarText } from "@/lib/fmt";
import { call, CallError, copyText, useAct } from "./client";
import { Ic } from "./ui";

export function GroupCreate({ courseId }: { courseId: string }) {
  const r = useRouter(),
    { busy, run } = useAct();
  return (
    <button
      type="button"
      className={`btn pri big ${busy ? "busy" : ""}`}
      onClick={async () => {
        const x = await run(() => call("groupCreate", { courseId }), undefined, false);
        if (x) r.push(`/group/${x.code}`);
      }}
    >
      أنشئ رابط المجموعة
    </button>
  );
}
export function GroupShare({ url, course, price }: { url: string; course: string; price: number }) {
  const msg = `اشتركوا معي في ${course} على ديتيلز بسعر المجموعة ${sarText(price)} للشخص.\nادخلوا من هالرابط وكل واحد يدفع لنفسه:\n${url}`;
  return (
    <div className="stackg" style={{ gap: 10 }}>
      <div className="glink" dir="ltr">
        {url}
      </div>
      <div className="row">
        <button type="button" className="btn pri" onClick={() => copyText(url, "تم نسخ الرابط")}>
          <Ic n="copy" /> نسخ الرابط
        </button>
        <a
          className="btn"
          href={`https://wa.me/?text=${encodeURIComponent(msg)}`}
          target="_blank"
          rel="noopener"
        >
          <Ic n="wa" /> أرسله واتساب
        </a>
      </div>
    </div>
  );
}
export function GroupPay({
  courseId,
  code,
  price,
  mock,
}: {
  courseId: string;
  code: string;
  price: number;
  mock: boolean;
}) {
  const r = useRouter(),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState("");
  const go = async () => {
    setBusy(true);
    setErr("");
    try {
      const { url } = await call("checkout", { courseId, group: code, expected: price });
      window.location.href = url;
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
      if ((e as CallError).status === 409) r.refresh();
    }
  };
  return (
    <>
      {err && (
        <div className="alert bad sm" role="alert">
          {err}
        </div>
      )}
      <button
        type="button"
        className={`btn pri big ${busy ? "busy" : ""}`}
        style={{ width: "100%" }}
        onClick={() => void go()}
      >
        ادفع {sar(price)} وانضم
      </button>
      {mock && (
        <p className="xs mut" style={{ margin: 0 }}>
          <Ic n="lock" /> بيئة تجربة: بوابة دفع وهمية وما ينخصم أي مبلغ.
        </p>
      )}
    </>
  );
}
