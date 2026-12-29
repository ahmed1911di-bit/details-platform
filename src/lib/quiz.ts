import { and, asc, eq, inArray, isNull, lt, sql, ne, not } from "drizzle-orm";
import {
  answers,
  attempts,
  db,
  items,
  mistakes,
  pendingReviews,
  progress,
  questions,
  quizzes,
  users,
  type AnswerValue,
  type Tx,
  itemOff,
} from "@/db";
import { full, grade, needsJava, toBQ } from "./bank-q";
import type { Marks } from "./bank-types";
import { javaOn, judge } from "./jgrade";
import { gradeAnswer, isBlank, isClose, manual } from "./grade";

export type Question = typeof questions.$inferSelect;
export const liveQuestions = (itemId: string) =>
  db
    .select()
    .from(questions)
    .where(and(eq(questions.itemId, itemId), isNull(questions.deletedAt)))
    .orderBy(asc(questions.position));

/** اختبار بدون مؤقت: ينتهي لما يسلّم الطالب بس */
export const UNTIMED = 3650 * 864e5;
export const totalOf = (qs: Pick<Question, "points">[]) => qs.reduce((n, q) => n + q.points, 0);

export async function openAttempt(userId: string, itemId: string) {
  const [a] = await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.userId, userId), eq(attempts.itemId, itemId), isNull(attempts.submittedAt)));
  if (a && a.endsAt.getTime() <= Date.now()) {
    await finishAttempt(a.id, true);
    return null;
  }
  return a ?? null;
}

export const completeItem = (tx: Tx, userId: string, itemId: string) =>
  tx
    .insert(progress)
    .values({ userId, itemId, completedAt: new Date() })
    .onConflictDoUpdate({
      target: [progress.userId, progress.itemId],
      set: { completedAt: sql`coalesce(${progress.completedAt}, now())` },
    });

/** تصحيح وتسليم. الوقت والدرجة من الخادم، والتكرار ما يسوي تسليمًا ثانيًا. */
export async function finishAttempt(attemptId: string, auto: boolean) {
  return db.transaction(async (tx) => {
    const [a] = await tx
      .update(attempts)
      .set({ submittedAt: sql`least(now(), ${attempts.endsAt})`, auto })
      .where(and(eq(attempts.id, attemptId), isNull(attempts.submittedAt)))
      .returning();
    if (!a) return null;
    const qs = a.questionIds.length
      ? await tx.select().from(questions).where(inArray(questions.id, a.questionIds))
      : [];
    const [who] = await tx.select({ role: users.role }).from(users).where(eq(users.id, a.userId)),
      real = who?.role === "student"; // تجربة الإدارة ما تروح للمراجعة
    let score = 0,
      pending = 0;
    for (const q of qs) {
      const value = (a.draft[q.id] ?? null) as AnswerValue;
      const ok = gradeAnswer(q, value) || (!!q.x.errs && full(grade(toBQ(q), value).s));
      if (manual(q.type)) {
        // المدرس يصححه بنفسه، وما يدخل في «أخطائي»
        const wait = !isBlank(q.type, value);
        await tx
          .insert(answers)
          .values({ attemptId: a.id, questionId: q.id, value, correct: false, pending: wait });
        if (wait) {
          pending++;
          if (real)
            await tx
              .insert(pendingReviews)
              .values({ questionId: q.id, userId: a.userId, attemptId: a.id, value });
        }
        continue;
      }
      if (ok) score += q.points;
      await tx
        .insert(answers)
        .values({ attemptId: a.id, questionId: q.id, value, correct: ok, points: ok ? q.points : 0 });
      if (ok)
        await tx
          .update(mistakes)
          .set({ resolvedAt: new Date() })
          .where(
            and(eq(mistakes.userId, a.userId), eq(mistakes.questionId, q.id), isNull(mistakes.resolvedAt)),
          );
      else {
        await addMistake(tx, a.userId, q.id);
        if (real && isClose(q, value))
          await tx
            .insert(pendingReviews)
            .values({ questionId: q.id, userId: a.userId, attemptId: a.id, value });
      }
    }
    await tx
      .update(attempts)
      .set({ score, total: totalOf(qs), pending })
      .where(eq(attempts.id, a.id));
    // يكتمل بالحل مهما كانت الدرجة، إلا إذا تسلّم فاضي
    if (qs.some((q) => !isBlank(q.type, a.draft[q.id]))) await completeItem(tx, a.userId, a.itemId);
    return { ...a, score, total: totalOf(qs), pending };
  });
}
export const addMistake = (tx: Tx, userId: string, questionId: string) =>
  tx
    .insert(mistakes)
    .values({ userId, questionId })
    .onConflictDoUpdate({
      target: [mistakes.userId, mistakes.questionId],
      set: { count: sql`${mistakes.count} + 1`, lastAt: new Date(), resolvedAt: null },
    });

/** بعد التسليم: نجرب على Java الأكواد، والإجابات اللي ما طابقت النص. إذا ما ردت Java يبقى التصحيح مثل ما هو */
export async function javaPass(attemptId: string) {
  if (!javaOn()) return;
  const l = await db
    .select({ x: answers, q: questions, userId: attempts.userId })
    .from(answers)
    .innerJoin(questions, eq(questions.id, answers.questionId))
    .innerJoin(attempts, eq(attempts.id, answers.attemptId))
    .where(and(eq(answers.attemptId, attemptId), eq(answers.correct, false), isNull(answers.auto)));
  const todo = l.filter(({ x, q }) => {
    const b = toBQ(q);
    return q.type === "code"
      ? x.pending && (!!q.x.jt || q.x.ro != null)
      : needsJava(b, x.value, grade(b, x.value));
  });
  const work = async () => {
    for (let r = todo.shift(); r; r = todo.shift()) {
      const { x, q, userId } = r,
        b = toBQ(q),
        m = await judge(b, x.value);
      if (m.off) continue;
      const g = grade(b, x.value, m),
        auto: Marks = { ...m, s: g.s, p: g.p };
      if (g.p) continue; // يحتاج عين المدرس
      const points = full(g.s)
        ? q.points
        : q.type === "code" || (q.x.errs?.length ?? 0) > 1
          ? Math.min(q.points - 1, Math.round(g.s * q.points))
          : 0;
      await db.transaction(async (tx) => {
        const [was] = await tx
          .update(answers)
          .set({ auto, points, correct: points === q.points, pending: false })
          .where(and(eq(answers.attemptId, attemptId), eq(answers.questionId, q.id), isNull(answers.auto)))
          .returning();
        if (!was) return;
        await tx
          .update(attempts)
          .set({
            score: sql`${attempts.score} + ${points - x.points}`,
            ...(x.pending && { pending: sql`greatest(0, ${attempts.pending} - 1)` }),
          })
          .where(eq(attempts.id, attemptId));
        if (points === q.points) {
          await tx
            .update(mistakes)
            .set({ resolvedAt: new Date() })
            .where(and(eq(mistakes.userId, userId), eq(mistakes.questionId, q.id)));
          if (q.type !== "code")
            await tx
              .update(pendingReviews)
              .set({ status: "accepted", reviewedAt: new Date() })
              .where(and(eq(pendingReviews.attemptId, attemptId), eq(pendingReviews.questionId, q.id)));
        }
      });
    }
  };
  await Promise.all([work(), work(), work()]);
}

/** بعد إضافة إجابة مقبولة: يعيد تصحيح الإجابات المعلّقة لنفس السؤال ويحدّث الدرجات والإكمال */
export async function regrade(questionId: string) {
  return db.transaction(async (tx) => {
    const [q] = await tx.select().from(questions).where(eq(questions.id, questionId));
    if (!q) return [];
    const pend = await tx
      .select()
      .from(pendingReviews)
      .where(and(eq(pendingReviews.questionId, questionId), eq(pendingReviews.status, "pending")));
    const fixed: { userId: string; itemId: string }[] = [];
    for (const p of pend) {
      if (!gradeAnswer(q, p.value)) continue;
      await tx
        .update(pendingReviews)
        .set({ status: "accepted", reviewedAt: new Date() })
        .where(eq(pendingReviews.id, p.id));
      await tx
        .update(mistakes)
        .set({ resolvedAt: new Date() })
        .where(and(eq(mistakes.userId, p.userId), eq(mistakes.questionId, questionId)));
      fixed.push({ userId: p.userId, itemId: q.itemId! });
      if (!p.attemptId) continue;
      const [was] = await tx
        .update(answers)
        .set({ correct: true, points: q.points })
        .where(
          and(
            eq(answers.attemptId, p.attemptId),
            eq(answers.questionId, questionId),
            eq(answers.correct, false),
          ),
        )
        .returning();
      if (!was) continue;
      await tx
        .update(attempts)
        .set({ score: sql`${attempts.score} + ${q.points}` })
        .where(eq(attempts.id, p.attemptId));
    }
    return fixed;
  });
}
/** تصحيح سؤال كود: الدرجة والملاحظة من المدرس */
export async function gradeCode(reviewId: string, points: number, feedback: string) {
  return db.transaction(async (tx) => {
    const [p] = await tx
      .select()
      .from(pendingReviews)
      .where(and(eq(pendingReviews.id, reviewId), eq(pendingReviews.status, "pending")))
      .for("update");
    const [q] = p ? await tx.select().from(questions).where(eq(questions.id, p.questionId)) : [];
    if (!p?.attemptId || !q || !manual(q.type)) return null;
    const got = Math.min(points, q.points),
      all = got === q.points;
    const [now] = await tx
      .select()
      .from(answers)
      .where(and(eq(answers.attemptId, p.attemptId), eq(answers.questionId, q.id)));
    await tx
      .update(pendingReviews)
      .set({ status: all ? "accepted" : "rejected", reviewedAt: new Date() })
      .where(eq(pendingReviews.id, p.id));
    await tx
      .update(answers)
      .set({ points: got, correct: all, pending: false, feedback })
      .where(and(eq(answers.attemptId, p.attemptId), eq(answers.questionId, q.id)));
    const [a] = await tx
      .update(attempts)
      .set({
        // ممكن Java عطته درجة قبل، فنحسب الفرق
        score: sql`${attempts.score} + ${got - (now?.points ?? 0)}`,
        ...(now?.pending !== false && { pending: sql`greatest(0, ${attempts.pending} - 1)` }),
      })
      .where(eq(attempts.id, p.attemptId))
      .returning();
    return { a, q, got };
  });
}
export async function closeOverdue() {
  const l = await db
    .select({ id: attempts.id })
    .from(attempts)
    .where(and(isNull(attempts.submittedAt), lt(attempts.endsAt, new Date())))
    .limit(500);
  for (const a of l) await finishAttempt(a.id, true);
  return l.length;
}
export const quizTitle = async (itemId: string) =>
  (await db.select({ t: items.title }).from(items).where(eq(items.id, itemId)))[0]?.t ?? "";
/** عناوين الدروس المرتبطة بمجموعة أسئلة بطلب واحد */
export const lessonFinder = async (qs: Pick<Question, "lessonIds">[]) => {
  const l = await lessonsOf([...new Set(qs.flatMap((q) => q.lessonIds))]);
  return (q: Pick<Question, "lessonIds">) =>
    q.lessonIds.map((i) => l.find((x) => x.id === i)).filter((x) => !!x);
};
/** الدروس اللي تشرح فكرة السؤال */
export const lessonsOf = async (ids: string[]) => {
  if (!ids.length) return [];
  const l = await db
    .select({ id: items.id, title: items.title })
    .from(items)
    .where(and(inArray(items.id, ids), ne(items.status, "draft"), not(itemOff())));
  return ids.map((i) => l.find((x) => x.id === i)).filter((x) => !!x);
};
