import { and, eq, isNull, sql, getTableColumns } from "drizzle-orm";
import { z } from "zod";
import { bankExams, bankRuns, bankSaves, bankStats, db, mistakes, questions } from "@/db";
import { bad, forbidden, missing } from "@/lib/api";
import {
  bankList,
  check,
  count1,
  finishRun,
  gate,
  inOrder,
  late,
  myRun,
  opens,
  patch,
  pick,
  questionsOf,
  rescore,
  savedOf,
  startRun,
  statsOf,
  examOff,
} from "@/lib/bank";
import { emptyA, full, grade, reveal, toBQ } from "@/lib/bank-q";
import type { User } from "@/lib/auth";
import { courseById } from "@/lib/content";
import { DIFF_KEYS, QKINDS } from "@/lib/labels";
import { mistakesOf } from "@/lib/mistakes";
import { limit } from "@/lib/ratelimit";
import { answer } from "./answer";
import { action } from "./define";

const id = z.uuid("معرّف غير صحيح");
const theCourse = async (i: string) => {
  const c = await courseById(i);
  if (!c) throw missing("المادة غير موجودة");
  return c;
};
const LOCKED = "هذا الجزء للمشتركين في المادة";

/** يبدأ تدريب من البنك: تشابتر، أو خليط يختاره، أو سيناريوهات، أو أخطاؤه، أو اللي حفظها */
export const bankStart = action(
  "user",
  z.object({
    courseId: id,
    mode: z.enum(["ch", "mix", "scn", "bad", "saved"]),
    chs: z.array(z.number().int().min(0).max(99)).max(40).default([]),
    kinds: z.array(z.enum(QKINDS)).max(QKINDS.length).default([]),
    diffs: z.array(z.enum(DIFF_KEYS)).max(3).default([]),
    from: z.enum(["all", "top", "final"]).default("all"),
    n: z.number().int().min(1).max(400).default(15),
    minutes: z.number().int().min(1).max(300).nullable().default(null),
  }),
  async (v, user) => {
    const c = await theCourse(v.courseId),
      g = await gate(user, c),
      [all, seen, kept] = await Promise.all([bankList(c.id), statsOf(user.id, c.id), savedOf(user.id)]),
      mine = v.mode === "bad" || v.mode === "saved";
    const pool = all.filter(
      (q) =>
        opens(g, q.chapter) &&
        (mine
          ? (v.mode === "bad" ? seen.get(q.id)?.ok === false : kept.has(q.id)) &&
            (!v.chs.length || v.chs.includes(q.chapter ?? 0))
          : q.chapter !== null &&
            (v.mode === "scn" || v.chs.includes(q.chapter)) &&
            (v.mode === "scn" ? q.kind === "scn" : v.kinds.includes(q.kind)) &&
            (!v.diffs.length || v.diffs.includes(q.diff)) &&
            (v.from === "all" || (v.from === "top" ? q.level === "top" : q.fin))),
    );
    if (!pool.length)
      throw v.mode === "bad"
        ? bad("ما عندك أخطاء هنا")
        : v.mode === "saved"
          ? bad("ما حفظت أسئلة للحين")
          : g.own
            ? bad("ما فيه أسئلة بهذا الاختيار")
            : forbidden(LOCKED);
    const ids = mine ? inOrder(new Set(pool.map((q) => q.id)), pool) : pick(pool, v.n, seen);
    return {
      id: await startRun({
        userId: user.id,
        courseId: c.id,
        key: v.mode === "ch" ? `ch:${v.chs[0]}` : v.mode,
        title:
          v.mode === "ch"
            ? `Chapter ${v.chs[0]}`
            : { mix: "اختبار من اختيارك", scn: "أسئلة السيناريو", bad: "أخطائي", saved: "أسئلة حفظتها" }[
                v.mode
              ],
        secs: [""],
        qs: ids.map((i) => [i, 1, 0]),
        limitSec: v.minutes ? v.minutes * 60 : null,
      }),
    };
  },
);
/** اختبار من أخطائه في تشابتر واحد (أو كل المادة): أسئلة الاختبارات القصيرة والبنك سوا */
export const mistakeStart = action(
  "student",
  z.object({ courseId: id, key: z.string().max(60).default("") }),
  async ({ courseId, key }, user) => {
    const l = (await mistakesOf(user)).filter((g) => g.course.id === courseId && (!key || g.key === key)),
      qs = l.flatMap((g) => g.open).slice(0, 200);
    if (!qs.length) throw bad("ما عندك أخطاء هنا، ممتاز");
    return {
      id: await startRun({
        userId: user.id,
        courseId,
        key: "mis",
        title: key ? `أخطائي: ${l[0].title}` : "كل أخطائي",
        secs: [""],
        qs: qs.map((m) => [m.q.id, 1, 0]),
      }),
    };
  },
);
export const bankExamStart = action(
  "user",
  z.object({ examId: id, minutes: z.number().int().min(1).max(300).nullable().default(null) }),
  async ({ examId, minutes }, user) => {
    const [e] = await db
      .select({ ...getTableColumns(bankExams), off: examOff() })
      .from(bankExams)
      .where(eq(bankExams.id, examId));
    if (!e) throw missing("الاختبار غير موجود");
    const c = await theCourse(e.courseId),
      g = await gate(user, c);
    if ((!e.live || e.off) && !(g.own && user.role !== "student") && !user.preview)
      throw missing("الاختبار غير موجود");
    if (!g.own && !e.isFree) throw forbidden(LOCKED);
    const by = await questionsOf(e.secs.flatMap((s) => s.qs.map((q) => q[0])));
    return {
      id: await startRun({
        userId: user.id,
        courseId: c.id,
        key: `exam:${e.id}`,
        title: e.title,
        secs: e.secs.map((s) => s.t),
        qs: e.secs.flatMap((s, k) =>
          s.qs.flatMap((q): [string, number, number][] => {
            const x = by.get(q[0]);
            return x && !x.deletedAt ? [[q[0], q[1], k]] : [];
          }),
        ),
        limitSec: minutes ? minutes * 60 : null,
      }),
    };
  },
);
/** يحفظ السؤال عشان يرجع له وقت المراجعة، أو يشيله */
export const bankKeep = action("user", z.object({ id, on: z.boolean() }), async ({ id, on }, user) => {
  const [q] = await db.select().from(questions).where(eq(questions.id, id));
  if (!q?.courseId || q.deletedAt) throw missing("السؤال غير موجود");
  if (on) await db.insert(bankSaves).values({ userId: user.id, questionId: id }).onConflictDoNothing();
  else await db.delete(bankSaves).where(and(eq(bankSaves.userId, user.id), eq(bankSaves.questionId, id)));
  return { on };
});
/** إعادة اللي غلط فيه في محاولة سابقة */
export const bankRetry = action("user", z.object({ id }), async ({ id }, user) => {
  const r = await myRun(user.id, id),
    qs = r.qs.filter((_, i) => !full(r.marks[i]?.s ?? 0));
  if (!qs.length) throw bad("ما عندك أخطاء هنا، ممتاز");
  return {
    id: await startRun({
      userId: user.id,
      courseId: r.courseId,
      key: "again",
      title: `إعادة: ${r.title.replace(/^إعادة: /, "")}`,
      secs: [""],
      qs: qs.map((q) => [q[0], 1, 0]),
    }),
  };
});

const at = z.number().int().min(0).max(500);
const openOne = async (user: User, runId: string, i: number) => {
  const r = await myRun(user.id, runId);
  if (r.doneAt) throw bad("هذا الاختبار انتهى. حدّث الصفحة.");
  if (!r.qs[i]) throw missing("السؤال غير موجود");
  if (late(r)) {
    await finishRun(r);
    throw bad("انتهى الوقت. حدّث الصفحة وتطلع لك النتيجة.");
  }
  const q = (await questionsOf([r.qs[i][0]])).get(r.qs[i][0]);
  if (!q) throw missing("السؤال انحذف");
  return { r, q: toBQ(q), row: q };
};
/** يحفظ الإجابات ومكانه، عشان يكمل من أي جهاز */
export const bankSave = action(
  "user",
  z.object({ id, at, ans: z.record(z.string().regex(/^\d{1,3}$/), answer).default({}) }),
  async ({ id, at, ans }, user) => {
    const [r] = await db
      .update(bankRuns)
      .set({ at, ...(Object.keys(ans).length && { ans: patch(bankRuns.ans, ans) }) })
      .where(and(eq(bankRuns.id, id), eq(bankRuns.userId, user.id), isNull(bankRuns.doneAt)))
      .returning({ id: bankRuns.id });
    return { saved: !!r };
  },
);
/** «شوف الجواب»: يصحح السؤال ويكشف جوابه وشرحه */
export const bankCheck = action(
  "user",
  z.object({ id, i: at, value: answer }),
  async ({ id, i, value }, user) => {
    await limit(`bank:${user.id}`, 90, 60);
    const { r, q, row } = await openOne(user, id, i);
    if (r.marks[i]) return { r: reveal(q, r.ans[i], r.marks[i]) }; // ضغطة ثانية
    const m = await check(q, value);
    await db
      .update(bankRuns)
      .set({ ans: patch(bankRuns.ans, { [i]: value }), marks: patch(bankRuns.marks, { [i]: m }), at: i })
      .where(and(eq(bankRuns.id, r.id), isNull(bankRuns.doneAt)));
    await count1(user.id, row, m.s);
    return { r: reveal(q, value, m) };
  },
);
/** يحل السؤال نفسه مرة ثانية */
export const bankAgain = action("user", z.object({ id, i: at }), async ({ id, i }, user) => {
  const { r } = await openOne(user, id, i);
  await db
    .update(bankRuns)
    .set({ marks: sql`${bankRuns.marks} - ${String(i)}` })
    .where(eq(bankRuns.id, r.id));
  return { ok: true };
});
/** الطالب يقارن بنفسه ويعدّل تصحيح إجابته */
export const bankMark = action(
  "user",
  z.object({
    id,
    i: at,
    me: z.record(z.string().regex(/^\d{1,2}$/), z.boolean()).optional(),
    rub: z.array(z.number().int().min(0).max(40)).max(41).optional(),
  }),
  async ({ id, i, me, rub }, user) => {
    const r = await myRun(user.id, id),
      was = r.marks[i],
      row = was && (await questionsOf([r.qs[i][0]])).get(r.qs[i][0]);
    if (!was || !row) throw missing("السؤال غير موجود");
    const q = toBQ(row);
    if (emptyA(q.type, r.ans[i])) throw bad("ما جاوبت على هذا السؤال");
    const next = { ...was, ...(me && { me }), ...(rub && { rub }) },
      g = grade(q, r.ans[i], next),
      m = { ...next, s: g.s, p: g.p };
    await db
      .update(bankRuns)
      .set({ marks: patch(bankRuns.marks, { [i]: m }) })
      .where(eq(bankRuns.id, r.id));
    // الأسئلة اللي يصححها بنفسه: صح ينشال من أخطائي، وإذا رجّعها غلط ترجع
    if (row.itemId)
      await db
        .update(mistakes)
        .set({ resolvedAt: full(g.s) ? new Date() : null })
        .where(and(eq(mistakes.userId, user.id), eq(mistakes.questionId, q.id)));
    await db
      .update(bankStats)
      .set({ ok: full(g.s), sum: sql`${bankStats.sum} + ${g.s - was.s}` })
      .where(and(eq(bankStats.userId, user.id), eq(bankStats.questionId, q.id)));
    await rescore(r.id);
    return { r: reveal(q, r.ans[i], m) };
  },
);
export const bankNoTimer = action("user", z.object({ id }), async ({ id }, user) => {
  await db
    .update(bankRuns)
    .set({ limitSec: null })
    .where(and(eq(bankRuns.id, id), eq(bankRuns.userId, user.id), isNull(bankRuns.doneAt)));
  return { ok: true };
});
export const bankFinish = action(
  "user",
  z.object({ id, ans: z.record(z.string().regex(/^\d{1,3}$/), answer).default({}) }),
  async ({ id, ans }, user) => {
    let r = await myRun(user.id, id);
    if (r.doneAt) return { ok: true };
    if (!late(r) && Object.keys(ans).length) {
      await db
        .update(bankRuns)
        .set({ ans: patch(bankRuns.ans, ans) })
        .where(and(eq(bankRuns.id, id), isNull(bankRuns.doneAt)));
      r = await myRun(user.id, id);
    }
    await finishRun(r);
    return { ok: true };
  },
);
