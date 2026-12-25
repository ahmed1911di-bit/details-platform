import Link from "next/link";
import { and, desc, eq, ilike, isNotNull, isNull, or, sql } from "drizzle-orm";
import { Search } from "@/components/admin/forms";
import { Denied, guard, Title } from "@/components/admin/guard";
import { Bd, Empty, Ic } from "@/components/ui";
import { db, users } from "@/db";
import { ago, count, num, today } from "@/lib/fmt";
export const metadata = { title: "الطلاب" };
const N = 50;
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; flag?: string }>;
}) {
  if (!(await guard("students"))) return <Denied />;
  const sp = await searchParams,
    q = (sp.q ?? "").trim().slice(0, 80),
    page = Math.max(1, Math.floor(+(sp.page ?? 1)) || 1);
  const like = `%${q.replace(/^(\+?966|00966)/, "0").replace(/[\\%_]/g, "\\$&")}%`;
  const w = and(
    eq(users.role, "student"),
    isNull(users.deletedAt),
    q ? or(ilike(users.phone, like), ilike(users.email, like), ilike(users.name, like)) : undefined,
    sp.flag ? isNotNull(users.flagReason) : undefined,
  );
  const [l, [{ n }]] = await Promise.all([
    db
      .select({
        u: users,
        cs: sql<
          string[]
        >`coalesce((select array_agg(c.name order by c.position) from enrollments e join courses c on c.id = e.course_id where e.user_id = users.id and e.revoked_at is null and e.expires_on >= ${today()}), '{}')`,
      })
      .from(users)
      .where(w)
      .orderBy(sql`${users.flagReason} is null`, desc(users.createdAt))
      .limit(N)
      .offset((page - 1) * N),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(users)
      .where(w),
  ]);
  const link = (p: number) =>
    `/admin/students?${new URLSearchParams({ ...(q && { q }), ...(sp.flag && { flag: "1" }), page: String(p) })}`;
  return (
    <>
      <Title t="الطلاب" sub={count(n, "حساب واحد", "حسابان", "حسابات", "حسابًا")}>
        <Link
          className={`btn ${sp.flag ? "soft" : ""}`}
          href={sp.flag ? "/admin/students" : "/admin/students?flag=1"}
        >
          <Ic n="shield" /> المشبوه فقط
        </Link>
      </Title>
      <Search placeholder="ابحث برقم الجوال أو البريد أو الاسم" />
      {l.length ? (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <table className="stack">
            <thead>
              <tr>
                <th>الطالب</th>
                <th>الجوال أو البريد</th>
                <th>المواد</th>
                <th>آخر ظهور</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {l.map(({ u, cs }) => (
                <tr key={u.id} style={u.flagReason ? { background: "var(--badb)" } : undefined}>
                  <td data-l="الطالب">
                    <b>{u.name ?? "بدون اسم"}</b>{" "}
                    {u.flagReason && (
                      <span className="chip bad">
                        <Ic n="shield" /> مشبوه
                      </span>
                    )}
                    {u.suspendedAt && <span className="chip bad">موقوف</span>}
                  </td>
                  <td data-l="التواصل">
                    <bdi dir="ltr" className="sm">
                      {u.phone ?? u.email}
                    </bdi>
                  </td>
                  <td data-l="المواد">
                    {cs.length
                      ? cs.map((c) => (
                          <span className="chip" key={c} style={{ marginInlineEnd: 4 }}>
                            <Bd>{c}</Bd>
                          </span>
                        ))
                      : "—"}
                  </td>
                  <td data-l="آخر ظهور" className="sm">
                    {u.lastSeenAt ? ago(u.lastSeenAt) : "—"}
                  </td>
                  <td>
                    <Link className="btn" href={`/admin/students/${u.id}`}>
                      التفاصيل
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>{q || sp.flag ? "ما لقينا طلابًا بهذا البحث." : "ما سجّل أحد للحين."}</Empty>
      )}
      {n > N && (
        <div className="row" style={{ justifyContent: "center" }}>
          {page > 1 && (
            <Link className="btn" href={link(page - 1)}>
              السابق
            </Link>
          )}
          <span className="sm mut">
            صفحة {page} من {Math.ceil(n / N)}
          </span>
          {page * N < n && (
            <Link className="btn" href={link(page + 1)}>
              التالي
            </Link>
          )}
        </div>
      )}
    </>
  );
}
