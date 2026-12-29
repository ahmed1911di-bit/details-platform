import { PageTop } from "@/components/pagetop";
import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, isNull, sql, ne, not } from "drizzle-orm";
import { Solved } from "@/components/answer";
import { MistakeCard, LessonLinks, Rich } from "@/components/quiz";
import { Bd, Empty, Ic, NeedLogin } from "@/components/ui";
import { bankStats, courses, db, items, mistakes, questions, sections, itemOff } from "@/db";
import { currentUser } from "@/lib/auth";
import { pubQ } from "@/lib/bank-q";
import { lessonFinder } from "@/lib/quiz";
import { ago, count, questionsN } from "@/lib/fmt";
export const metadata: Metadata = { title: "أخطائي", robots: { index: false } };
export default async function Mistakes() {
  const user = await currentUser();
  if (user?.role !== "student") return <NeedLogin next="/mistakes" />;
  const rows = await db
    .select({ m: mistakes, q: questions, quiz: items.title, course: courses.name, section: sections.title })
    .from(mistakes)
    .innerJoin(questions, eq(questions.id, mistakes.questionId))
    .innerJoin(items, eq(items.id, questions.itemId))
    .innerJoin(sections, eq(sections.id, items.sectionId))
    .innerJoin(courses, eq(courses.id, items.courseId))
    .where(
      and(
        eq(mistakes.userId, user.id),
        isNull(questions.deletedAt),
        ne(items.status, "draft"),
        not(itemOff()),
      ),
    )
    .orderBy(asc(courses.position), asc(sections.position), asc(questions.position));
  const bank = await db
    .select({ slug: courses.slug, name: courses.name, n: sql<number>`count(*)::int` })
    .from(bankStats)
    .innerJoin(questions, eq(questions.id, bankStats.questionId))
    .innerJoin(courses, eq(courses.id, questions.courseId))
    .where(
      and(
        eq(bankStats.userId, user.id),
        eq(bankStats.ok, false),
        isNull(questions.deletedAt),
        questions.live,
      ),
    )
    .groupBy(courses.id);
  const open = rows.filter((r) => !r.m.resolvedAt),
    fixed = rows.filter((r) => r.m.resolvedAt),
    by = Map.groupBy(open, (r) => `${r.course} › ${r.section}`),
    lessons = await lessonFinder(rows.map((r) => r.q));
  return (
    <>
      <PageTop
        art="redo"
        title="أخطائي"
        sub={
          <>
            {open.length
              ? `${questionsN(open.length)} للمراجعة. حلّها مرة ثانية، ولما تجاوب صح ينشال السؤال.`
              : "كل سؤال تغلط فيه في الاختبارات القصيرة يطلع لك هنا."}
          </>
        }
      />
      <section className="band">
        <div className="wrap stackg" style={{ maxWidth: 820 }}>
          {bank.map((b) => (
            <Link key={b.slug} className="card banklink" href={`/exams/${b.slug}?t=bad`}>
              <Ic n="exam" />
              <span>
                <b>
                  أخطاؤك في بنك اختبارات <Bd>{b.name}</Bd>
                </b>
                <small>{questionsN(b.n)} للمراجعة</small>
              </span>
              <Ic n="next" />
            </Link>
          ))}
          {[...by].map(([k, l]) => (
            <div className="stackg" key={k}>
              <h2 style={{ fontSize: 18, margin: 0 }}>
                <Bd>{k}</Bd>
              </h2>
              {l.map(({ m, q, quiz }) => (
                <MistakeCard
                  key={q.id + m.count}
                  quiz={{ id: q.itemId!, title: quiz }}
                  lesson={lessons(q)}
                  meta={`${count(m.count, "مرة", "مرتين", "مرات", "مرة")} · ${ago(m.lastAt)}`}
                  q={{ ...pubQ(q), points: 1 }}
                />
              ))}
            </div>
          ))}
          {!open.length && !bank.length && (
            <Empty>{fixed.length ? "حليت كل أخطائك. ممتاز!" : "ما عندك أخطاء للحين."}</Empty>
          )}
          {fixed.length > 0 && (
            <div className="card" style={{ padding: 0, overflow: "hidden" }}>
              <h2 style={{ fontSize: 18, margin: 0, padding: "16px 18px" }}>أسئلة حليتها ({fixed.length})</h2>
              {fixed.map(({ q, quiz }) => (
                <details key={q.id} className="solved">
                  <summary>
                    <Ic n="check" c="donec" />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <Rich>{q.prompt}</Rich>
                      <span className="xs mut" style={{ display: "block" }}>
                        <Bd>{quiz}</Bd>
                      </span>
                    </span>
                    <span className="chev">
                      <Ic n="chev" />
                    </span>
                  </summary>
                  <div className="bk">
                    <Solved q={q} />
                    <LessonLinks list={lessons(q)} />
                  </div>
                </details>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
