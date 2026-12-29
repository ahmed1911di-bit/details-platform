import { and, asc, eq, isNull, ne, not } from "drizzle-orm";
import { bankStats, courses, db, itemOff, items, mistakes, questions, sections } from "@/db";
import type { User } from "./auth";
import { gate, opens } from "./bank";

type Q = typeof questions.$inferSelect;
export type Mistake = {
  q: Q;
  /** من وين: اسم الاختبار القصير، أو البنك */
  from: string;
  item: string | null;
  n: number;
  at: Date;
  /** حلّه بعدين */
  ok: boolean;
};
export type MistakeGroup = {
  course: typeof courses.$inferSelect;
  /** التشابتر، أو قسم الاختبار (Midterm)، أو other */
  key: string;
  title: string;
  open: Mistake[];
  fixed: Mistake[];
};
/** أخطاء الطالب مقسمة: كل مادة، وداخلها كل تشابتر لحاله. من الاختبارات القصيرة ومن بنك الاختبارات سوا */
export async function mistakesOf(user: User): Promise<MistakeGroup[]> {
  const [quiz, bank, secs] = await Promise.all([
    db
      .select({ m: mistakes, q: questions, item: items, c: courses, s: sections })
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
      .orderBy(asc(items.position), asc(questions.position)),
    db
      .select({ s: bankStats, q: questions, c: courses })
      .from(bankStats)
      .innerJoin(questions, eq(questions.id, bankStats.questionId))
      .innerJoin(courses, eq(courses.id, questions.courseId))
      .where(
        and(
          eq(bankStats.userId, user.id),
          eq(bankStats.ok, false),
          isNull(questions.deletedAt),
          isNull(questions.itemId),
          questions.live,
        ),
      )
      .orderBy(asc(questions.position)),
    db
      .select({ id: sections.id, courseId: sections.courseId, n: sections.number, title: sections.title })
      .from(sections)
      .where(eq(sections.kind, "chapter")),
  ]);
  const gates = new Map(
    await Promise.all(
      [...new Map(bank.map((b) => [b.c.id, b.c])).values()].map(
        async (c) => [c.id, await gate(user, c)] as const,
      ),
    ),
  );
  const groups = new Map<string, MistakeGroup & { rank: number }>();
  const add = (
    c: typeof courses.$inferSelect,
    ch: number | null,
    other: { key: string; title: string; rank: number },
    m: Mistake,
  ) => {
    const s = ch === null ? null : secs.find((x) => x.courseId === c.id && x.n === ch),
      key = ch === null ? other.key : `ch:${ch}`,
      id = `${c.id}|${key}`,
      g = groups.get(id) ?? {
        course: c,
        key,
        title: ch === null ? other.title : (s?.title ?? `Chapter ${ch}`),
        rank: ch === null ? other.rank : ch,
        open: [],
        fixed: [],
      };
    (m.ok ? g.fixed : g.open).push(m);
    groups.set(id, g);
  };
  for (const { m, q, item, c, s } of quiz)
    add(
      c,
      s.kind === "chapter" ? s.number : q.chapter,
      { key: `sec:${s.id}`, title: s.title, rank: 200 + s.position },
      { q, from: item.title, item: item.id, n: m.count, at: m.lastAt, ok: !!m.resolvedAt },
    );
  for (const { s, q, c } of bank)
    if (opens(gates.get(c.id)!, q.chapter) && !c.bankCtl.hide?.includes(q.chapter ?? -1))
      add(
        c,
        q.chapter,
        { key: "other", title: "أسئلة على أكثر من تشابتر", rank: 900 },
        { q, from: "بنك الاختبارات", item: null, n: 0, at: s.lastAt, ok: false },
      );
  return [...groups.values()].sort(
    (a, b) =>
      a.course.position - b.course.position ||
      Number(!a.open.length) - Number(!b.open.length) ||
      a.rank - b.rank,
  );
}
