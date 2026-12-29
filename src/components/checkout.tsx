"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { sar } from "@/lib/fmt";
import { call, CallError, toast } from "./client";
import { PayWait } from "./pay-state";
import { Ic } from "./ui";

export function CheckoutForm({
  courseId,
  price,
  was,
  mock,
}: {
  courseId: string;
  price: number;
  was?: number;
  mock: boolean;
}) {
  const r = useRouter(),
    [code, setCode] = useState(""),
    [c, setC] = useState<{ code: string; discount: number; total: number } | null>(null),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false);
  const total = c?.total ?? price;
  const go = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr("");
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message);
      if ((e as CallError).status === 409) {
        setC(null);
        r.refresh();
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="row sm">
        <span>سعر المادة</span>
        <span className="sp" />
        <span className="sale">
          {sar(price)}
          {was && (
            <>
              {" "}
              <s aria-label={`بدل ${sar(was)}`}>{sar(was)}</s>
            </>
          )}
        </span>
      </div>
      {c ? (
        <div className="row sm" style={{ color: "var(--ok)" }}>
          <span>
            خصم <bdi>{c.code}</bdi>
          </span>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setC(null);
              setCode("");
            }}
          >
            إزالة
          </button>
          <span className="sp" />
          <span>− {sar(c.discount)}</span>
        </div>
      ) : (
        <form
          className="row"
          style={{ flexWrap: "nowrap" }}
          onSubmit={(e) => {
            e.preventDefault();
            void go(async () => {
              const x = await call("coupon", { courseId, code });
              setC(x);
              toast("تم تطبيق الكوبون");
            });
          }}
        >
          <input
            dir="ltr"
            placeholder="كود الخصم"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setErr("");
            }}
            aria-label="كود الخصم"
            autoCapitalize="characters"
          />
          <button className={`btn ${busy ? "busy" : ""}`}>تطبيق</button>
        </form>
      )}
      {err && (
        <div className="alert bad sm" role="alert">
          {err}
        </div>
      )}
      <div className="row" style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>
        <b>الإجمالي</b>
        <span className="sp" />
        <b className="price">{sar(total)}</b>
      </div>
      <button
        type="button"
        className={`btn pri big ${busy ? "busy" : ""}`}
        onClick={() =>
          void go(async () => {
            const { url } = await call("checkout", { courseId, code: c?.code ?? "", expected: total });
            window.location.href = url;
            await new Promise(() => {});
          })
        }
      >
        {total ? `ادفع ${sar(total)}` : "فعّل المادة"}
      </button>
      {total > 0 && (
        <p className="sm mut" style={{ margin: 0 }}>
          <Ic n="lock" />{" "}
          {mock
            ? "بيئة تجربة: بوابة دفع وهمية وما ينخصم أي مبلغ."
            : "الدفع في صفحة البوابة الآمنة، وما نحفظ بيانات بطاقتك."}
        </p>
      )}
    </>
  );
}

export function WaitPayment({ orderId, slug }: { orderId: string; slug: string }) {
  const r = useRouter(),
    [slow, setSlow] = useState(false);
  useEffect(() => {
    let n = 0,
      dead = false;
    const tick = async () => {
      if (dead) return;
      const s = await call("orderStatus", { orderId }).catch(() => null);
      if (s && s.status !== "pending") return r.refresh();
      if (++n === 8) setSlow(true);
      if (n < 60) setTimeout(tick, n < 10 ? 1500 : 5000);
    };
    void tick();
    return () => {
      dead = true;
    };
  }, [orderId, r]);
  return <PayWait slow={slow} slug={slug} />;
}
/** بعد الدفع: القائمة وباقي الصفحات محفوظة على حالها قبل الاشتراك، فنجيبها من جديد */
export function Renew() {
  const r = useRouter();
  useEffect(() => r.refresh(), [r]);
  return null;
}
export const PrintButton = () => (
  <button type="button" className="btn pri noprint" onClick={() => window.print()}>
    <Ic n="dl" /> تحميل PDF أو طباعة
  </button>
);
