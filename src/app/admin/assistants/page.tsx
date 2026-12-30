import { asc, eq } from "drizzle-orm";
import { AssistantForm, Do, PermsForm, Pop } from "@/components/admin/forms";
import { Denied, guard, Title } from "@/components/admin/guard";
import { Empty } from "@/components/ui";
import { db, staffPermissions, users } from "@/db";
import { ASSIGNABLE, DEFAULT_PERMS } from "@/lib/perms";
export const metadata = { title: "المساعدون" };
export default async function Page() {
  if (!(await guard("assistants"))) return <Denied />;
  const [l, ps] = await Promise.all([
      db.select().from(users).where(eq(users.role, "assistant")).orderBy(asc(users.createdAt)),
      db.select().from(staffPermissions),
    ]),
    list = ASSIGNABLE.map((p) => ({ key: p.key, label: p.label }));
  return (
    <>
      <Title
        t="المساعدون"
        sub="المبيعات والكوبونات والاستردادات والمساعدون والإعدادات للمدير فقط، وما تنعطى للمساعد."
      >
        <Pop label="إضافة مساعد" title="مساعد جديد">
          <AssistantForm list={list} def={DEFAULT_PERMS} />
        </Pop>
      </Title>
      {l.map((a) => (
        <div className="card" key={a.id}>
          <div className="row" style={{ marginBottom: 8 }}>
            <span className="av">{a.name?.[0]}</span>
            <div style={{ flex: 1 }}>
              <b>{a.name}</b>
              <div className="xs mut">
                <bdi dir="ltr">{a.email ?? a.phone}</bdi>
              </div>
            </div>
            <Do
              name="assistantRemove"
              input={{ userId: a.id }}
              ok="انشال المساعد"
              cls="btn danger"
              confirm={{
                t: "إزالة المساعد",
                m: `يطلع ${a.name || "المساعد"} من لوحة التحكم فورًا ويصير حسابه حساب طالب.`,
              }}
            >
              إزالة
            </Do>
          </div>
          <details className="more">
            <summary>صلاحياته ({ps.filter((p) => p.userId === a.id).length})</summary>
            <PermsForm
              userId={a.id}
              list={list}
              on={ps.filter((p) => p.userId === a.id).map((p) => p.perm)}
            />
          </details>
        </div>
      ))}
      {!l.length && <Empty>ما فيه مساعدون للحين. اضغط «إضافة مساعد» وحدد وش يقدر يسوي.</Empty>}
    </>
  );
}
