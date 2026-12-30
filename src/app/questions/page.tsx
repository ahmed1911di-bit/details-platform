import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, ne, not } from "drizzle-orm";
import { PageTop } from "@/components/pagetop";
import { askState, QuestionCard } from "@/components/my-question";
import { TabLinks } from "@/components/tabs";
import { Empty, NeedLogin } from "@/components/ui";
import { courses, db, items, lessonQuestions, itemOff } from "@/db";
import { currentUser } from "@/lib/auth";
import { questionsN } from "@/lib/fmt";
export const metadata: Metadata = { title: "أسئلتي", robots: { index: false } };

/** أسئلة الطالب على الدروس، وجواب المدرّس على كل سؤال */
export default async function MyQuestions({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const user = await currentUser();
  if (user?.role !== "student") return <NeedLogin next="/questions" />;
  const rows = await db
    .select({
      id: lessonQuestions.id,
      sec: lessonQuestions.sec,
      body: lessonQuestions.body,
      answer: lessonQuestions.answer,
      status: lessonQuestions.status,
      at: lessonQuestions.createdAt,
      itemId: items.id,
      title: items.title,
      course: courses.name,
    })
    .from(lessonQuestions)
    .innerJoin(items, eq(items.id, lessonQuestions.itemId))
    .innerJoin(courses, eq(courses.id, items.courseId))
    .where(and(eq(lessonQuestions.userId, user.id), ne(items.status, "draft"), not(itemOff())))
    .orderBy(desc(lessonQuestions.createdAt))
    .limit(200);
  const all = rows.map((q) => ({ ...q, state: askState(q) })),
    done = all.filter((q) => q.state === "done"),
    wait = all.filter((q) => q.state === "wait"),
    s = (await searchParams).s;
  const list = s === "done" ? done : s === "wait" ? wait : all;
  return (
    <>
      <PageTop
        art="chat"
        title="أسئلتي"
        sub={
          all.length
            ? `${questionsN(all.length)}، ${done.length ? `وصل جواب ${done.length} منها` : "وما وصل جواب للحين"}.`
            : "كل سؤال ترسله من صفحة الدرس تلقاه هنا مع جوابه."
        }
      />
      <section className="band">
        <div className="wrap stackg" style={{ maxWidth: 820 }}>
          {all.length > 0 && (
            <TabLinks
              label="حالة السؤال"
              list={[
                { href: "/questions", label: `الكل (${all.length})`, on: s !== "done" && s !== "wait" },
                { href: "/questions?s=done", label: `وصل جوابها (${done.length})`, on: s === "done" },
                { href: "/questions?s=wait", label: `تنتظر الجواب (${wait.length})`, on: s === "wait" },
              ]}
            />
          )}
          {list.map((q) => (
            <QuestionCard key={q.id} q={{ ...q, at: q.at.toISOString() }} />
          ))}
          {!list.length &&
            (all.length ? (
              <Empty>{s === "done" ? "ما وصل جواب للحين." : "ما عندك سؤال ينتظر الجواب."}</Empty>
            ) : (
              <Empty>
                <p>ما أرسلت أسئلة للحين. افتح أي درس واكتب سؤالك تحته، ويوصلك إشعار إذا رد عليك المدرّس.</p>
                <Link className="btn pri" href="/my">
                  افتح لوحتي
                </Link>
              </Empty>
            ))}
        </div>
      </section>
    </>
  );
}
