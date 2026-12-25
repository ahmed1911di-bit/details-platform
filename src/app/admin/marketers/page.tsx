import { CouponForm, Do, MarketerForm, Pop } from "@/components/admin/forms";
import { Denied, guard, Kpi, Title } from "@/components/admin/guard";
import { Bd, Empty, Ic } from "@/components/ui";
import { count, num, sar } from "@/lib/fmt";
import { coursesWithHidden } from "@/lib/content";
import { marketerRows } from "@/lib/reports";
import Link from "next/link";
export const metadata = { title: "المسوّقون" };
export default async function Page() {
  if (!(await guard("marketers"))) return <Denied />;
  const [l, cs] = await Promise.all([
      marketerRows(),
      coursesWithHidden().then((x) => x.map((c) => ({ id: c.id, name: c.name }))),
    ]),
    list = l.map((m) => ({ id: m.id, name: m.name })),
    sales = (n: number) => count(n, "بيعة واحدة", "بيعتان", "بيعات", "بيعة");
  return (
    <>
      <Title t="المسوّقون" sub="كل مسوّق له كوبون باسمه، وأي طالب يشتري فيه تنحسب البيعة للمسوّق.">
        <Pop label="إضافة مسوّق" title="مسوّق جديد">
          <MarketerForm />
        </Pop>
      </Title>
      {l.length > 0 && (
        <div className="grid g3">
          <Kpi l="بيعات عن طريقهم" v={num(l.reduce((a, m) => a + m.n, 0))} />
          <Kpi l="مجموع مبيعاتهم" v={sar(l.reduce((a, m) => a + m.sum, 0))} />
          <Kpi l="عمولاتهم" v={sar(l.reduce((a, m) => a + m.due, 0))} s="محسوبة من المدفوع بعد الخصم" />
        </div>
      )}
      {l.map((m) => (
        <article className="card" key={m.id}>
          <div className="row">
            <span className="av">{m.name[0]}</span>
            <div style={{ flex: "1 1 160px" }}>
              <b style={{ fontSize: 17 }}>{m.name}</b>
              {m.contact && (
                <div className="xs mut">
                  <bdi dir="ltr">{m.contact}</bdi>
                </div>
              )}
            </div>
            {!m.active && <span className="chip">موقوف</span>}
            <Pop
              cls="btn icon"
              icon="edit"
              label={<span className="sr">تعديل {m.name}</span>}
              title="تعديل المسوّق"
            >
              <MarketerForm m={m} />
            </Pop>
            {!m.codes.length && (
              <Do
                name="marketerDelete"
                input={{ id: m.id }}
                ok="انحذف المسوّق"
                cls="btn icon danger"
                label={`حذف ${m.name}`}
                confirm={{ t: "حذف المسوّق", m: `ينحذف ${m.name} من القائمة.` }}
              >
                <Ic n="trash" />
              </Do>
            )}
          </div>
          <div className="mk3">
            <div>
              <span>البيعات</span>
              <b>{num(m.n)}</b>
            </div>
            <div>
              <span>المبلغ</span>
              <b>{sar(m.sum)}</b>
            </div>
            <div>
              <span>عمولته {m.rate}%</span>
              <b>{sar(m.due)}</b>
            </div>
          </div>
          <div className="row">
            {m.codes.map((c) => (
              <span key={c.code} className={`chip ${c.active ? "ok" : ""}`}>
                <bdi className="mono">{c.code}</bdi> {c.n ? sales(c.n) : "ما انستخدم"}
              </span>
            ))}
            <Pop
              cls="btn"
              label={m.codes.length ? "كوبون ثاني" : "أضف له كوبون"}
              title={
                <>
                  كوبون لـ <Bd>{m.name}</Bd>
                </>
              }
            >
              <CouponForm marketers={list} courses={cs} on={m.id} />
            </Pop>
            {m.n > 0 && (
              <Link className="btn" href={`/admin/sales?marketer=${m.id}`}>
                فواتيره
              </Link>
            )}
          </div>
          {m.note && (
            <p className="sm mut" style={{ margin: "10px 0 0", whiteSpace: "pre-wrap" }}>
              <Bd>{m.note}</Bd>
            </p>
          )}
        </article>
      ))}
      {!l.length && <Empty>ما فيه مسوّقون للحين. أضف المسوّق، ثم سو له كوبون باسمه.</Empty>}
    </>
  );
}
