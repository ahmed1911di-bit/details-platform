import Link from "next/link";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { Do, RefundButton, Search } from "@/components/admin/forms";
import { CopyLink, GroupEdit } from "@/components/admin/group-link";
import { Denied, guard, Title } from "@/components/admin/guard";
import { TabLinks } from "@/components/tabs";
import { Bd, Empty, Ic } from "@/components/ui";
import { courses, db, groups, orders, terms, users } from "@/db";
import { siteUrl } from "@/lib/env";
import { count, fdate, fdatetime, sar } from "@/lib/fmt";
import { isOpen } from "@/lib/groups";
export const metadata = { title: "المجموعات" };
const TABS = {
  all: "الكل",
  wait: "تنتظر تكتمل",
  on: "متفعلة",
  idle: "ما دفع فيها أحد",
  shut: "مقفلة",
} as const;
type Tab = keyof typeof TABS;
const students = (n: number) => count(n, "طالب واحد", "طالبان", "طلاب", "طالبًا");

export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string; q?: string }> }) {
  if (!(await guard("groups"))) return <Denied />;
  const sp = await searchParams,
    tab = (sp.t && sp.t in TABS ? sp.t : "all") as Tab,
    q = (sp.q ?? "").trim().toLowerCase();
  const l = await db
    .select({
      g: groups,
      c: courses.name,
      term: terms.name,
      o: { id: users.id, name: users.name, phone: users.phone, email: users.email, gone: users.deletedAt },
    })
    .from(groups)
    .innerJoin(courses, eq(courses.id, groups.courseId))
    .innerJoin(terms, eq(terms.id, groups.termId))
    .innerJoin(users, eq(users.id, groups.ownerId))
    .orderBy(desc(groups.createdAt))
    .limit(500);
  const os = l.length
    ? await db
        .select({ o: orders, id: users.id, name: users.name, phone: users.phone, email: users.email })
        .from(orders)
        .innerJoin(users, eq(users.id, orders.userId))
        .where(
          inArray(
            orders.groupId,
            l.map((x) => x.g.id),
          ),
        )
        .orderBy(asc(orders.createdAt))
    : [];
  const rows = l.map((x) => {
    const all = os.filter((y) => y.o.groupId === x.g.id),
      m = all.filter((y) => y.o.status === "paid" || y.o.status === "refunded"),
      paid = new Set(m.filter((y) => y.o.status === "paid").map((y) => y.o.userId)),
      open = isOpen(x.g);
    // فتح صفحة الدفع من الرابط وما كمّل
    const tried = new Set(all.filter((y) => !paid.has(y.o.userId)).map((y) => y.o.userId));
    m.forEach((y) => tried.delete(y.o.userId));
    return {
      ...x,
      m,
      paid: paid.size,
      tried: tried.size,
      open,
      last: all.at(-1)?.o.createdAt ?? null,
      tabs: ["all", x.g.activatedAt ? "on" : m.length ? "wait" : "idle", ...(open ? [] : ["shut"])] as Tab[],
    };
  });
  const hit = (r: (typeof rows)[number]) =>
      !q ||
      [r.g.title, r.g.note, r.g.code, r.c, r.o.name, r.o.phone, r.o.email]
        .concat(r.m.flatMap((y) => [y.name, y.phone, y.email]))
        .some((x) => x?.toLowerCase().includes(q)),
    found = rows.filter(hit),
    list = found.filter((r) => r.tabs.includes(tab));
  return (
    <>
      <Title
        t="المجموعات"
        sub="كل رابط سواه طالب عشان يشترك مع ربعه بسعر أقل. تتفعل المجموعة لحالها لما يكتمل العدد، أو تفعّلها أنت."
      />
      <TabLinks
        cls="fchips"
        label="حالة الرابط"
        list={(Object.keys(TABS) as Tab[]).map((k) => ({
          href: `/admin/groups?t=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`,
          on: k === tab,
          label: (
            <>
              {TABS[k]} <b>{found.filter((r) => r.tabs.includes(k)).length}</b>
            </>
          ),
        }))}
      />
      <Search placeholder="ابحث باسم الطالب أو جواله أو اسم الرابط" />
      {list.map(({ g, c, term, o, m, paid, tried, open, last }) => {
        const url = `${siteUrl()}/group/${g.code}`,
          by = o.gone ? "حساب محذوف" : (o.name ?? o.phone ?? o.email ?? "طالب بدون اسم"),
          facts: [string, React.ReactNode][] = [
            [
              "مين سواه",
              o.gone ? (
                by
              ) : (
                <Link key="o" href={`/admin/students/${o.id}`}>
                  <Bd>{by}</Bd>
                </Link>
              ),
            ],
            [
              "جواله أو بريده",
              <bdi key="p" dir="ltr">
                {o.gone ? "—" : (o.phone ?? o.email ?? "—")}
              </bdi>,
            ],
            ["انعمل", fdatetime(g.createdAt)],
            ["آخر تعديل منك", g.updatedAt ? fdatetime(g.updatedAt) : "ما عدلت عليه"],
            ["آخر طالب فتح الدفع منه", last ? fdatetime(last) : "ما فتحه أحد"],
            ["المادة والفصل", <Bd key="c">{`${c}، ${term}`}</Bd>],
            ["السعر", `${sar(g.price)} للشخص`],
            ["دفعوا", `${paid} من ${g.min}`],
            ["فتحوا الدفع وما كملوا", tried ? students(tried) : "ما فيه"],
            [
              "الانضمام",
              open
                ? g.closedAt
                  ? `مفتوح لين ${fdate(g.closedAt)}`
                  : "مفتوح"
                : `مقفل من ${fdate(g.closedAt!)}`,
            ],
          ];
        return (
          <details className="card fold1 glk" key={g.id}>
            <summary>
              <span className="glt">
                <b>
                  <Bd>{g.title || `رابط ${by}`}</Bd>
                </b>
                <small>
                  <Bd>{c}</Bd>، {fdate(g.createdAt)}
                </small>
              </span>
              <span className="glc">
                <span className={`chip ${g.activatedAt ? "ok" : paid ? "warn" : ""}`}>
                  {g.activatedAt ? "متفعلة" : `${paid} من ${g.min}`}
                </span>
                {!open && <span className="chip">مقفل</span>}
              </span>
              <span className="chev">
                <Ic n="chev" />
              </span>
            </summary>
            <div className="glb">
              <div className="glu">
                <a href={url} target="_blank" rel="noreferrer" dir="ltr">
                  {url.replace(/^https?:\/\//, "")}
                </a>
                <CopyLink url={url} />
              </div>
              {g.note && (
                <p className="alert info sm">
                  <Ic n="note" /> <span style={{ whiteSpace: "pre-wrap" }}>{g.note}</span>
                </p>
              )}
              <dl className="kv">
                {facts.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              {m.length > 0 && (
                <div>
                  <h3 style={{ margin: "4px 0" }}>اللي دفعوا</h3>
                  {m.map(({ o, id, name, phone, email }) => (
                    <div className="uline" key={o.id}>
                      <div style={{ flex: "1 1 180px" }}>
                        <Link href={`/admin/students/${id}`}>
                          <b className="sm">
                            <Bd>{name ?? "حساب محذوف"}</Bd>
                          </b>
                        </Link>
                        <div className="xs mut">
                          <bdi dir="ltr">{phone ?? email ?? ""}</bdi> {o.paidAt && fdatetime(o.paidAt)}
                        </div>
                      </div>
                      <span className={`chip ${o.status === "paid" ? "ok" : ""}`}>
                        {o.status === "paid" ? "دفع" : "مسترد"}
                      </span>
                      <Link className="btn" href={`/admin/invoices/${o.id}`}>
                        الفاتورة
                      </Link>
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
              )}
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
                <GroupEdit g={{ id: g.id, title: g.title, note: g.note }} />
                <Do
                  name="groupOpen"
                  input={{ id: g.id, open: !open }}
                  ok={open ? "انقفل الرابط" : "انفتح الرابط"}
                  confirm={
                    open
                      ? {
                          t: "قفل الرابط",
                          m: "ما يقدر أحد جديد ينضم. اللي دفعوا ما يتأثرون، وتقدر تفتحه بعدين.",
                        }
                      : undefined
                  }
                >
                  <Ic n="lock" /> {open ? "اقفل الرابط" : "افتح الرابط"}
                </Do>
                {!m.length && (
                  <Do
                    name="groupDelete"
                    input={{ id: g.id }}
                    ok="انحذف الرابط"
                    cls="btn danger"
                    confirm={{
                      t: "حذف الرابط",
                      m: "ينحذف نهائيًا وما يرجع، واللي معه الرابط يطلع له إنه غير صحيح.",
                    }}
                  >
                    <Ic n="trash" /> حذف
                  </Do>
                )}
              </div>
            </div>
          </details>
        );
      })}
      {!list.length && (
        <Empty>
          {q
            ? "ما لقينا رابط بهذا البحث."
            : tab === "all"
              ? "ما سوى أي طالب رابط مجموعة للحين."
              : "ما فيه روابط هنا."}
        </Empty>
      )}
    </>
  );
}
