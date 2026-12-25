import Link from "next/link";
import { desc, ilike, or, sql } from "drizzle-orm";
import { Search } from "@/components/admin/forms";
import { Denied, guard, Title } from "@/components/admin/guard";
import { Bd, Empty } from "@/components/ui";
import { auditLog, db } from "@/db";
import { fdatetime } from "@/lib/fmt";
export const metadata = { title: "سجل العمليات" };
const N = 100;
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  if (!(await guard("log"))) return <Denied />;
  const sp = await searchParams,
    q = (sp.q ?? "").trim().slice(0, 80),
    page = Math.max(1, Math.floor(+(sp.page ?? 1)) || 1),
    like = `%${q.replace(/[\\%_]/g, "\\$&")}%`,
    w = q
      ? or(ilike(auditLog.actorName, like), ilike(auditLog.action, like), ilike(auditLog.target, like))
      : undefined;
  const [l, [{ n }]] = await Promise.all([
    db
      .select()
      .from(auditLog)
      .where(w)
      .orderBy(desc(auditLog.id))
      .limit(N)
      .offset((page - 1) * N),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(auditLog)
      .where(w),
  ]);
  return (
    <>
      <Title t="سجل العمليات" sub="السجل للقراءة فقط. ما ينحذف ولا يتعدّل حتى من قاعدة البيانات." />
      <Search placeholder="ابحث بالاسم أو العملية" />
      {l.length ? (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <table className="stack">
            <thead>
              <tr>
                <th>التاريخ</th>
                <th>المستخدم</th>
                <th>العملية</th>
                <th>التفاصيل</th>
              </tr>
            </thead>
            <tbody>
              {l.map((x) => (
                <tr key={x.id}>
                  <td data-l="التاريخ" className="sm">
                    {fdatetime(x.createdAt)}
                  </td>
                  <td data-l="المستخدم">{x.actorName}</td>
                  <td data-l="العملية">{x.action}</td>
                  <td data-l="التفاصيل">
                    <Bd>{x.target || "—"}</Bd>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>ما فيه عمليات.</Empty>
      )}
      {n > N && (
        <div className="row" style={{ justifyContent: "center" }}>
          {page > 1 && (
            <Link className="btn" href={`?${new URLSearchParams({ q, page: String(page - 1) })}`}>
              الأحدث
            </Link>
          )}
          <span className="sm mut">
            {page} من {Math.ceil(n / N)}
          </span>
          {page * N < n && (
            <Link className="btn" href={`?${new URLSearchParams({ q, page: String(page + 1) })}`}>
              الأقدم
            </Link>
          )}
        </div>
      )}
    </>
  );
}
