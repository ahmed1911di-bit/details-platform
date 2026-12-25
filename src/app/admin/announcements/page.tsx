import { desc } from "drizzle-orm";
import { AnnEdit, AnnForm, Do, Pop } from "@/components/admin/forms";
import { Denied, guard, Title } from "@/components/admin/guard";
import { Bd, Empty, Ic } from "@/components/ui";
import { TabLinks } from "@/components/tabs";
import { announcements, db } from "@/db";
import { allCourses } from "@/lib/content";
import { fdate } from "@/lib/fmt";
export const metadata = { title: "الإعلانات" };
export default async function Page({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  if (!(await guard("announcements"))) return <Denied />;
  const [{ c: k }, cs, all] = await Promise.all([
    searchParams,
    allCourses(),
    db.select().from(announcements).orderBy(desc(announcements.createdAt)).limit(200),
  ]);
  const tabs = [
      { key: "all", label: "عام", n: all.filter((a) => !a.courseId).length },
      ...cs.map((c) => ({ key: c.slug, label: c.name, n: all.filter((a) => a.courseId === c.id).length })),
    ].filter((t) => t.n),
    l = !k
      ? all
      : all.filter((a) => (k === "all" ? !a.courseId : cs.find((c) => c.id === a.courseId)?.slug === k));
  return (
    <>
      <Title t="الإعلانات">
        <Pop label="إعلان جديد" title="إعلان جديد">
          <AnnForm courses={cs.map((c) => ({ id: c.id, name: c.name }))} />
        </Pop>
      </Title>
      {tabs.length > 1 && (
        <TabLinks
          list={[
            { href: "/admin/announcements", label: `الكل (${all.length})`, on: !k },
            ...tabs.map((t) => ({
              href: `/admin/announcements?c=${t.key}`,
              label: `${t.label} (${t.n})`,
              on: t.key === k,
            })),
          ]}
        />
      )}
      {l.length ? (
        <div className="card">
          {l.map((a) => (
            <div className="uline" key={a.id}>
              <div style={{ flex: "1 1 220px" }}>
                <b className="sm">
                  {a.pinned && <Ic n="pin" />} <Bd>{a.title}</Bd>
                </b>
                <div className="xs mut">
                  <Bd>{cs.find((c) => c.id === a.courseId)?.name ?? "عام"}</Bd> · {fdate(a.createdAt)}
                  {a.membersOnly && " · للمشتركين"}
                </div>
              </div>
              <Pop cls="btn" icon="edit" label="تعديل" title="تعديل الإعلان">
                <AnnEdit a={{ id: a.id, title: a.title, body: a.body }} />
              </Pop>
              <Do name="annSave" input={{ id: a.id, pinned: !a.pinned }} ok="تم الحفظ">
                {a.pinned ? "إلغاء التثبيت" : "تثبيت"}
              </Do>
              <Do
                name="annDelete"
                input={{ id: a.id }}
                ok="انحذف الإعلان"
                cls="btn danger"
                confirm={{ t: "حذف الإعلان", m: `ينحذف «${a.title}» من الموقع.` }}
              >
                حذف
              </Do>
            </div>
          ))}
        </div>
      ) : (
        <Empty>ما فيه إعلانات للحين.</Empty>
      )}
    </>
  );
}
