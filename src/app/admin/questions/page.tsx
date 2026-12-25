import { TabLinks } from "@/components/tabs";
import Link from "next/link";
import { and, desc, eq, sql } from "drizzle-orm";
import { AskEdit } from "@/components/admin/ask";
import { Denied, guard, Title } from "@/components/admin/guard";
import { Seen } from "@/components/seen";
import { Bd, Empty } from "@/components/ui";
import { courses, db, items, lessonQuestions, sections } from "@/db";
import { ago, clock } from "@/lib/fmt";
export const metadata = { title: "أسئلة الطلاب" };
const TABS = [
  ["new", "الجديدة"],
  ["published", "المنشورة"],
  ["archived", "الأرشيف"],
] as const;
export default async function Page({ searchParams }: { searchParams: Promise<{ s?: string; c?: string }> }) {
  if (!(await guard("questions"))) return <Denied />;
  const { s, c: ck } = await searchParams,
    st = TABS.some(([k]) => k === s) ? (s as (typeof TABS)[number][0]) : "new";
  // اسم السائل ما ينقرأ أصلًا
  const [all, n] = await Promise.all([
    db
      .select({
        id: lessonQuestions.id,
        sec: lessonQuestions.sec,
        body: lessonQuestions.body,
        answer: lessonQuestions.answer,
        status: lessonQuestions.status,
        at: lessonQuestions.createdAt,
        itemId: items.id,
        title: items.title,
        section: sections.title,
        course: courses.name,
        slug: courses.slug,
        pos: courses.position,
        secPos: sections.position,
      })
      .from(lessonQuestions)
      .innerJoin(items, eq(items.id, lessonQuestions.itemId))
      .innerJoin(sections, eq(sections.id, items.sectionId))
      .innerJoin(courses, eq(courses.id, items.courseId))
      .where(and(eq(lessonQuestions.status, st)))
      .orderBy(desc(lessonQuestions.createdAt))
      .limit(200),
    db
      .select({ s: lessonQuestions.status, n: sql<number>`count(*)::int` })
      .from(lessonQuestions)
      .groupBy(lessonQuestions.status),
  ]);
  const cs = [...Map.groupBy(all, (q) => q.slug)]
      .map(([slug, v]) => ({ slug, name: v[0].course, pos: v[0].pos, n: v.length }))
      .sort((a, b) => a.pos - b.pos),
    l = all.filter((q) => !ck || q.slug === ck),
    groups = [...Map.groupBy(l, (q) => `${q.course}|${q.section}`).values()].sort(
      (a, b) => a[0].pos - b[0].pos || a[0].secPos - b[0].secPos,
    );
  return (
    <>
      <Seen what="questions" />
      <Title
        t="أسئلة الطلاب"
        sub="اكتب الجواب، ويوصل لصاحب السؤال بإشعار. إذا نشرته يظهر لكل الطلاب تحت الدرس بدون اسم السائل."
      />
      <TabLinks
        list={TABS.map(([k, t]) => ({
          href: `/admin/questions?s=${k}`,
          label: `${t} (${n.find((x) => x.s === k)?.n ?? 0})`,
          on: k === st,
        }))}
      />
      {cs.length > 0 && (
        <TabLinks
          cls="fchips"
          label="المادة"
          list={[
            {
              href: `/admin/questions?s=${st}`,
              label: (
                <>
                  كل المواد <b>{all.length}</b>
                </>
              ),
              on: !ck,
            },
            ...cs.map((c) => ({
              href: `/admin/questions?s=${st}&c=${c.slug}`,
              label: (
                <>
                  <Bd>{c.name}</Bd> <b>{c.n}</b>
                </>
              ),
              on: ck === c.slug,
            })),
          ]}
        />
      )}
      {groups.map((g) => (
        <section className="stackg" key={g[0].course + g[0].section}>
          <h2 className="gh">
            <Bd>{g[0].course}</Bd>
            <span>›</span>
            <Bd>{g[0].section}</Bd>
            <span className="chip">{g.length}</span>
          </h2>
          {g.map((q) => (
            <div className="card" key={q.id}>
              <div className="row xs mut">
                <Link href={`/lesson/${q.itemId}${q.sec ? `?t=${q.sec}` : ""}`}>
                  <Bd>{q.title}</Bd>
                </Link>
                {q.sec !== null && (
                  <span className="chip">
                    <bdi className="mono" dir="ltr">
                      {clock(q.sec)}
                    </bdi>
                  </span>
                )}
                <span className="sp" />
                <span>{ago(q.at)}</span>
              </div>
              <AskEdit
                key={q.id + q.status}
                q={{ id: q.id, body: q.body, answer: q.answer, status: q.status }}
              />
            </div>
          ))}
        </section>
      ))}
      {!l.length && (
        <Empty>
          {st === "new"
            ? "ما فيه أسئلة جديدة."
            : st === "published"
              ? "ما نشرت أسئلة للحين."
              : "الأرشيف فاضي."}
        </Empty>
      )}
    </>
  );
}
