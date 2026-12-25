import { asc, desc, eq, inArray } from "drizzle-orm";
import { Do, RefundButton } from "@/components/admin/forms";
import { Denied, guard, Title } from "@/components/admin/guard";
import { Bd, Empty } from "@/components/ui";
import { courses, db, groups, orders, users } from "@/db";
import { fdate, sar } from "@/lib/fmt";
import { isOpen } from "@/lib/groups";
export const metadata = { title: "المجموعات" };
export default async function Page() {
  if (!(await guard("groups"))) return <Denied />;
  const l = await db
    .select({ g: groups, c: courses.name })
    .from(groups)
    .innerJoin(courses, eq(courses.id, groups.courseId))
    .orderBy(desc(groups.createdAt))
    .limit(200);
  const os = l.length
    ? await db
        .select({ o: orders, name: users.name, phone: users.phone, email: users.email })
        .from(orders)
        .innerJoin(users, eq(users.id, orders.userId))
        .where(
          inArray(
            orders.groupId,
            l.map((x) => x.g.id),
          ),
        )
        .orderBy(asc(orders.paidAt))
    : [];
  const rows = l.map((x) => {
    const m = os.filter(
      (y) => y.o.groupId === x.g.id && (y.o.status === "paid" || y.o.status === "refunded"),
    );
    return { ...x, m, paid: new Set(m.filter((y) => y.o.status === "paid").map((y) => y.o.userId)).size };
  });
  const busy = rows.filter((x) => x.m.length || x.g.activatedAt),
    idle = rows.length - busy.length;
  const list = [...busy.filter((x) => !x.g.activatedAt), ...busy.filter((x) => x.g.activatedAt)];
  return (
    <>
      <Title
        t="المجموعات"
        sub="كل واحد يدفع سعر المجموعة لنفسه. تتفعل تلقائيًا لما يكتمل العدد، أو تفعّلها أنت قبل ما يكتمل."
      />
      {list.map(({ g, c, m, paid }) => (
        <div className="card stackg" key={g.id}>
          <div className="row">
            <b style={{ fontSize: 17 }}>
              <Bd>{c}</Bd>
            </b>
            <span className={`chip ${g.activatedAt ? "ok" : "warn"}`}>
              {g.activatedAt ? `متفعلة · ${fdate(g.activatedAt)}` : `دفع ${paid} من ${g.min}`}
            </span>
            <span className="chip">{sar(g.price)} للشخص</span>
            {!isOpen(g) && <span className="chip">الرابط مقفل</span>}
            <span className="sp" />
            <bdi className="xs mut" dir="ltr">
              /group/{g.code}
            </bdi>
          </div>
          <div>
            {m.map(({ o, name, phone, email }) => (
              <div className="uline" key={o.id}>
                <div style={{ flex: "1 1 180px" }}>
                  <b className="sm">{name ?? "حساب محذوف"}</b>
                  <div className="xs mut">
                    <bdi dir="ltr">{phone ?? email ?? ""}</bdi>
                  </div>
                </div>
                <span className={`chip ${o.status === "paid" ? "ok" : ""}`}>
                  {o.status === "paid" ? "دفع" : "مسترد"}
                </span>
                {o.status === "paid" && (
                  <RefundButton
                    orderId={o.id}
                    provider={o.provider}
                    text={`${name ?? "طالب"} · ${c} · ${sar(o.total)}`}
                  />
                )}
              </div>
            ))}
          </div>
          <div className="row">
            {!g.activatedAt && paid > 0 && (
              <Do
                name="groupActivate"
                input={{ id: g.id }}
                ok="تفعلت المجموعة وانفتحت المادة لكل من دفع"
                cls="btn pri"
                confirm={{
                  t: "تفعيل المجموعة",
                  m: `دفع ${paid} من ${g.min}. تنفتح المادة لكل من دفع بسعر المجموعة، حتى لو ما اكتمل العدد.`,
                }}
              >
                فعّل المجموعة الحين
              </Do>
            )}
            <Do
              name="groupOpen"
              input={{ id: g.id, open: !isOpen(g) }}
              ok={isOpen(g) ? "انقفل الرابط" : "انفتح الرابط"}
            >
              {isOpen(g) ? "اقفل الرابط" : "افتح الرابط"}
            </Do>
          </div>
        </div>
      ))}
      {!list.length && <Empty>ما فيه مجموعات دفع فيها أحد للحين.</Empty>}
      {idle > 0 && <p className="sm mut">فيه {idle} رابط مجموعة ما دفع فيه أحد.</p>}
    </>
  );
}
