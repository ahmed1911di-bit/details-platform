import Link from "next/link";
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Do, GrantForm } from "@/components/admin/forms";
import { Denied, guard } from "@/components/admin/guard";
import { DeviceCard } from "@/components/device";
import { Bar, Bd, Ic } from "@/components/ui";
import { courses, db, devices, enrollments, loginEvents, orders, users } from "@/db";
import { completed, currentTerm, percent, publicTree } from "@/lib/content";
import { can } from "@/lib/perms";
import { addDays, fdate, fdatetime, sar, today } from "@/lib/fmt";
export const metadata = { title: "بيانات الطالب" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const me = await guard("students");
  if (!me) return <Denied />;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [u] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, id), eq(users.role, "student"), isNull(users.deletedAt)));
  if (!u) notFound();
  const [enr, dev, gone, bills, logs, done, cs, term] = await Promise.all([
    db
      .select()
      .from(enrollments)
      .where(and(eq(enrollments.userId, id), isNull(enrollments.revokedAt))),
    db
      .select({
        d: devices,
        live: sql<boolean>`exists(select 1 from sessions s where s.device_id = ${devices.id} and s.expires_at > now())`,
      })
      .from(devices)
      .where(and(eq(devices.userId, id), isNull(devices.revokedAt)))
      .orderBy(desc(devices.lastSeenAt)),
    db
      .select()
      .from(devices)
      .where(and(eq(devices.userId, id), isNotNull(devices.revokedAt)))
      .orderBy(desc(devices.revokedAt))
      .limit(10),
    // الفواتير للمدير، أو اللي عنده صلاحية المبيعات
    can(me, "sales")
      ? db
          .select({ o: orders, c: courses.name })
          .from(orders)
          .innerJoin(courses, eq(courses.id, orders.courseId))
          .where(and(eq(orders.userId, id), inArray(orders.status, ["paid", "refunded"])))
          .orderBy(desc(orders.paidAt))
      : [],
    db
      .select({ at: loginEvents.createdAt, city: loginEvents.city, dev: devices.name })
      .from(loginEvents)
      .leftJoin(devices, eq(devices.id, loginEvents.deviceId))
      .where(eq(loginEvents.userId, id))
      .orderBy(desc(loginEvents.createdAt))
      .limit(12),
    completed(id),
    db.select().from(courses),
    currentTerm(),
  ]);
  const mine = await Promise.all(
    enr.map(async (e) => {
      const c = cs.find((x) => x.id === e.courseId)!;
      return { e, c, p: percent((await publicTree(c)).items, done), on: e.expiresOn >= today() };
    }),
  );
  const name = u.name ?? u.phone ?? u.email ?? "";
  return (
    <>
      <nav className="crumbs">
        <Link href="/admin/students">الطلاب</Link>
      </nav>
      <div className="row">
        <span className="av" style={{ width: 52, height: 52, fontSize: 20 }}>
          {name[0]}
        </span>
        <div style={{ flex: "1 1 180px", minWidth: 0, overflowWrap: "anywhere" }}>
          <h1>{u.name ?? "بدون اسم"}</h1>
          <div className="sm mut">
            {[u.phone, u.email].filter(Boolean).map((x) => (
              <bdi dir="ltr" key={x} style={{ display: "block" }}>
                {x}
              </bdi>
            ))}{" "}
            سجّل {fdate(u.createdAt)}
          </div>
        </div>
        <span className={`chip ${u.suspendedAt ? "bad" : "ok"}`}>{u.suspendedAt ? "موقوف" : "نشط"}</span>
      </div>
      {u.flagReason && (
        <div className="alert bad">
          <Ic n="shield" />
          <span style={{ flex: "1 1 200px" }}>
            <b>نمط مشبوه:</b> {u.flagReason}
          </span>
          <Do name="clearFlag" input={{ userId: id }} ok="انشال التنبيه">
            تجاهل التنبيه
          </Do>
        </div>
      )}
      <div className="grid g2" style={{ alignItems: "start" }}>
        <div className="card">
          <h2 style={{ fontSize: 18 }}>المواد والتقدّم</h2>
          {mine.map(({ e, c, p, on }) => (
            <div className="uline" key={e.id}>
              <div style={{ flex: "1 1 180px" }}>
                <div className="row sm">
                  <b>
                    <Bd>{c.name}</Bd>
                  </b>
                  <span className="sp" />
                  {p}%
                </div>
                <Bar p={p} />
                <div className="xs mut">
                  {on ? `حتى ${fdate(e.expiresOn)}` : `انتهت ${fdate(e.expiresOn)}`}
                  {e.source === "grant" && " · منحة"}
                </div>
              </div>
              {on && (
                <Do
                  name="revoke"
                  input={{ userId: id, courseId: c.id }}
                  ok="انسحبت الصلاحية"
                  cls="btn danger"
                  confirm={{
                    t: "سحب الصلاحية",
                    m: `تنقفل ${c.name} على ${name}. هذا ما يرجع المبلغ؛ الاسترداد من صفحة الاستردادات.`,
                  }}
                >
                  سحب
                </Do>
              )}
            </div>
          ))}
          {!mine.length && <p className="mut sm">ما عنده مواد.</p>}
          {bills.length > 0 && (
            <div style={{ margin: "16px 0" }}>
              <h3 style={{ margin: "0 0 4px" }}>فواتيره</h3>
              {bills.map((y) => (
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
                  <Ic n="next" />
                </Link>
              ))}
            </div>
          )}
          <GrantForm
            userId={id}
            courses={cs.filter((c) => !c.hidden).map((c) => ({ id: c.id, name: c.name }))}
            until={term?.endsOn ?? addDays(today(), 90)}
          />
        </div>
        <div className="card">
          <h2 style={{ fontSize: 18 }}>الأجهزة</h2>
          {dev.map(({ d, live }) => (
            <DeviceCard
              key={d.id}
              userId={id}
              d={{
                id: d.id,
                name: d.name,
                ua: d.ua,
                city: d.city,
                first: d.createdAt.toISOString(),
                last: d.lastSeenAt.toISOString(),
                live,
              }}
            />
          ))}
          {!dev.length && <p className="mut sm">ما فيه أجهزة مسجلة.</p>}
          <div className="row" style={{ marginTop: 12 }}>
            <Do
              name="logoutAll"
              input={{ userId: id }}
              ok="طلّعنا الطالب من كل الأجهزة"
              confirm={{ t: "تسجيل الخروج من كل الأجهزة", m: "يحتاج الطالب يسجل دخوله من جديد." }}
            >
              <Ic n="logout" /> خروج من كل الأجهزة
            </Do>
            <Do
              name="suspend"
              input={{ userId: id, on: !u.suspendedAt }}
              ok={u.suspendedAt ? "رجع الحساب" : "توقف الحساب"}
              cls="btn danger"
              confirm={
                u.suspendedAt
                  ? undefined
                  : { t: "إيقاف الحساب", m: "يطلع الطالب من كل الأجهزة وما يقدر يدخل لين تلغي الإيقاف." }
              }
            >
              {u.suspendedAt ? "إلغاء الإيقاف" : "إيقاف الحساب"}
            </Do>
          </div>
          {gone.length > 0 && (
            <details style={{ marginTop: 14 }}>
              <summary className="sumx">
                <span>أجهزة طلعت من الحساب ({gone.length})</span>
                <Ic n="chev" />
              </summary>
              {gone.map((d) => (
                <div className="uline xs" key={d.id}>
                  <bdi style={{ flex: 1 }}>{d.name}</bdi>
                  <span className="mut">
                    من {fdate(d.createdAt)} لين {fdate(d.revokedAt!)}
                  </span>
                </div>
              ))}
            </details>
          )}
          {logs.length > 0 && (
            <details style={{ marginTop: 14 }}>
              <summary className="sumx">
                <span>آخر عمليات الدخول</span>
                <Ic n="chev" />
              </summary>
              {logs.map((l, i) => (
                <div className="uline xs" key={i}>
                  <span style={{ flex: 1 }}>{fdatetime(l.at)}</span>
                  <bdi>{l.dev}</bdi>
                  <span className="mut">{l.city}</span>
                </div>
              ))}
            </details>
          )}
        </div>
      </div>
    </>
  );
}
