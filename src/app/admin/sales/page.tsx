import { desc, sql } from "drizzle-orm";
import { Denied, guard, Kpi, Title } from "@/components/admin/guard";
import { Filters } from "@/components/course-client";
import { Bar, Bd, Empty, Ic } from "@/components/ui";
import { coupons, db, terms } from "@/db";
import { coursesWithHidden } from "@/lib/content";
import { count, fdate, num, sar, today } from "@/lib/fmt";
import { salesRows, type SalesFilter } from "@/lib/sales";
export const metadata = { title: "المبيعات والتقارير" };
export default async function Page({ searchParams }: { searchParams: Promise<SalesFilter> }) {
  if (!(await guard("sales"))) return <Denied />;
  const f = await searchParams;
  const [l, cs, ts, ks, top, [avg]] = await Promise.all([salesRows(f), coursesWithHidden(), db.select().from(terms).orderBy(desc(terms.startsOn)), db.select().from(coupons).orderBy(coupons.code),
    db.execute<{ exam: string; day: string; course: string; title: string; viewers: number; ratio: number }>(sql`
      with w as (select e.id, e.name as exam, e.day::text as day, c.name as course, i.title, count(distinct d.user_id)::int as viewers, coalesce(avg(least(1, d.s::float / nullif(m.duration_sec, 0))), 0) as ratio
        from exam_dates e join courses c on c.id = e.course_id join items i on i.course_id = e.course_id and i.type = 'video' join media_assets m on m.id = i.media_id
        join lateral (select user_id, sum(seconds) as s from watch_days where item_id = i.id and day between e.day - 14 and e.day group by user_id) d on true
        where e.day <= ${today()}::date + 14 group by 1, 2, 3, 4, 5), r as (select *, row_number() over (partition by id order by viewers desc, ratio desc) as k from w)
      select exam, day, course, title, viewers, ratio from r where k <= 5 order by day desc, viewers desc limit 30`),
    db.execute<{ r: number | null }>(sql`select avg(least(1, s::float / nullif(d, 0))) as r from (select w.user_id, w.item_id, sum(w.seconds) as s, max(m.duration_sec) as d from watch_days w join items i on i.id = w.item_id join media_assets m on m.id = i.media_id where not i.is_free group by 1, 2) x`)]);
  const paid = l.filter((x) => x.o.status === "paid"), qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]);
  return <><Title t="المبيعات والتقارير"><a className="btn" href={`/api/export/sales?${qs}`} download><Ic n="dl" /> تصدير Excel</a></Title>
    <Filters defs={[{ key: "course", label: "المادة", value: f.course ?? "", options: cs.map((c) => [c.id, c.name]) }, { key: "term", label: "الفصل", value: f.term ?? "", options: ts.map((t) => [t.id, t.name]) }, { key: "coupon", label: "الكوبون", value: f.coupon ?? "", options: [["none", "بدون كوبون"], ...ks.map((k) => [k.id, k.code] as [string, string])] }]} />
    <div className="grid g3"><Kpi l="العمليات المدفوعة" v={num(paid.length)} s={l.length > paid.length ? `${l.length - paid.length} مستردة` : undefined} /><Kpi l="المجموع بعد الاسترداد" v={sar(paid.reduce((a, x) => a + x.o.total, 0))} /><Kpi l="متوسط نسبة المشاهدة" v={avg.r === null ? "—" : `${Math.round(avg.r * 100)}%`} s="للفيديوهات المدفوعة" /></div>
    {l.length ? <div className="card" style={{ padding: 0, overflow: "hidden" }}><div className="scroll" style={{ maxHeight: 460, overflow: "auto" }} tabIndex={0} role="region" aria-label="جدول المبيعات"><table className="stack"><thead><tr><th>الفاتورة</th><th>الطالب</th><th>المادة</th><th>الفصل</th><th>الكوبون</th><th>التاريخ</th><th className="num">المبلغ</th></tr></thead><tbody>{l.slice(0, 500).map((x) => <tr key={x.o.id} style={x.o.status === "refunded" ? { background: "var(--card2)" } : undefined}><td data-l="الفاتورة"><a href={`/invoice/${x.o.id}`}>{x.o.number}</a></td><td data-l="الطالب">{x.student ?? x.phone ?? x.email ?? "حساب محذوف"}</td><td data-l="المادة"><Bd>{x.course}</Bd></td><td data-l="الفصل" className="sm">{x.term}</td><td data-l="الكوبون"><bdi>{x.coupon ?? "—"}</bdi></td><td data-l="التاريخ" className="sm">{fdate(x.o.paidAt!)}</td><td className="num" data-l="المبلغ">{x.o.status === "refunded" && <span className="chip warn">مستردة</span>} {sar(x.o.total)}</td></tr>)}</tbody></table></div>{l.length > 500 && <p className="mut sm" style={{ padding: 12 }}>نعرض آخر 500 عملية. ملف Excel فيه الكل.</p>}</div> : <Empty>ما فيه مبيعات تطابق الفلاتر.</Empty>}
    <h2 style={{ margin: "8px 0 0" }}>أكثر المقاطع مشاهدة قبل كل اختبار</h2><p className="mut sm" style={{ margin: 0 }}>خلال 14 يومًا قبل الموعد.</p>
    {top.length ? <div className="grid g2" style={{ alignItems: "start" }}>{[...Map.groupBy(top, (x) => `${x.exam} ${x.course}|${x.day}`)].map(([k, v]) => { const mx = Math.max(...v.map((x) => x.viewers)); return <div className="card" key={k}><h3><Bd>{k.split("|")[0]}</Bd> <span className="xs mut">{fdate(v[0].day)}</span></h3>{v.map((x) => <div key={x.title} style={{ marginBottom: 12 }}><div className="row sm"><span style={{ flex: 1 }}><Bd>{x.title}</Bd></span><b>{count(x.viewers, "طالب واحد", "طالبان", "طلاب", "طالبًا")}</b></div><Bar p={Math.round((x.viewers / mx) * 100)} /><div className="xs mut">متوسط المشاهدة {Math.round(x.ratio * 100)}%</div></div>)}</div>; })}</div> : <Empty>تظهر بعد ما تضيف مواعيد الاختبارات ويشاهد الطلاب الدروس.</Empty>}</>;
}
