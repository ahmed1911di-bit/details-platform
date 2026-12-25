import type { courses, orders } from "@/db";
import { fdate, sar } from "@/lib/fmt";
import { Bd, Logo } from "./ui";
export function Invoice({
  o,
  c,
  name,
  coupon,
}: {
  o: typeof orders.$inferSelect;
  c: typeof courses.$inferSelect;
  name: string | null;
  coupon?: string | null;
}) {
  const rows: [string, React.ReactNode][] = [
    ["المشتري", name ?? "—"],
    ["المادة", <Bd key="c">{`${c.name} (${c.code})`}</Bd>],
    ["التاريخ", fdate(o.paidAt ?? o.createdAt)],
    ["طريقة الدفع", o.total === 0 && !o.discount ? "بدون دفع" : o.method || "—"],
    ["السعر", sar(o.price)],
  ];
  if (o.discount) rows.push([coupon ? `الخصم (${coupon})` : "الخصم", `− ${sar(o.discount)}`]);
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 10 }}>
        <Logo sm />
        <span className="sp" />
        <div style={{ textAlign: "end" }}>
          <b>
            فاتورة رقم <bdi>{o.number}</bdi>
          </b>
          {o.status === "refunded" && (
            <div>
              <span className="chip warn">مستردة</span>
            </div>
          )}
          {o.provider === "mock" && o.total > 0 && (
            <div>
              <span className="chip warn">فاتورة تجريبية</span>
            </div>
          )}
        </div>
      </div>
      <table>
        <tbody>
          {rows.map(([a, b]) => (
            <tr key={a}>
              <td className="mut">{a}</td>
              <td style={{ textAlign: "end" }}>{b}</td>
            </tr>
          ))}
          <tr>
            <td>
              <b>الإجمالي</b>
            </td>
            <td style={{ textAlign: "end" }}>
              <b>{sar(o.total)}</b>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
