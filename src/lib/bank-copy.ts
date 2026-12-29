import { and, eq, isNull } from "drizzle-orm";
import { bankExams, questions, type Tx } from "@/db";

/** ينسخ بنك المادة لنسختها الجديدة. يرجع رقم كل سؤال قديم ورقمه الجديد. exams: نفس الشيء للاختبارات */
export async function copyBank(
  tx: Tx,
  from: string,
  to: string,
  lessons: Map<string, string>,
  exams: Map<string, string>,
) {
  const ids = new Map<string, string>(),
    groups = new Map<string, string>();
  const l = await tx
    .select()
    .from(questions)
    .where(and(eq(questions.courseId, from), isNull(questions.deletedAt)));
  if (!l.length) return ids;
  for (const q of l) {
    ids.set(q.id, crypto.randomUUID());
    if (q.x.grp && !groups.has(q.x.grp)) groups.set(q.x.grp, crypto.randomUUID());
  }
  for (let i = 0; i < l.length; i += 100)
    await tx.insert(questions).values(
      l.slice(i, i + 100).map((q) => ({
        ...q,
        id: ids.get(q.id)!,
        courseId: to,
        lessonItemId: null,
        lessonIds: q.lessonIds.flatMap((x) => lessons.get(x) ?? []),
        x: q.x.grp ? { ...q.x, grp: groups.get(q.x.grp) } : q.x,
      })),
    );
  for (const { id, ...e } of await tx.select().from(bankExams).where(eq(bankExams.courseId, from))) {
    exams.set(id, crypto.randomUUID());
    await tx.insert(bankExams).values({
      ...e,
      id: exams.get(id),
      courseId: to,
      secs: e.secs.map((s) => ({
        ...s,
        qs: s.qs.flatMap(([q, p]): [string, number][] => (ids.has(q) ? [[ids.get(q)!, p]] : [])),
      })),
    });
  }
  return ids;
}
