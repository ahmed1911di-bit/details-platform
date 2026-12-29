import { PageTop } from "@/components/pagetop";
import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { AccountForms, LogoutButton, DeleteAccount, PushToggle } from "@/components/account";
import { DeviceCard } from "@/components/device";
import { Bd, NeedLogin } from "@/components/ui";
import { courses, db, devices, orders, passwords } from "@/db";
import { currentUser, MAX_DEVICES } from "@/lib/auth";
import { fdate, sar } from "@/lib/fmt";
export const metadata: Metadata = { title: "حسابي", robots: { index: false } };
export default async function Account() {
  const u = await currentUser();
  if (!u) return <NeedLogin next="/account" />;
  const [bills, dev, [pw]] = await Promise.all([
    db
      .select({ o: orders, c: courses.name })
      .from(orders)
      .innerJoin(courses, eq(courses.id, orders.courseId))
      .where(and(eq(orders.userId, u.id), inArray(orders.status, ["paid", "refunded"])))
      .orderBy(desc(orders.paidAt)),
    db
      .select({
        d: devices,
        live: sql<boolean>`exists(select 1 from sessions s where s.device_id = ${devices.id} and s.expires_at > now())`,
      })
      .from(devices)
      .where(and(eq(devices.userId, u.id), isNull(devices.revokedAt)))
      .orderBy(desc(devices.lastSeenAt)),
    db.select({ id: passwords.userId }).from(passwords).where(eq(passwords.userId, u.id)),
  ]);
  const student = u.role === "student";
  return (
    <>
      <PageTop art="user" title="حسابي">
        <div style={{ marginTop: 14 }}>
          <LogoutButton />
        </div>
      </PageTop>
      <section className="band">
        <div className="wrap stackg" style={{ maxWidth: 900 }}>
          <div className="card row" style={{ flexWrap: "nowrap", gap: 14 }}>
            <span className="ava" style={{ width: 60, height: 60, fontSize: 26 }}>
              {(u.name || "؟").slice(0, 1)}
            </span>
            <div style={{ minWidth: 0 }}>
              <b style={{ fontSize: 20, display: "block" }}>
                <Bd>{u.name || "بدون اسم"}</Bd>
              </b>
              <div className="sm mut">
                {u.role === "admin" ? "مدير المنصة" : u.role === "assistant" ? "مساعد" : "طالب"} · عضو من{" "}
                {fdate(u.createdAt)}
              </div>
            </div>
          </div>
          <AccountForms
            name={u.name ?? ""}
            phone={u.phone}
            email={u.email}
            prefs={{ content: u.notifyContent, ann: u.notifyAnn }}
            student={student}
            hasPass={!!pw}
          >
            <PushToggle vapid={process.env.VAPID_PUBLIC_KEY ?? ""} />
          </AccountForms>
          {student && (
            <div className="card">
              <h2 style={{ fontSize: 18 }}>الفواتير</h2>
              {bills.length ? (
                <table className="stack">
                  <thead>
                    <tr>
                      <th>رقم الفاتورة</th>
                      <th>المادة</th>
                      <th>التاريخ</th>
                      <th className="num">المبلغ</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {bills.map(({ o, c }) => (
                      <tr key={o.id}>
                        <td data-l="رقم الفاتورة">
                          {o.number}
                          {o.status === "refunded" && (
                            <>
                              {" "}
                              <span className="chip warn">مستردة</span>
                            </>
                          )}
                        </td>
                        <td data-l="المادة">
                          <Bd>{c}</Bd>
                        </td>
                        <td data-l="التاريخ">{fdate(o.paidAt!)}</td>
                        <td className="num" data-l="المبلغ">
                          {sar(o.total)}
                        </td>
                        <td>
                          <Link className="btn" href={`/invoice/${o.id}`}>
                            عرض الفاتورة
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="mut sm" style={{ margin: 0 }}>
                  ما عندك فواتير للحين.
                </p>
              )}
            </div>
          )}
          <div className="card">
            <h2 style={{ fontSize: 18 }}>
              الأجهزة المسجلة{" "}
              <span className="chip">
                {dev.length} من {MAX_DEVICES}
              </span>
            </h2>
            <p className="sm mut">الحد الأقصى جهازان. الدخول من جهاز ثالث يطلّع أقدم جهاز، وننبهك قبلها.</p>
            {dev.map(({ d, live }) => (
              <DeviceCard
                key={d.id}
                d={{
                  id: d.id,
                  name: d.name,
                  ua: d.ua,
                  city: d.city,
                  first: d.createdAt.toISOString(),
                  last: d.lastSeenAt.toISOString(),
                  live,
                  cur: d.id === u.deviceId,
                }}
              />
            ))}
          </div>
          {student && <DeleteAccount />}
        </div>
      </section>
    </>
  );
}
