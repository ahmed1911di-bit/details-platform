import { desc } from "drizzle-orm";
import { ExtendAll, ExtendOne, Pop, TermEdit, TermForm } from "@/components/admin/forms";
import { Denied, guard, Title } from "@/components/admin/guard";
import { Empty } from "@/components/ui";
import { db, terms } from "@/db";
import { coursesWithHidden, currentTerm } from "@/lib/content";
import { fdate, today } from "@/lib/fmt";
export const metadata = { title: "الفصول الدراسية" };
export default async function Page() {
  if (!(await guard("terms"))) return <Denied />;
  const [l, cs, cur] = await Promise.all([
      db.select().from(terms).orderBy(desc(terms.startsOn)),
      coursesWithHidden(),
      currentTerm(),
    ]),
    c = cs.map((x) => ({ id: x.id, name: x.name }));
  return (
    <>
      <Title t="الفصول الدراسية" sub="صلاحية أي شراء جديد تنتهي بنهاية الفصل الحالي.">
        <Pop label="فصل جديد" title="فصل جديد">
          <TermForm />
        </Pop>
      </Title>
      {l.length ? (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <table className="stack">
            <thead>
              <tr>
                <th>الفصل</th>
                <th>البداية</th>
                <th>النهاية</th>
                <th>الحالة</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {l.map((t) => (
                <tr key={t.id}>
                  <td data-l="الفصل">
                    <b>{t.name}</b>
                  </td>
                  <td data-l="البداية">{fdate(t.startsOn)}</td>
                  <td data-l="النهاية">{fdate(t.endsOn)}</td>
                  <td data-l="الحالة">
                    {t.id === cur?.id ? (
                      <span className="chip ok">الشراء الحين عليه</span>
                    ) : t.endsOn < today() ? (
                      <span className="chip">منتهي</span>
                    ) : (
                      <span className="chip warn">قادم</span>
                    )}
                  </td>
                  <td>
                    <TermEdit t={t} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>عرّف الفصل الحالي عشان ينفتح الشراء للطلاب.</Empty>
      )}
      <div className="grid g2" style={{ alignItems: "start" }}>
        <ExtendAll courses={c} />
        <ExtendOne courses={c} />
      </div>
    </>
  );
}
