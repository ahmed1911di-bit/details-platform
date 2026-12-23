import { desc } from "drizzle-orm";
import { AnnForm, Do } from "@/components/admin/forms";
import { Denied, guard, Title } from "@/components/admin/guard";
import { Bd, Empty, Ic } from "@/components/ui";
import { announcements, db } from "@/db";
import { allCourses } from "@/lib/content";
import { fdate } from "@/lib/fmt";
export const metadata = { title: "الإعلانات" };
export default async function Page() {
  if (!(await guard("announcements"))) return <Denied />;
  const [cs, l] = await Promise.all([allCourses(), db.select().from(announcements).orderBy(desc(announcements.createdAt)).limit(200)]);
  return <><Title t="الإعلانات" /><AnnForm courses={cs.map((c) => ({ id: c.id, name: c.name }))} />
    {l.length ? <div className="card">{l.map((a) => <div className="uline" key={a.id}><div style={{ flex: "1 1 220px" }}><b className="sm">{a.pinned && <Ic n="pin" />} <Bd>{a.title}</Bd></b><div className="xs mut"><Bd>{cs.find((c) => c.id === a.courseId)?.name ?? "عام"}</Bd> · {fdate(a.createdAt)}{a.membersOnly && " · للمشتركين"}</div></div><Do name="annSave" input={{ id: a.id, pinned: !a.pinned }} ok="تم الحفظ">{a.pinned ? "إلغاء التثبيت" : "تثبيت"}</Do><Do name="annDelete" input={{ id: a.id }} ok="انحذف الإعلان" cls="btn danger" confirm={{ t: "حذف الإعلان", m: `ينحذف «${a.title}» من الموقع.` }}>حذف</Do></div>)}</div> : <Empty>ما فيه إعلانات للحين.</Empty>}</>;
}
