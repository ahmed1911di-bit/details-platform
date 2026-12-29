import { PageTop } from "@/components/pagetop";
import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, ilike, sql } from "drizzle-orm";
import { CourseSearch } from "@/components/course-client";
import { NoteRow } from "@/components/lesson";
import { Bd, Empty, Ic, NeedLogin } from "@/components/ui";
import { courses, db, items, notes, sections, itemOff } from "@/db";
import { currentUser } from "@/lib/auth";
export const metadata: Metadata = { title: "ملاحظاتي", robots: { index: false } };
export default async function Notes({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await currentUser();
  if (user?.role !== "student") return <NeedLogin next="/notes" />;
  const q = ((await searchParams).q ?? "").trim().slice(0, 80);
  const rows = await db
    .select({
      id: notes.id,
      sec: notes.sec,
      text: notes.text,
      itemId: notes.itemId,
      title: items.title,
      off: sql<boolean>`${itemOff()} or ${items.status} = 'draft'`,
      course: courses.name,
    })
    .from(notes)
    .innerJoin(items, eq(items.id, notes.itemId))
    .innerJoin(courses, eq(courses.id, items.courseId))
    .innerJoin(sections, eq(sections.id, items.sectionId))
    .where(
      and(eq(notes.userId, user.id), q ? ilike(notes.text, `%${q.replace(/[\\%_]/g, "\\$&")}%`) : undefined),
    )
    .orderBy(asc(courses.position), asc(sections.position), asc(items.position), asc(notes.sec));
  const by = Map.groupBy(rows, (r) => r.itemId);
  return (
    <>
      <PageTop art="pen" title="ملاحظاتي" sub={<>اضغط الوقت ويفتح لك الدرس عند نفس الثانية.</>} />
      <section className="band">
        <div className="wrap stackg" style={{ maxWidth: 860 }}>
          {(rows.length > 0 || q) && <CourseSearch q={q} hint="ابحث في ملاحظاتك" label="بحث في ملاحظاتي" />}
          {[...by].map(([k, l]) => (
            <div className="card" key={k}>
              <div className="row" style={{ marginBottom: 8 }}>
                <span className="chip">
                  <Bd>{l[0].course}</Bd>
                </span>
                {l[0].off ? (
                  <b>
                    <Bd>{l[0].title}</Bd>
                  </b>
                ) : (
                  <Link href={`/lesson/${k}`} style={{ color: "var(--ink)", fontWeight: 700 }}>
                    <Bd>{l[0].title}</Bd>
                  </Link>
                )}
              </div>
              {l.map((n) => (
                <NoteRow key={n.id} n={n} />
              ))}
            </div>
          ))}
          {!rows.length && (
            <Empty>
              {q ? "ما لقينا ملاحظات بهذا النص." : "ما عندك ملاحظات للحين. افتح أي فيديو واكتب ملاحظتك تحته."}
            </Empty>
          )}
        </div>
      </section>
    </>
  );
}
