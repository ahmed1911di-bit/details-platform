import Link from "next/link";
import type { ReactNode } from "react";
import { Bd, Ic } from "./ui";

export type PayKind = "paid" | "free" | "failed" | "cancelled" | "refunded";
const T: Record<PayKind, { ok: boolean; h: string; p: string }> = {
  paid: { ok: true, h: "تم الدفع بنجاح", p: "" },
  free: { ok: true, h: "انفتحت المادة", p: "" },
  failed: {
    ok: false,
    h: "ما تم الدفع",
    p: "ما اكتملت العملية، وما انفتحت المادة. تقدر تحاول مرة ثانية ببطاقة أو طريقة ثانية.",
  },
  cancelled: { ok: false, h: "ما كملت الدفع", p: "رجعت من صفحة الدفع قبل ما تخلص، وما انخصم منك شيء." },
  refunded: { ok: true, h: "تم استرداد المبلغ", p: "رجع المبلغ لنفس وسيلة الدفع، وانقفلت المادة." },
};
/** نتيجة الدفع بكل حالاتها. test: البوابة التجريبية، ونقولها عشان ما يظن أحد إن فيه مبلغ انخصم */
export function PayState({
  kind,
  course,
  slug,
  until,
  test,
  children,
}: {
  kind: PayKind;
  course: string;
  slug: string;
  until?: string;
  test?: boolean;
  children?: ReactNode;
}) {
  const t = T[kind],
    open = kind === "paid" || kind === "free";
  return (
    <div className="card paybox">
      <span className={`tic ${t.ok ? "" : "no"}`}>
        <Ic n={kind === "refunded" ? "undo" : t.ok ? "check" : "x"} />
      </span>
      {test && (
        <div>
          <span className="chip warn">دفع تجريبي: ما انخصم أي مبلغ</span>
        </div>
      )}
      <h1>{t.h}</h1>
      <p className="mut">
        {open ? (
          <>
            انفتحت لك <Bd>{course}</Bd> كاملة{until && ` حتى ${until}`}.
          </>
        ) : (
          t.p
        )}
      </p>
      <div className="row" style={{ justifyContent: "center" }}>
        {open ? (
          <Link className="btn pri big" href={`/courses/${slug}`}>
            ابدأ المادة الآن
          </Link>
        ) : (
          <>
            <Link
              className="btn pri big"
              href={kind === "refunded" ? `/courses/${slug}` : `/checkout/${slug}`}
            >
              {kind === "refunded" ? "صفحة المادة" : "حاول مرة ثانية"}
            </Link>
            <Link className="btn big" href="/contact">
              تواصل معنا
            </Link>
          </>
        )}
      </div>
      {children}
    </div>
  );
}
/** البوابة ما أكدت للحين. slow: طوّل الانتظار */
export const PayWait = ({ slow, slug }: { slow: boolean; slug: string }) => (
  <div className="card paybox" role="status">
    <span className="spin" style={{ display: "inline-block" }} />
    <h1>نتأكد من الدفع</h1>
    <p className="mut">
      {slow
        ? "البوابة ما أكدت الدفع للحين. إذا دفعت، تنفتح لك المادة تلقائيًا أول ما يوصلنا التأكيد حتى لو سكّرت الصفحة."
        : "لحظات وتنفتح لك المادة."}
    </p>
    {slow && (
      <div className="row" style={{ justifyContent: "center" }}>
        <Link className="btn" href={`/checkout/${slug}`}>
          ما كملت الدفع
        </Link>
        <Link className="btn" href="/contact">
          تواصل معنا
        </Link>
      </div>
    )}
  </div>
);
