import { and, asc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { answers, attempts, db, items, mistakes, pendingReviews, progress, questions, quizzes, type AnswerValue, type Tx } from "@/db";
import { gradeAnswer, isClose, passed } from "./grade";

export type Question = typeof questions.$inferSelect;
export const liveQuestions = (itemId: string) => db.select().from(questions).where(and(eq(questions.itemId, itemId), isNull(questions.deletedAt))).orderBy(asc(questions.position));

export async function openAttempt(userId: string, itemId: string) {
  const [a] = await db.select().from(attempts).where(and(eq(attempts.userId, userId), eq(attempts.itemId, itemId), isNull(attempts.submittedAt)));
  if (a && a.endsAt.getTime() <= Date.now()) { await finishAttempt(a.id, true); return null; }
  return a ?? null;
}

const complete = (tx: Tx, userId: string, itemId: string) =>
  tx.insert(progress).values({ userId, itemId, completedAt: new Date() })
    .onConflictDoUpdate({ target: [progress.userId, progress.itemId], set: { completedAt: sql`coalesce(${progress.completedAt}, now())` } });

/** تصحيح وتسليم. الوقت والدرجة من الخادم، والتكرار ما يسوي تسليمًا ثانيًا. */
export async function finishAttempt(attemptId: string, auto: boolean) {
  return db.transaction(async (tx) => {
    const [a] = await tx.update(attempts).set({ submittedAt: sql`least(now(), ${attempts.endsAt})`, auto }).where(and(eq(attempts.id, attemptId), isNull(attempts.submittedAt))).returning();
    if (!a) return null;
    const qs = a.questionIds.length ? await tx.select().from(questions).where(inArray(questions.id, a.questionIds)) : [];
    const [qz] = await tx.select().from(quizzes).where(eq(quizzes.itemId, a.itemId));
    let score = 0;
    for (const q of qs) {
      const value = (a.draft[q.id] ?? null) as AnswerValue;
      const ok = gradeAnswer(q, value);
      if (ok) score++;
      await tx.insert(answers).values({ attemptId: a.id, questionId: q.id, value, correct: ok });
      if (ok) await tx.update(mistakes).set({ resolvedAt: new Date() }).where(and(eq(mistakes.userId, a.userId), eq(mistakes.questionId, q.id), isNull(mistakes.resolvedAt)));
      else {
        await addMistake(tx, a.userId, q.id);
        if (isClose(q, value)) await tx.insert(pendingReviews).values({ questionId: q.id, userId: a.userId, attemptId: a.id, value });
      }
    }
    const win = passed(score, qs.length, qz?.passPercent ?? 60);
    await tx.update(attempts).set({ score, total: qs.length, passed: win }).where(eq(attempts.id, a.id));
    if (win) await complete(tx, a.userId, a.itemId);
    return { ...a, score, total: qs.length, passed: win };
  });
}
export const addMistake = (tx: Tx, userId: string, questionId: string) =>
  tx.insert(mistakes).values({ userId, questionId }).onConflictDoUpdate({
    target: [mistakes.userId, mistakes.questionId], set: { count: sql`${mistakes.count} + 1`, lastAt: new Date(), resolvedAt: null },
  });

/** بعد إضافة إجابة مقبولة: يعيد تصحيح الإجابات المعلّقة لنفس السؤال ويحدّث الدرجات والإكمال */
export async function regrade(questionId: string) {
  return db.transaction(async (tx) => {
    const [q] = await tx.select().from(questions).where(eq(questions.id, questionId));
    if (!q) return [];
    const pend = await tx.select().from(pendingReviews).where(and(eq(pendingReviews.questionId, questionId), eq(pendingReviews.status, "pending")));
    const fixed: { userId: string; itemId: string }[] = [];
    for (const p of pend) {
      if (!gradeAnswer(q, p.value)) continue;
      await tx.update(pendingReviews).set({ status: "accepted", reviewedAt: new Date() }).where(eq(pendingReviews.id, p.id));
      await tx.update(mistakes).set({ resolvedAt: new Date() }).where(and(eq(mistakes.userId, p.userId), eq(mistakes.questionId, questionId)));
      fixed.push({ userId: p.userId, itemId: q.itemId });
      if (!p.attemptId) continue;
      const [was] = await tx.update(answers).set({ correct: true }).where(and(eq(answers.attemptId, p.attemptId), eq(answers.questionId, questionId), eq(answers.correct, false))).returning();
      if (!was) continue;
      const [a] = await tx.update(attempts).set({ score: sql`${attempts.score} + 1` }).where(eq(attempts.id, p.attemptId)).returning();
      const [qz] = await tx.select().from(quizzes).where(eq(quizzes.itemId, a.itemId));
      if (!a.passed && passed(a.score, a.total, qz?.passPercent ?? 60)) {
        await tx.update(attempts).set({ passed: true }).where(eq(attempts.id, a.id));
        await complete(tx, a.userId, a.itemId);
      }
    }
    return fixed;
  });
}
export async function closeOverdue() {
  const l = await db.select({ id: attempts.id }).from(attempts).where(and(isNull(attempts.submittedAt), lt(attempts.endsAt, new Date()))).limit(500);
  for (const a of l) await finishAttempt(a.id, true);
  return l.length;
}
export const quizTitle = async (itemId: string) => (await db.select({ t: items.title }).from(items).where(eq(items.id, itemId)))[0]?.t ?? "";
