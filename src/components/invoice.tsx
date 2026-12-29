import type { courses, orders } from "@/db";
import { fdate, sar } from "@/lib/fmt";
import { Bd, Logo } from "./ui";

/** الفاتورة نفسها للطالب ولأحمد وللطباعة: مين، ووش اشترى، وكم دفع، وحالتها */
export function Invoice({
  o,
  c,
  name,
  contact,
  term,
  coupon,
  refund,
}: {
  o: typeof orders.$inferSelect;
  c: typeof courses.$inferSelect;
  name: string | null;
  contact?: string | null;
  term?: string | null;
  coupon?: string | null;
  refund?: { amount: number; at: Date } | null;
}) {
  const back = o.status === "refunded";
  return (
    <article className="card inv" aria-label={`فاتورة رقم ${o.number}`}>
      <header>
        <div>
          <Logo sm />
          <span className="mut">شروحات مواد Java</span>
        </div>
        <div className="ino">
          <span className="mut">فاتورة رقم</span>
          <b>
            <bdi>{o.number}</bdi>
          </b>
          <span className={`chip ${back ? "warn" : "ok"}`}>{back ? "مستردة" : "مدفوعة"}</span>
          {o.provider === "mock" && o.total > 0 && <span className="chip warn">فاتورة تجريبية</span>}
        </div>
      </header>
      <dl className="iwho">
        <div>
          <dt>المشتري</dt>
          <dd>
            <Bd>{name ?? "—"}</Bd>
          </dd>
          {contact && (
            <dd className="mut">
              <bdi dir="ltr">{contact}</bdi>
            </dd>
          )}
        </div>
        <div>
          <dt>تاريخ الدفع</dt>
          <dd>{fdate(o.paidAt ?? o.createdAt)}</dd>
        </div>
        <div>
          <dt>طريقة الدفع</dt>
          <dd>{o.total === 0 && !o.discount ? "بدون دفع" : o.method || "—"}</dd>
        </div>
      </dl>
      <table>
        <thead>
          <tr>
            <th>الوصف</th>
            <th className="num">المبلغ</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <b>
                <Bd>{`اشتراك ${c.name}`}</Bd>
              </b>
              <small className="mut">
                <bdi>{c.code}</bdi>
                {term && (
                  <>
                    ، <Bd>{term}</Bd>
                  </>
                )}
                {o.groupId && "، بسعر المجموعة"}
              </small>
            </td>
            <td className="num">{sar(o.price)}</td>
          </tr>
          {o.discount > 0 && (
            <tr>
              <td>{coupon ? <Bd>{`خصم كوبون ${coupon}`}</Bd> : "الخصم"}</td>
              <td className="num">− {sar(o.discount)}</td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="tot">
            <td>الإجمالي</td>
            <td className="num">{sar(o.total)}</td>
          </tr>
          {back && (
            <tr className="bck">
              <td>رجع للطالب{refund && ` بتاريخ ${fdate(refund.at)}`}</td>
              <td className="num">− {sar(refund?.amount ?? o.total)}</td>
            </tr>
          )}
        </tfoot>
      </table>
    </article>
  );
}
