import Link from "next/link";
import { and, asc, desc, gte, isNotNull, lte, sql } from "drizzle-orm";
import { guard, Kpi, Title } from "@/components/admin/guard";
import { Bd, Ic } from "@/components/ui";
import type { IconName } from "@/components/icons";
import { auditLog, db, examDates, users } from "@/db";
import { adminNav } from "@/lib/admin-nav";
import { allCourses, currentTerm, publicTree, stats } from "@/lib/content";
import { env } from "@/lib/env";
import { addDays, examLeft, examWhen, fdatetime, num, sar, today } from "@/lib/fmt";
import { can, type Perm } from "@/lib/perms";
import { getSettings } from "@/lib/settings";

export default async function Home() {
  const u = (await guard("home"))!,
    money = can(u, "sales"),
    day = today();
  const cs = await allCourses(),
    all = (await Promise.all(cs.map(publicTree))).map(stats);
  const [[k], months, flagged, log, term, st] = await Promise.all([
    db.execute<{ active: number; views: number }>(
      sql`select (select count(*)::int from users where role = 'student' and last_seen_at > now() - interval '7 days') as active, (select count(*)::int from watch_days where day = ${day}) as views`,
    ),
    money
      ? db.execute<{ m: string; v: number }>(
          sql`select to_char(g, 'YYYY-MM') as m, coalesce((select sum(total)
            from orders o
            where o.status = 'paid' and to_char(o.paid_at at time zone 'Asia/Riyadh', 'YYYY-MM') = to_char(g, 'YYYY-MM')), 0)::int as v
            from generate_series(date_trunc('month', ${day}::date) - interval '5 months', date_trunc('month', ${day}::date), interval '1 month') g
            order by 1`,
        )
      : [],
    can(u, "students")
      ? db
          .select({
            id: users.id,
            name: users.name,
            phone: users.phone,
            email: users.email,
            why: users.flagReason,
          })
          .from(users)
          .where(isNotNull(users.flagReason))
          .limit(8)
      : [],
    can(u, "log") ? db.select().from(auditLog).orderBy(desc(auditLog.id)).limit(6) : [],
    currentTerm(),
    getSettings(),
  ]);
  const max = Math.max(1, ...months.map((m) => m.v)),
    soon = can(u, "plans")
      ? await db
          .select()
          .from(examDates)
          .where(and(gte(examDates.day, day), lte(examDates.day, addDays(day, 21))))
          .orderBy(asc(examDates.day))
          .limit(4)
      : [];
  const [w] = await db.execute<{
    groups: number;
    coming: number;
    signups: number;
    todaySum: number;
    todayN: number;
  }>(
    sql`select (select count(distinct g.id)::int
      from groups g
      join orders o on o.group_id = g.id and o.status = 'paid'
      where g.activated_at is null) as groups, (select count(*)::int
      from items
      where status = 'draft') as coming, (select count(*)::int
      from users
      where role = 'student' and created_at > now() - interval '7 days') as signups, (select coalesce(sum(total), 0)::int
      from orders
      where status = 'paid' and (paid_at at time zone 'Asia/Riyadh')::date = ${day}::date) as "todaySum", (select count(*)::int
      from orders
      where status = 'paid' and (paid_at at time zone 'Asia/Riyadh')::date = ${day}::date) as "todayN"`,
  );
  const nav = (await adminNav()) ?? [],
    waits = nav
      .filter((x) => x.open > 0)
      .map((x) => ({
        href: `/admin/${x.key}`,
        icon: x.icon,
        label:
          x.key === "questions"
            ? "أسئلة طلاب بدون جواب"
            : x.key === "inbox"
              ? "رسائل من «تواصل» بدون رد"
              : "إجابات تنتظر تصحيحك",
        n: x.open,
      }));
  if (can(u, "groups") && w.groups)
    waits.push({ href: "/admin/groups", icon: "users", label: "مجموعات تنتظر اكتمال العدد", n: w.groups });
  const quick = (
    [
      ["content", "/admin/content", "layers", "المواد والدروس"],
      ["quizzes", "/admin/quizzes", "quiz", "اختبار جديد"],
      ["announcements", "/admin/announcements", "mega", "إعلان"],
      ["coupons", "/admin/coupons", "star", "كوبون"],
      ["students", "/admin/students", "users", "بحث عن طالب"],
      ["reports", "/admin/reports", "chart", "التقارير"],
    ] as [Perm, string, IconName, string][]
  ).filter(([p]) => can(u, p));
  const items = all.reduce((a, s) => a + s.items, 0);
  const setup =
      u.role !== "admin"
        ? []
        : ([
            [!!term, "عرّف الفصل الدراسي الحالي عشان ينفتح الشراء", "/admin/terms"],
            [!!st.site.teacher, "اكتب اسمك ونبذة «من أنا»", "/admin/settings"],
            [!!(st.site.whatsapp || st.site.email), "أضف حسابات التواصل الحقيقية", "/admin/settings?t=me"],
            [!!st.site.introMediaId, "ارفع المقطع التعريفي للصفحة الرئيسية", "/admin/settings?t=home"],
            [!!(st.site.askWhatsapp || st.site.whatsapp), "أضف رقم واتساب أسئلة الطلاب", "/admin/settings"],
            [items > 4, "ارفع المحتوى وانشره", "/admin/content"],
            [st.legal.approved, "راجع النصوص القانونية واعتمدها", "/admin/settings?t=legal"],
            [cs.every((c) => c.groupUrl && c.alertsUrl), "أضف روابط قروبات كل مادة", "/admin/content"],
            [env.payment() === "moyasar", "ربط بوابة الدفع الحقيقية (شغل المبرمج)", ""],
            [env.sms() === "taqnyat", "ربط رسائل الجوال (شغل المبرمج)", ""],
          ] as [boolean, string, string][]),
    left = setup.filter((x) => !x[0]);
  return (
    <>
      <Title t={`أهلًا ${u.name ?? ""}`.trim()} />
      <nav className="qk" aria-label="اختصارات">
        {quick.map(([k, h, i, l]) => (
          <Link key={k} href={h}>
            <Ic n={i} />
            <span>{l}</span>
          </Link>
        ))}
      </nav>
      {
        <div className="grid g2" style={{ alignItems: "start" }}>
          <div className="card">
            <h2 style={{ fontSize: 18 }}>ينتظرك</h2>
            {!waits.length && (
              <p className="mut sm" style={{ margin: 0 }}>
                <Ic n="check" c="donec" /> ما فيه شيء ينتظرك الحين.
              </p>
            )}
            {waits.map((x) => (
              <Link className="uline lnk" key={x.href} href={x.href}>
                <Ic n={x.icon} />
                <span style={{ flex: 1 }}>{x.label}</span>
                <span className="badge">{x.n}</span>
                <Ic n="next" />
              </Link>
            ))}
          </div>
          {soon.length > 0 && (
            <div className="card">
              <h2 style={{ fontSize: 18 }}>اختبارات قريبة</h2>
              {soon.map((e) => (
                <div className="uline" key={e.id}>
                  <Ic n="cal" />
                  <span style={{ flex: 1 }}>
                    <b>
                      <Bd>{e.name}</Bd>
                    </b>{" "}
                    <Bd>{cs.find((c) => c.id === e.courseId)?.name ?? ""}</Bd>
                    <span className="xs mut" style={{ display: "block" }}>
                      {examWhen(e.day, e.time)}
                    </span>
                  </span>
                  <span className="chip warn">{examLeft(e.day, e.time)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      }
      <div className="grid g4">
        {money ? (
          <Kpi
            l="مبيعات الشهر"
            v={sar(months.at(-1)?.v ?? 0)}
            s={`اليوم ${sar(w.todaySum)}${months.at(-2)?.v ? `، والشهر اللي قبله ${sar(months.at(-2)!.v)}` : ""}`}
          />
        ) : (
          <Kpi l="مبيعات الشهر" v={<Ic n="lock" />} s="للمدير فقط" />
        )}
        <Kpi
          l="الطلاب النشطون"
          v={num(k.active)}
          s={`آخر 7 أيام${w.signups ? `، وسجّل ${w.signups} جديد` : ""}`}
        />
        <Kpi l="مشاهدات اليوم" v={num(k.views)} s="كل طالب فتح درسًا اليوم" />
        <Kpi
          l="العناصر المنشورة"
          v={num(items)}
          s={`${all.reduce((a, s) => a + s.soon, 0)} قريبًا${w.coming ? `، ${w.coming} مسودة` : ""}`}
        />
      </div>
      {left.length > 0 && (
        <details className="card setup">
          <summary>
            <b>باقي على الإطلاق</b>
            <span className="chip warn">
              خلص {setup.length - left.length} من {setup.length}
            </span>
            <span className="sp" />
            <span className="chev">
              <Ic n="chev" />
            </span>
          </summary>
          {left.map(([, l, h]) => (
            <div className="uline" key={l}>
              <Ic n="circ" c="mut" />
              <span style={{ flex: 1 }}>{l}</span>
              {h && (
                <Link className="btn" href={h}>
                  افتح
                </Link>
              )}
            </div>
          ))}
        </details>
      )}
      {money && (
        <div className="card">
          <div className="row">
            <h2 style={{ fontSize: 18, margin: 0 }}>المبيعات الشهرية</h2>
            <span className="sp" />
            <Link className="btn s" href="/admin/reports?t=sales">
              التفاصيل
            </Link>
          </div>
          {months.some((m) => m.v) ? (
            <div
              className="bars"
              role="img"
              aria-label={`المبيعات: ${months.map((m) => `${m.m}: ${m.v / 100}`).join("، ")}`}
            >
              {months.map((m) => (
                <div className="b" key={m.m}>
                  <em>{num(Math.round(m.v / 100))}</em>
                  <i style={{ height: `${(m.v / max) * 78}%` }} />
                  <span>
                    {new Date(`${m.m}-15`).toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", {
                      month: "long",
                    })}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mut" style={{ margin: "10px 0 0" }}>
              ما فيه مبيعات للحين.
            </p>
          )}
        </div>
      )}
      <div className="grid g2" style={{ alignItems: "start" }}>
        {can(u, "students") && (
          <div className="card">
            <h2 style={{ fontSize: 18 }}>أنماط مشبوهة</h2>
            {flagged.map((s) => (
              <Link
                className="alert bad"
                key={s.id}
                href={`/admin/students/${s.id}`}
                style={{ marginBottom: 8 }}
              >
                <Ic n="shield" />
                <span>
                  <b>{s.name ?? s.phone ?? s.email}</b>: {s.why}
                </span>
              </Link>
            ))}
            {!flagged.length && (
              <p className="mut sm" style={{ margin: 0 }}>
                ما فيه تنبيهات.
              </p>
            )}
          </div>
        )}
        {can(u, "log") && (
          <div className="card">
            <h2 style={{ fontSize: 18 }}>آخر العمليات</h2>
            {log.map((l) => (
              <div className="uline sm" key={l.id}>
                <div>
                  <b>{l.actorName}</b> {l.action}
                  {l.target && (
                    <>
                      : <Bd>{l.target}</Bd>
                    </>
                  )}
                  <div className="xs mut">{fdatetime(l.createdAt)}</div>
                </div>
              </div>
            ))}
            {!log.length && (
              <p className="mut sm" style={{ margin: 0 }}>
                ما فيه عمليات للحين.
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );
}
