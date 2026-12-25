import { TabLinks } from "@/components/tabs";
import { PageTop } from "@/components/pagetop";
import type { Metadata } from "next";
import Link from "next/link";
import { desc } from "drizzle-orm";
import { Bd, Empty, Ic } from "@/components/ui";
import { announcements, db } from "@/db";
import { currentUser } from "@/lib/auth";
import { coursesFor, owns } from "@/lib/content";
import { fdate } from "@/lib/fmt";
export const metadata: Metadata = {
  title: "الإعلانات",
  description: "آخر إعلانات ديتيلز ومواد Java.",
  alternates: { canonical: "/announcements" },
};

export default async function Page({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  const user = await currentUser(),
    [{ course }, courses, all] = await Promise.all([
      searchParams,
      coursesFor(user),
      db
        .select()
        .from(announcements)
        .orderBy(desc(announcements.pinned), desc(announcements.createdAt))
        .limit(200),
    ]);
  const mine = new Set(
    (await Promise.all(courses.map(async (c) => ((await owns(user, c.id)) ? c.id : "")))).filter(Boolean),
  );
  const cur = courses.find((c) => c.slug === course),
    list = all.filter(
      (a) => (!a.courseId || courses.some((c) => c.id === a.courseId)) && (!cur || a.courseId === cur.id),
    );
  return (
    <>
      <PageTop art="bell" title="الإعلانات" sub="كل جديد عن المواد والاختبارات." />
      <section className="band">
        <div className="wrap stackg" style={{ maxWidth: 860 }}>
          {courses.length > 1 && (
            <TabLinks
              list={[
                { href: "/announcements", label: "الكل", on: !cur },
                ...courses.map((c) => ({
                  href: `/announcements?course=${c.slug}`,
                  label: c.name,
                  on: cur?.id === c.id,
                })),
              ]}
            />
          )}
          {list.map((a) => {
            const c = courses.find((x) => x.id === a.courseId);
            return (
              <article
                className="card"
                key={a.id}
                style={
                  a.pinned ? { borderColor: "color-mix(in srgb,var(--pri) 45%,var(--line))" } : undefined
                }
              >
                <div className="row" style={{ marginBottom: 6 }}>
                  {a.pinned && (
                    <span className="chip pri">
                      <Ic n="pin" /> مثبّت
                    </span>
                  )}
                  <span className="chip">{c ? <Bd>{c.name}</Bd> : "عام"}</span>
                  <span className="sp" />
                  <time className="xs mut" dateTime={a.createdAt.toISOString()}>
                    {fdate(a.createdAt)}
                  </time>
                </div>
                <h2 style={{ fontSize: 18 }}>
                  <Bd>{a.title}</Bd>
                </h2>
                {a.membersOnly && c && !mine.has(c.id) ? (
                  <p className="mut sm" style={{ margin: 0 }}>
                    <Ic n="lock" /> تفاصيل هذا الإعلان للمشتركين في المادة.
                  </p>
                ) : (
                  <p className="mut" style={{ margin: 0, whiteSpace: "pre-wrap" }}>
                    <Bd>{a.body}</Bd>
                  </p>
                )}
              </article>
            );
          })}
          {!list.length && <Empty>ما فيه إعلانات للحين.</Empty>}
        </div>
      </section>
    </>
  );
}
