import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { RefundButton, Search } from "@/components/admin/forms";
import { Denied, guard, Title } from "@/components/admin/guard";
import { Bd, Empty } from "@/components/ui";
import { courses, db, orders, refunds, users } from "@/db";
import { fdate, sar } from "@/lib/fmt";
export const metadata = { title: "الاستردادات" };
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  if (!(await guard("refunds"))) return <Denied />;
  const q = ((await searchParams).q ?? "").trim().slice(0, 80),
    like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const [done, l] = await Promise.all([
    db
      .select({ r: refunds, n: orders.number, c: courses.name, u: users.name })
      .from(refunds)
      .innerJoin(orders, eq(orders.id, refunds.orderId))
      .innerJoin(courses, eq(courses.id, orders.courseId))
      .innerJoin(users, eq(users.id, orders.userId))
      .orderBy(desc(refunds.createdAt))
      .limit(100),
    db
      .select({ o: orders, c: courses.name, u: users })
      .from(orders)
      .innerJoin(courses, eq(courses.id, orders.courseId))
      .innerJoin(users, eq(users.id, orders.userId))
      .where(
        and(
          eq(orders.status, "paid"),
          q
            ? or(
                ilike(users.phone, like),
                ilike(users.email, like),
                ilike(users.name, like),
                sql`${orders.number}::text = ${q}`,
              )
            : undefined,
        ),
      )
      .orderBy(desc(orders.paidAt))
      .limit(30),
  ]);
  return (
    <>
      <Title t="الاستردادات" sub="الاسترداد يرجع المبلغ من بوابة الدفع ويسحب صلاحية المادة تلقائيًا." />
      <Search placeholder="ابحث برقم الفاتورة أو الجوال أو البريد" />
      {l.length ? (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <table className="stack">
            <thead>
              <tr>
                <th>الفاتورة</th>
                <th>الطالب</th>
                <th>المادة</th>
                <th>التاريخ</th>
                <th className="num">المبلغ</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {l.map(({ o, c, u }) => (
                <tr key={o.id}>
                  <td data-l="الفاتورة">{o.number}</td>
                  <td data-l="الطالب">{u.name ?? u.phone ?? u.email ?? "حساب محذوف"}</td>
                  <td data-l="المادة">
                    <Bd>{c}</Bd>
                  </td>
                  <td data-l="التاريخ">{fdate(o.paidAt!)}</td>
                  <td className="num" data-l="المبلغ">
                    {sar(o.total)}
                  </td>
                  <td>
                    <RefundButton
                      orderId={o.id}
                      provider={o.provider}
                      text={`${u.name ?? "طالب"} · ${c} · ${sar(o.total)}`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>{q ? "ما لقينا عمليات بهذا البحث." : "ما فيه عمليات مدفوعة."}</Empty>
      )}
      <div className="card">
        <h2 style={{ fontSize: 18 }}>المستردة</h2>
        {done.map(({ r, n, c, u }) => (
          <div className="uline sm" key={r.id}>
            <b>{n}</b>
            <span style={{ flex: 1 }}>
              {u ?? "حساب محذوف"} · <Bd>{c}</Bd>
              <span className="xs mut" style={{ display: "block" }}>
                {r.reason} · {fdate(r.createdAt)}
              </span>
            </span>
            <span>{sar(r.amount)}</span>
          </div>
        ))}
        {!done.length && (
          <p className="mut sm" style={{ margin: 0 }}>
            ما فيه استردادات.
          </p>
        )}
      </div>
    </>
  );
}
