import { desc, eq, isNull, sql } from "drizzle-orm";
import { ContactActs, WaitRemove } from "@/components/admin/inbox";
import { Denied, guard, Title } from "@/components/admin/guard";
import { TabLinks } from "@/components/tabs";
import { Bd, Empty, Ic } from "@/components/ui";
import { Rich } from "@/components/qx";
import { contactMessages, courses, db, waitlist } from "@/db";
import { ago } from "@/lib/fmt";
export const metadata = { title: "الرسائل والطلبات" };

const TABS = ["msg", "wait"] as const;
export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  if (!(await guard("inbox"))) return <Denied />;
  const t = (await searchParams).t === "wait" ? "wait" : "msg",
    n = sql<number>`count(*)::int`;
  const [[{ n: open }], [{ n: waits }]] = await Promise.all([
    db.select({ n }).from(contactMessages).where(isNull(contactMessages.doneAt)),
    db.select({ n }).from(waitlist),
  ]);
  return (
    <>
      <Title
        t="الرسائل والطلبات"
        sub={
          t === "msg"
            ? "رسائل صفحة «تواصل». رد على صاحبها، وبعدها اضغط «تم الرد»."
            : "اللي ضغطوا «نبّهني إذا نزلت». يوصلهم الخبر من نفسه أول ما ينزل أول درس."
        }
      />
      <TabLinks
        list={TABS.map((k) => ({
          href: `/admin/inbox?t=${k}`,
          label: k === "msg" ? `رسائل (${open})` : `ينتظرون مادة (${waits})`,
          on: k === t,
        }))}
      />
      {t === "msg" ? <Messages /> : <Waiting />}
    </>
  );
}
async function Messages() {
  const l = await db
    .select()
    .from(contactMessages)
    .orderBy(sql`${contactMessages.doneAt} is not null`, desc(contactMessages.createdAt))
    .limit(200);
  if (!l.length) return <Empty>ما وصلت رسائل للحين.</Empty>;
  return l.map((m) => {
    const mail = m.reply.includes("@");
    return (
      <article className="card" key={m.id}>
        <div className="row xs mut">
          <span className="chip">{m.topic}</span>
          {m.doneAt && (
            <span className="chip ok">
              <Ic n="check" /> تم الرد
            </span>
          )}
          <span className="sp" />
          <span>{ago(m.createdAt)}</span>
        </div>
        <p style={{ margin: "12px 0", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
          <Rich>{m.body}</Rich>
        </p>
        <div className="row sm" style={{ marginBottom: 12 }}>
          <b>
            <Bd>{m.name || "بدون اسم"}</Bd>
          </b>
          <bdi dir="ltr" className="mut">
            {m.reply}
          </bdi>
        </div>
        <div className="row">
          <a
            className="btn"
            href={mail ? `mailto:${m.reply}` : `https://wa.me/966${m.reply.slice(1)}`}
            target="_blank"
            rel="noopener"
          >
            <Ic n={mail ? "mail" : "wa"} /> {mail ? "رد بالبريد" : "رد بالواتساب"}
          </a>
          <ContactActs id={m.id} done={!!m.doneAt} />
        </div>
      </article>
    );
  });
}
async function Waiting() {
  const l = await db
    .select({ w: waitlist, name: courses.name, pos: courses.position })
    .from(waitlist)
    .innerJoin(courses, eq(courses.id, waitlist.courseId))
    .orderBy(courses.position, desc(waitlist.createdAt))
    .limit(1000);
  if (!l.length) return <Empty>ما سجّل أحد للحين.</Empty>;
  return [...Map.groupBy(l, (x) => x.name)].map(([k, v]) => (
    <section className="card" key={k}>
      <h2 style={{ fontSize: 18 }}>
        <Bd>{k}</Bd> <span className="chip">{v.length}</span>
      </h2>
      {v.map(({ w }) => (
        <div className="uline" key={w.id}>
          <bdi dir="ltr" style={{ flex: "1 1 130px", overflowWrap: "anywhere", textAlign: "right" }}>
            {w.contact}
          </bdi>
          <span className={`chip ${w.sentAt || w.toldAt ? "ok" : w.tries >= 3 ? "bad" : ""}`}>
            {w.sentAt
              ? "انرسل له"
              : w.toldAt
                ? "وصله إشعار بالموقع"
                : w.tries >= 3
                  ? "تعذّر الإرسال"
                  : "ينتظر"}
          </span>
          <span className="xs mut">{ago(w.createdAt)}</span>
          <WaitRemove id={w.id} />
        </div>
      ))}
    </section>
  ));
}
