import { desc } from "drizzle-orm";
import Link from "next/link";
import { DateRange, Search } from "@/components/admin/forms";
import { Denied, guard, Kpi, Title } from "@/components/admin/guard";
import { Filters } from "@/components/course-client";
import { TabLinks } from "@/components/tabs";
import { Bar, Bd, Empty, Ic } from "@/components/ui";
import { coupons, db, marketers, terms } from "@/db";
import { coursesWithHidden } from "@/lib/content";
import { count, fdate, sar } from "@/lib/fmt";
import { salesSummary, type SaleRow } from "@/lib/reports";
import { salesMethods, salesRows, type SalesFilter } from "@/lib/sales";
export const metadata = { title: "المبيعات والفواتير" };
const subs = (n: number) => count(n, "اشتراك واحد", "اشتراكان", "اشتراكات", "اشتراكًا"),
  bills = (n: number) => count(n, "فاتورة واحدة", "فاتورتان", "فواتير", "فاتورة");
const N = 40;
const TABS = { all: "الفواتير", who: "حسب الطالب", sum: "ملخص المبيعات" } as const;
type Tab = keyof typeof TABS;

const One = ({ x, who }: { x: SaleRow; who?: boolean }) => (
  <Link className="ivr" href={`/admin/invoices/${x.o.id}`}>
    <span>
      <b>
        <Bd>{who ? (x.student ?? x.phone ?? x.email ?? "حساب محذوف") : x.course}</Bd>
      </b>
      <small className="mut">
        {who && (
          <>
            <Bd>{x.course}</Bd>،{" "}
          </>
        )}
        رقم {x.o.number}، {fdate(x.o.paidAt!)}
        {x.o.method && `، ${x.o.method}`}
      </small>
    </span>
    <span className="ivs">
      <b className={x.o.status === "refunded" ? "off" : ""}>{sar(x.o.total)}</b>
      {x.o.status === "refunded" ? (
        <span className="chip warn">مستردة</span>
      ) : (
        x.o.groupId && <span className="chip pri">مجموعة</span>
      )}
    </span>
    <Ic n="next" />
  </Link>
);

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SalesFilter & { t?: string; page?: string }>;
}) {
  if (!(await guard("sales"))) return <Denied />;
  const { t, page: pg, ...f } = await searchParams,
    tab = (t && t in TABS ? t : "all") as Tab;
  const [l, cs, ts, ks, ms, ways] = await Promise.all([
    salesRows(f),
    coursesWithHidden(),
    db.select().from(terms).orderBy(desc(terms.startsOn)),
    db.select().from(coupons).orderBy(coupons.code),
    db.select().from(marketers).orderBy(marketers.name),
    salesMethods(),
  ]);
  const s = salesSummary(l),
    qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]),
    max = Math.max(1, ...s.courses.map((x) => x.sum)),
    link = (x: Record<string, string>) => {
      const p = new URLSearchParams(qs);
      for (const [k, v] of Object.entries({ ...(tab !== "all" && { t: tab }), ...x }))
        if (v) p.set(k, v);
        else p.delete(k);
      return `/admin/sales${p.size ? `?${p}` : ""}`;
    };
  const people = [...Map.groupBy(l, (x) => x.o.userId).values()].map((v) => {
      const paid = v.filter((x) => x.o.status === "paid");
      return { v, x: v[0], sum: paid.reduce((a, x) => a + x.o.total, 0), n: v.length };
    }),
    total = tab === "who" ? people.length : l.length,
    pages = Math.max(1, Math.ceil(total / N)),
    page = Math.min(pages, Math.max(1, Math.floor(+(pg ?? 1)) || 1)),
    cut = <T,>(a: T[]) => a.slice((page - 1) * N, page * N);
  // فواتير نفس الشهر تحت عنوان واحد
  const month = (x: SaleRow) =>
    new Date(x.o.paidAt!).toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", {
      month: "long",
      year: "numeric",
      timeZone: "Asia/Riyadh",
    });
  const more = [f.course, f.term, f.kind, f.coupon, f.marketer, f.method, f.from, f.to].filter(
    Boolean,
  ).length;
  return (
    <>
      <Title t="المبيعات والفواتير">
        <a className="btn" href={`/api/export/sales?${qs}`} download>
          <Ic n="dl" /> تقرير Excel
        </a>
      </Title>
      <TabLinks
        list={(Object.keys(TABS) as Tab[]).map((k) => ({
          href: link({ t: k === "all" ? "" : k }),
          label: TABS[k],
          on: k === tab,
        }))}
      />
      {tab !== "sum" && <Search placeholder="اسم الطالب أو جواله أو رقم الفاتورة" />}
      <details className="card fold1" open={tab === "sum" && more > 0}>
        <summary>
          <Ic n="list" />
          <b>الفلاتر والترتيب</b>
          {more > 0 && <span className="chip pri">{more}</span>}
          <span className="chev">
            <Ic n="chev" />
          </span>
        </summary>
        <div className="ivf">
          <DateRange from={f.from ?? ""} to={f.to ?? ""} />
          <Filters
            defs={[
              { key: "t", label: "", value: tab === "all" ? "" : tab, options: [] },
              { key: "q", label: "", value: f.q ?? "", options: [] },
              { key: "status", label: "", value: f.status ?? "", options: [] },
              { key: "from", label: "", value: f.from ?? "", options: [] },
              { key: "to", label: "", value: f.to ?? "", options: [] },
              {
                key: "course",
                label: "المادة",
                value: f.course ?? "",
                options: cs.map((c) => [c.id, c.name]),
              },
              { key: "term", label: "الفصل", value: f.term ?? "", options: ts.map((t) => [t.id, t.name]) },
              {
                key: "method",
                label: "طريقة الدفع",
                value: f.method ?? "",
                options: ways.map((w) => [w, w]),
              },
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
              {
                key: "sort",
                label: "الترتيب",
                value: f.sort ?? "",
                all: "الأحدث",
                options: [
                  ["old", "الأقدم"],
                  ["big", "الأعلى مبلغ"],
                ],
              },
            ]}
          />
        </div>
      </details>
      {tab === "sum" ? (
        <>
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
          <div className="row">
            <Link className="btn" href="/admin/reports?t=sales">
              <Ic n="chart" /> المبيعات بالشهور
            </Link>
            <Link className="btn" href="/admin/refunds">
              <Ic n="undo" /> الاستردادات
            </Link>
          </div>
        </>
      ) : (
        <>
          <div className="row ivh">
            <TabLinks
              cls="fchips"
              label="حالة الفاتورة"
              list={(
                [
                  ["", "الكل"],
                  ["paid", "مدفوعة"],
                  ["refunded", "مستردة"],
                ] as const
              ).map(([k, t]) => ({ href: link({ status: k }), label: t, on: (f.status ?? "") === k }))}
            />
            <span className="sp" />
            <span className="mut" role="status">
              {bills(l.length)}، المدفوع منها <b>{sar(s.sum)}</b>
            </span>
          </div>
          {!l.length ? (
            <Empty>
              {f.q || more || f.status ? "ما فيه فواتير بهذا البحث أو الفلاتر." : "ما فيه فواتير للحين."}
            </Empty>
          ) : tab === "all" ? (
            <div className="card ivl">
              {cut(l).map((x, i, a) => (
                <div key={x.o.id}>
                  {f.sort !== "big" && (!i || month(a[i - 1]) !== month(x)) && <h3>{month(x)}</h3>}
                  <One x={x} who />
                </div>
              ))}
            </div>
          ) : (
            cut(people).map(({ v, x, sum, n }) => (
              <details className="card fold1 ivp" key={x.o.userId}>
                <summary>
                  <span className="glt">
                    <b>
                      <Bd>{x.student ?? x.phone ?? x.email ?? "حساب محذوف"}</Bd>
                    </b>
                    <small>
                      <bdi dir="ltr">{(x.student && (x.phone ?? x.email)) || ""}</bdi>
                    </small>
                  </span>
                  <span className="ivs">
                    <b>{sar(sum)}</b>
                    <small className="mut">{bills(n)}</small>
                  </span>
                  <span className="chev">
                    <Ic n="chev" />
                  </span>
                </summary>
                <div style={{ paddingTop: 8 }}>
                  {v.map((y) => (
                    <One key={y.o.id} x={y} />
                  ))}
                  {(x.student ?? x.phone ?? x.email) && (
                    <Link className="btn" href={`/admin/students/${x.o.userId}`} style={{ marginTop: 12 }}>
                      <Ic n="user" /> ملف الطالب
                    </Link>
                  )}
                </div>
              </details>
            ))
          )}
          {pages > 1 && (
            <div className="row" style={{ justifyContent: "center" }}>
              {page > 1 && (
                <Link className="btn" href={link({ page: page > 2 ? String(page - 1) : "" })}>
                  السابق
                </Link>
              )}
              <span className="sm mut">
                {page} من {pages}
              </span>
              {page < pages && (
                <Link className="btn" href={link({ page: String(page + 1) })}>
                  التالي
                </Link>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}
