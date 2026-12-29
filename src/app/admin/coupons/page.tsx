import { desc, sql } from "drizzle-orm";
import { CouponEdit, CouponForm, Do, Pop } from "@/components/admin/forms";
import { Denied, guard, Title } from "@/components/admin/guard";
import { Bd, Empty } from "@/components/ui";
import { coupons, db, marketers } from "@/db";
import { coursesWithHidden } from "@/lib/content";
import { fdate, sar, today } from "@/lib/fmt";
export const metadata = { title: "الكوبونات" };
export default async function Page() {
  if (!(await guard("coupons"))) return <Denied />;
  const cs = (await coursesWithHidden()).map((c) => ({ id: c.id, name: c.name })),
    ms = await db.select({ id: marketers.id, name: marketers.name }).from(marketers).orderBy(marketers.name),
    l = await db
      .select({
        c: coupons,
        used: sql<number>`(select count(*)::int from orders o where o.coupon_id = coupons.id and o.status in ('paid','refunded'))`,
        n: sql<number>`(select count(*)::int from orders o where o.coupon_id = coupons.id and o.status = 'paid')`,
        sum: sql<number>`(select coalesce(sum(o.total),0)::int from orders o where o.coupon_id = coupons.id and o.status = 'paid')`,
      })
      .from(coupons)
      .orderBy(desc(coupons.createdAt));
  return (
    <>
      <Title t="الكوبونات">
        <Pop label="كوبون جديد" title="كوبون جديد">
          <CouponForm marketers={ms} courses={cs} />
        </Pop>
      </Title>
      {l.length ? (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <table className="stack wide">
            <thead>
              <tr>
                <th>الكود</th>
                <th>الخصم</th>
                <th>المواد</th>
                <th>المسوّق</th>
                <th>الانتهاء</th>
                <th className="num">الاستخدام</th>
                <th className="num">المبيعات</th>
                <th className="num">مجموعها</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {l.map(({ c, used, n, sum }) => {
                const st = !c.active
                  ? ["موقوف", ""]
                  : c.expiresOn < today()
                    ? ["منتهي", "bad"]
                    : used >= c.maxUses
                      ? ["اكتمل", "warn"]
                      : ["فعّال", "ok"];
                return (
                  <tr key={c.id}>
                    <td data-l="الكود">
                      <bdi className="mono">
                        <b>{c.code}</b>
                      </bdi>{" "}
                      <span className={`chip ${st[1]}`}>{st[0]}</span>
                    </td>
                    <td data-l="الخصم">{c.type === "pct" ? `${c.value}%` : sar(c.value)}</td>
                    <td data-l="المواد">
                      {c.courseIds.length
                        ? c.courseIds.map((k) => (
                            <span className="chip pri" key={k} style={{ marginInlineEnd: 4 }}>
                              <Bd>{cs.find((x) => x.id === k)?.name ?? "مادة محذوفة"}</Bd>
                            </span>
                          ))
                        : "كل المواد"}
                    </td>
                    <td data-l="المسوّق">{ms.find((m) => m.id === c.marketerId)?.name ?? "—"}</td>
                    <td data-l="الانتهاء">{fdate(c.expiresOn)}</td>
                    <td className="num" data-l="الاستخدام">
                      {used} من {c.maxUses}
                    </td>
                    <td className="num" data-l="المبيعات">
                      {n}
                    </td>
                    <td className="num" data-l="مجموعها">
                      {sar(sum)}
                    </td>
                    <td>
                      <span className="row" style={{ gap: 8 }}>
                        <Pop
                          cls="btn"
                          icon="edit"
                          label="تعديل"
                          title={
                            <>
                              كوبون <bdi className="mono">{c.code}</bdi>
                            </>
                          }
                        >
                          <CouponEdit
                            c={{
                              id: c.id,
                              code: c.code,
                              expiresOn: c.expiresOn,
                              maxUses: c.maxUses,
                              marketerId: c.marketerId,
                              courseIds: c.courseIds,
                            }}
                            marketers={ms}
                            courses={cs}
                          />
                        </Pop>
                        <Do name="couponToggle" input={{ id: c.id, active: !c.active }} ok="تم الحفظ">
                          {c.active ? "إيقاف" : "تفعيل"}
                        </Do>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>ما فيه كوبونات للحين.</Empty>
      )}
    </>
  );
}
