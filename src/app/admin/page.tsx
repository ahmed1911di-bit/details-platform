import Link from "next/link";
import { desc, isNotNull, sql } from "drizzle-orm";
import { guard, Kpi, Title } from "@/components/admin/guard";
import { Bd, Ic } from "@/components/ui";
import { auditLog, db, users } from "@/db";
import { allCourses, currentTerm, publicTree, stats } from "@/lib/content";
import { env } from "@/lib/env";
import { fdatetime, num, sar, today } from "@/lib/fmt";
import { can } from "@/lib/perms";
import { getSettings } from "@/lib/settings";

export default async function Home() {
  const u = (await guard("home"))!, money = can(u, "sales"), day = today();
  const cs = await allCourses(), all = (await Promise.all(cs.map(publicTree))).map(stats);
  const [[k], months, flagged, log, term, st] = await Promise.all([
    db.execute<{ active: number; views: number }>(sql`select (select count(*)::int from users where role = 'student' and last_seen_at > now() - interval '7 days') as active, (select count(*)::int from watch_days where day = ${day}) as views`),
    money ? db.execute<{ m: string; v: number }>(sql`select to_char(g, 'YYYY-MM') as m, coalesce((select sum(total) from orders o where o.status = 'paid' and to_char(o.paid_at at time zone 'Asia/Riyadh', 'YYYY-MM') = to_char(g, 'YYYY-MM')), 0)::int as v from generate_series(date_trunc('month', ${day}::date) - interval '5 months', date_trunc('month', ${day}::date), interval '1 month') g order by 1`) : [],
    can(u, "students") ? db.select({ id: users.id, name: users.name, phone: users.phone, email: users.email, why: users.flagReason }).from(users).where(isNotNull(users.flagReason)).limit(8) : [],
    can(u, "log") ? db.select().from(auditLog).orderBy(desc(auditLog.id)).limit(6) : [],
    currentTerm(), getSettings(),
  ]);
  const max = Math.max(1, ...months.map((m) => m.v)), items = all.reduce((a, s) => a + s.items, 0);
  const setup = u.role !== "admin" ? [] : ([
    [!!term, "عرّف الفصل الدراسي الحالي عشان ينفتح الشراء", "/admin/terms"], [!!st.site.teacher, "اكتب اسمك ونبذة «من أنا»", "/admin/settings"], [!!(st.site.whatsapp || st.site.email), "أضف حسابات التواصل الحقيقية", "/admin/settings"],
    [!!st.site.introMediaId, "ارفع المقطع التعريفي للصفحة الرئيسية", "/admin/settings"], [!!(st.site.askWhatsapp || st.site.whatsapp), "أضف رقم واتساب أسئلة الطلاب", "/admin/settings"],
    [items > 4, "ارفع المحتوى وانشره", "/admin/content"], [st.legal.approved, "راجع النصوص القانونية واعتمدها", "/admin/settings#legal"], [cs.every((c) => c.groupUrl), "أضف رابط قروب كل مادة", "/admin/settings"],
    [env.payment() === "moyasar", "اربط بوابة الدفع الحقيقية (متغيرات البيئة)", ""], [env.sms() === "taqnyat", "اربط مزوّد رسائل الجوال (متغيرات البيئة)", ""],
  ] as [boolean, string, string][]).filter((x) => !x[0]);
  return (
    <><Title t="لوحة التحكم" />
      {setup.length > 0 && <div className="card"><h2 style={{ fontSize: 18 }}>باقي على الإطلاق</h2>{setup.map(([, l, h]) => <div className="uline" key={l}><Ic n="circ" c="mut" /><span style={{ flex: 1 }}>{l}</span>{h && <Link className="btn" href={h}>افتح</Link>}</div>)}</div>}
      <div className="grid g4">{money ? <Kpi l="مبيعات الشهر" v={sar(months.at(-1)?.v ?? 0)} s="المدفوع غير المسترد" /> : <Kpi l="مبيعات الشهر" v={<Ic n="lock" />} s="للمدير فقط" />}<Kpi l="الطلاب النشطون" v={num(k.active)} s="آخر 7 أيام" /><Kpi l="مشاهدات اليوم" v={num(k.views)} s="طالب × درس" /><Kpi l="العناصر المنشورة" v={num(items)} s={`${all.reduce((a, s) => a + s.soon, 0)} قريبًا`} /></div>
      {money && <div className="card"><div className="row"><h2 style={{ fontSize: 18, margin: 0 }}>المبيعات الشهرية</h2><span className="sp" /><span className="xs mut">ر.س</span></div>{months.some((m) => m.v) ? <div className="bars" role="img" aria-label={`المبيعات: ${months.map((m) => `${m.m}: ${m.v / 100}`).join("، ")}`}>{months.map((m) => <div className="b" key={m.m}><em>{num(Math.round(m.v / 100))}</em><i style={{ height: `${(m.v / max) * 78}%` }} /><span>{new Date(`${m.m}-15`).toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { month: "long" })}</span></div>)}</div> : <p className="mut" style={{ margin: "10px 0 0" }}>ما فيه مبيعات للحين.</p>}</div>}
      <div className="grid g2" style={{ alignItems: "start" }}>
        {can(u, "students") && <div className="card"><h2 style={{ fontSize: 18 }}>أنماط مشبوهة</h2>{flagged.map((s) => <Link className="alert bad" key={s.id} href={`/admin/students/${s.id}`} style={{ marginBottom: 8 }}><Ic n="shield" /><span><b>{s.name ?? s.phone ?? s.email}</b>: {s.why}</span></Link>)}{!flagged.length && <p className="mut sm" style={{ margin: 0 }}>ما فيه تنبيهات.</p>}</div>}
        {can(u, "log") && <div className="card"><h2 style={{ fontSize: 18 }}>آخر العمليات</h2>{log.map((l) => <div className="uline sm" key={l.id}><div><b>{l.actorName}</b> {l.action}{l.target && <>: <Bd>{l.target}</Bd></>}<div className="xs mut">{fdatetime(l.createdAt)}</div></div></div>)}{!log.length && <p className="mut sm" style={{ margin: 0 }}>ما فيه عمليات للحين.</p>}</div>}
      </div></>
  );
}
