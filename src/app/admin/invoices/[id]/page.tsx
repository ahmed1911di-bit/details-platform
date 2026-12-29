import Link from "next/link";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { notFound } from "next/navigation";
import { RefundButton } from "@/components/admin/forms";
import { Denied, guard } from "@/components/admin/guard";
import { Invoice } from "@/components/invoice";
import { InvoiceFile } from "@/components/invoice-file";
import { Bd, Ic } from "@/components/ui";
import { coupons, courses, db, groups, marketers, orders, refunds, terms, users } from "@/db";
import { fdate, fdatetime, sar } from "@/lib/fmt";
export const metadata = { title: "الفاتورة" };
const WHERE: Record<string, string> = { stream: "ستريم", moyasar: "ميسر", mock: "تجريبي، بدون فلوس فعلية" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!(await guard("sales"))) return <Denied />;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [x] = await db
    .select({ o: orders, c: courses, t: terms.name, u: users, k: coupons.code, m: marketers.name, g: groups })
    .from(orders)
    .innerJoin(courses, eq(courses.id, orders.courseId))
    .innerJoin(terms, eq(terms.id, orders.termId))
    .innerJoin(users, eq(users.id, orders.userId))
    .leftJoin(coupons, eq(coupons.id, orders.couponId))
    .leftJoin(marketers, eq(marketers.id, coupons.marketerId))
    .leftJoin(groups, eq(groups.id, orders.groupId))
    .where(and(eq(orders.id, id), inArray(orders.status, ["paid", "refunded"])));
  if (!x) notFound();
  const { o, u } = x;
  const [[back], rest] = await Promise.all([
    db
      .select({ r: refunds, by: users.name })
      .from(refunds)
      .leftJoin(users, eq(users.id, refunds.createdBy))
      .where(eq(refunds.orderId, id)),
    db
      .select({ o: orders, c: courses.name })
      .from(orders)
      .innerJoin(courses, eq(courses.id, orders.courseId))
      .where(and(eq(orders.userId, u.id), ne(orders.id, id), inArray(orders.status, ["paid", "refunded"])))
      .orderBy(desc(orders.paidAt)),
  ]);
  const gone = !!u.deletedAt,
    name = gone ? "حساب محذوف" : (u.name ?? "بدون اسم"),
    facts: [string, React.ReactNode][] = [
      ["فتح الدفع", fdatetime(o.createdAt)],
      ["دفع", o.paidAt ? fdatetime(o.paidAt) : "—"],
      ["بوابة الدفع", WHERE[o.provider] ?? o.provider],
      [
        "رقم العملية عندها",
        <bdi key="p" className="mono">
          {o.paymentRef ?? o.providerRef ?? "—"}
        </bdi>,
      ],
      ["نوع الاشتراك", x.g ? "ضمن مجموعة" : "فردي"],
      ...(x.k ? [["الكوبون", <bdi key="k">{x.k}</bdi>] as [string, React.ReactNode]] : []),
      ...(x.m ? [["المسوّق", x.m] as [string, React.ReactNode]] : []),
    ];
  return (
    <>
      <nav className="crumbs noprint">
        <Link href="/admin/sales">الفواتير</Link>
      </nav>
      <div className="invw">
        <Invoice
          o={o}
          c={x.c}
          name={name}
          contact={gone ? null : (u.phone ?? u.email)}
          term={x.t}
          coupon={x.k}
          refund={back ? { amount: back.r.amount, at: back.r.createdAt } : null}
        />
        <aside className="stackg noprint">
          <div className="row">
            <InvoiceFile id={o.id} number={o.number} />
            {o.status === "paid" && (
              <RefundButton
                orderId={o.id}
                provider={o.provider}
                text={`${name}، ${x.c.name}، ${sar(o.total)}`}
              />
            )}
          </div>
          {back && (
            <div className="alert warn sm">
              <span>
                رجّعنا {sar(back.r.amount)} في {fdatetime(back.r.createdAt)}
                {back.by && (
                  <>
                    ، سواها <Bd>{back.by}</Bd>
                  </>
                )}
                . السبب: <Bd>{back.r.reason}</Bd>
              </span>
            </div>
          )}
          <div className="card">
            <h2 style={{ fontSize: 18 }}>الطالب</h2>
            {gone ? (
              <p className="mut sm" style={{ margin: 0 }}>
                الطالب حذف حسابه. الفاتورة تبقى عندك للسجلات.
              </p>
            ) : (
              <>
                <b>
                  <Bd>{name}</Bd>
                </b>
                {[u.phone, u.email].filter(Boolean).map((v) => (
                  <div className="mut" key={v}>
                    <bdi dir="ltr">{v}</bdi>
                  </div>
                ))}
                <Link className="btn" href={`/admin/students/${u.id}`} style={{ marginTop: 12 }}>
                  <Ic n="user" /> افتح ملف الطالب
                </Link>
              </>
            )}
          </div>
          <div className="card">
            <h2 style={{ fontSize: 18 }}>تفاصيل العملية</h2>
            <dl className="kv">
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          {rest.length > 0 && (
            <div className="card">
              <h2 style={{ fontSize: 18 }}>فواتيره الثانية</h2>
              {rest.map((y) => (
                <Link className="ivr" key={y.o.id} href={`/admin/invoices/${y.o.id}`}>
                  <span>
                    <b>
                      <Bd>{y.c}</Bd>
                    </b>
                    <small className="mut">
                      رقم {y.o.number}، {fdate(y.o.paidAt!)}
                    </small>
                  </span>
                  <span className="ivs">
                    <b>{sar(y.o.total)}</b>
                    {y.o.status === "refunded" && <span className="chip warn">مستردة</span>}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
