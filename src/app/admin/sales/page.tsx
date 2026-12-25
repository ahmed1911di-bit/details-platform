import { desc } from "drizzle-orm";
import Link from "next/link";
import { Denied, guard, Kpi, Title } from "@/components/admin/guard";
import { Filters } from "@/components/course-client";
import { Bar, Bd, Empty, Ic } from "@/components/ui";
import { coupons, db, marketers, terms } from "@/db";
import { coursesWithHidden } from "@/lib/content";
import { count, fdate, num, sar } from "@/lib/fmt";
import { salesSummary } from "@/lib/reports";
import { salesRows, type SalesFilter } from "@/lib/sales";
export const metadata = { title: "المبيعات والفواتير" };
const subs = (n: number) => count(n, "اشتراك واحد", "اشتراكان", "اشتراكات", "اشتراكًا");
export default async function Page({ searchParams }: { searchParams: Promise<SalesFilter> }) {
  if (!(await guard("sales"))) return <Denied />;
  const f = await searchParams;
  const [l, cs, ts, ks, ms] = await Promise.all([
    salesRows(f),
    coursesWithHidden(),
    db.select().from(terms).orderBy(desc(terms.startsOn)),
    db.select().from(coupons).orderBy(coupons.code),
    db.select().from(marketers).orderBy(marketers.name),
  ]);
  const s = salesSummary(l),
    qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]),
    max = Math.max(1, ...s.courses.map((x) => x.sum));
  return (
    <>
      <Title t="المبيعات والفواتير">
        <a className="btn pri" href={`/api/export/sales?${qs}`} download>
          <Ic n="dl" /> تقرير Excel مفصّل
        </a>
      </Title>
      <Filters
        defs={[
          { key: "course", label: "المادة", value: f.course ?? "", options: cs.map((c) => [c.id, c.name]) },
          { key: "term", label: "الفصل", value: f.term ?? "", options: ts.map((t) => [t.id, t.name]) },
          {
            key: "kind",
            label: "نوع الاشتراك",
            value: f.kind ?? "",
            options: [
              ["single", "فردي"],
              ["group", "مجموعة"],
            ],
          },
          {
            key: "coupon",
            label: "الكوبون",
            value: f.coupon ?? "",
            options: [["none", "بدون كوبون"], ...ks.map((k) => [k.id, k.code] as [string, string])],
          },
          ...(ms.length
            ? [
                {
                  key: "marketer",
                  label: "المسوّق",
                  value: f.marketer ?? "",
                  options: ms.map((m) => [m.id, m.name] as [string, string]),
                },
              ]
            : []),
        ]}
      />
      <div className="grid g4">
        <Kpi l="إجمالي المبيعات" v={sar(s.sum)} s={subs(s.n)} />
        <Kpi l="فردي" v={sar(s.single.sum)} s={subs(s.single.n)} />
        <Kpi
          l="مجموعات"
          v={sar(s.group.sum)}
          s={`${subs(s.group.n)} من ${count(s.group.groups, "مجموعة واحدة", "مجموعتين", "مجموعات", "مجموعة")}`}
        />
        <Kpi
          l="مستردة"
          v={sar(s.back.sum)}
          s={
            s.discount
              ? `والخصومات ${sar(s.discount)}`
              : count(s.back.n, "عملية واحدة", "عمليتان", "عمليات", "عملية")
          }
        />
      </div>
      {s.courses.length > 0 && (
        <div className="card">
          <h2 style={{ fontSize: 18 }}>حسب المادة</h2>
          {s.courses.map((x) => (
            <div key={x.name} style={{ marginTop: 12 }}>
              <div className="row sm">
                <b>
                  <Bd>{x.name}</Bd>
                </b>
                <span className="mut">
                  فردي {x.single}، مجموعات {x.group}
                </span>
                <span className="sp" />
                <b>{sar(x.sum)}</b>
              </div>
              <Bar p={Math.round((x.sum / max) * 100)} />
            </div>
          ))}
        </div>
      )}
      {l.length ? (
        <details className="card fold1">
          <summary>
            <Ic n="list" />
            <b>عرض الفواتير</b>
            <span className="chip">{num(l.length)}</span>
            <span className="chev">
              <Ic n="chev" />
            </span>
          </summary>
          <div
            className="scroll"
            style={{ maxHeight: 520, overflow: "auto" }}
            tabIndex={0}
            role="region"
            aria-label="جدول الفواتير"
          >
            <table className="stack">
              <thead>
                <tr>
                  <th>الفاتورة</th>
                  <th>الطالب</th>
                  <th>المادة</th>
                  <th>النوع</th>
                  <th>الكوبون</th>
                  <th>التاريخ</th>
                  <th className="num">المبلغ</th>
                </tr>
              </thead>
              <tbody>
                {l.slice(0, 500).map((x) => (
                  <tr
                    key={x.o.id}
                    style={x.o.status === "refunded" ? { background: "var(--card2)" } : undefined}
                  >
                    <td data-l="الفاتورة">
                      <a href={`/invoice/${x.o.id}`}>{x.o.number}</a>
                    </td>
                    <td data-l="الطالب">{x.student ?? x.phone ?? x.email ?? "حساب محذوف"}</td>
                    <td data-l="المادة">
                      <Bd>{x.course}</Bd>
                    </td>
                    <td data-l="النوع">
                      <span className={`chip ${x.o.groupId ? "pri" : ""}`}>
                        {x.o.groupId ? "مجموعة" : "فردي"}
                      </span>
                    </td>
                    <td data-l="الكوبون">
                      <bdi>{x.coupon ?? "—"}</bdi>
                    </td>
                    <td data-l="التاريخ" className="sm">
                      {fdate(x.o.paidAt!)}
                    </td>
                    <td className="num" data-l="المبلغ">
                      {x.o.status === "refunded" && <span className="chip warn">مستردة</span>}{" "}
                      {sar(x.o.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {l.length > 500 && (
            <p className="mut sm" style={{ padding: 12 }}>
              نعرض آخر 500 عملية. ملف Excel فيه الكل.
            </p>
          )}
        </details>
      ) : (
        <Empty>ما فيه مبيعات تطابق الفلاتر.</Empty>
      )}
      <div className="row">
        <Link className="btn" href="/admin/reports?t=sales">
          <Ic n="chart" /> المبيعات بالشهور
        </Link>
        <Link className="btn" href="/admin/refunds">
          <Ic n="undo" /> الاستردادات
        </Link>
      </div>
    </>
  );
}
