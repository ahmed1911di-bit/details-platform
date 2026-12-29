import { and, asc, desc, eq, inArray, isNull, or, sql, not } from "drizzle-orm";
import {
  bankExams,
  bankRuns,
  bankSaves,
  bankStats,
  courses,
  db,
  mistakes,
  questions,
  sections,
  type AnswerValue,
  type BankSec,
} from "@/db";
import type { Marks, Pool } from "./bank-types";
import { bad, missing } from "./api";
import type { User } from "./auth";
import { full, grade, needsJava, pubQ, reveal, solved, toBQ, type BQ } from "./bank-q";
import { owns, publicTree, type Course } from "./content";
import { judge } from "./jgrade";
import { kindOf, QKINDS, type Diff, type Level, type QKind } from "./labels";
import { addMistake } from "./quiz";

export type Run = typeof bankRuns.$inferSelect;
export type BankExam = typeof bankExams.$inferSelect;
type Full = typeof questions.$inferSelect;

/** سؤال بدون نصه: يكفي للعد والفلاتر واختيار الأسئلة */
export type Lite = {
  id: string;
  kind: QKind;
  chapter: number | null;
  level: Level;
  diff: Diff;
  fin: boolean;
  grp: string | null;
  gi: number;
};
/** أسئلة البنك اللي يشوفها الطالب. التشابتر المخفي من لوحة التحكم ما يطلع ولا يدخل في أي تدريب */
export async function bankList(courseId: string): Promise<Lite[]> {
  const l = await db
    .select({
      id: questions.id,
      type: questions.type,
      look: questions.look,
      chapter: questions.chapter,
      level: questions.level,
      diff: questions.diff,
      fin: questions.inFinal,
      grp: sql<string | null>`${questions.x}->>'grp'`,
      gi: sql<number>`coalesce((${questions.x}->>'gi')::int, 1)`,
    })
    .from(questions)
    .innerJoin(courses, eq(courses.id, questions.courseId))
    .where(
      and(
        eq(questions.courseId, courseId),
        isNull(questions.deletedAt),
        questions.live,
        or(
          isNull(questions.chapter),
          sql`not (coalesce(${courses.bankCtl}->'hide', '[]'::jsonb) @> to_jsonb(${questions.chapter}))`,
        ),
      ),
    )
    .orderBy(asc(questions.chapter), asc(questions.position), asc(questions.createdAt));
  return l.map(({ type, look, ...q }) => ({ ...q, kind: kindOf({ type, look }) }));
}
export const examsOf = (courseId: string, all = false) =>
  db
    .select()
    .from(bankExams)
    .where(and(eq(bankExams.courseId, courseId), all ? undefined : and(bankExams.live, not(examOff()))))
    .orderBy(asc(bankExams.position), asc(bankExams.createdAt));
/** ورقته مخفية من لوحة التحكم: الحل التفاعلي ينخفي معها */
export const examOff = () =>
  sql<boolean>`coalesce((select bool_and(item_off(p.item_id)) from past_exams p where p.bank_exam_id = ${bankExams.id}), false)`;
export const examSize = (e: { secs: BankSec[] }) => ({
  n: e.secs.reduce((n, s) => n + s.qs.length, 0),
  marks: round(e.secs.reduce((n, s) => n + s.qs.reduce((m, q) => m + q[1], 0), 0)),
});
export const round = (x: number) => Math.round(x * 100) / 100;
/** ترتيب التشابترات عند الطالب: اللي رتبه أحمد أول، والباقي بأرقامها */
export const sortChs = (l: number[], c: Pick<Course, "bankCtl">) => {
  const o = c.bankCtl.order ?? [],
    at = (n: number) => (o.includes(n) ? o.indexOf(n) : 1000 + n);
  return [...l].sort((a, b) => at(a) - at(b));
};
/** أسماء التشابترات من أقسام المادة نفسها، أو الاسم اللي كتبه أحمد للبنك */
export async function chapterNames(courseId: string, own?: Record<string, string>) {
  const l = await db
    .select({ n: sections.number, t: sections.title })
    .from(sections)
    .where(and(eq(sections.courseId, courseId), eq(sections.kind, "chapter")));
  const m = new Map<number, string>(
    l.flatMap((s) =>
      s.n === null
        ? []
        : [[s.n, s.t.replace(/^\s*(chapter|ch|تشابتر)\s*\d+\s*[-–—:|.]*\s*/i, "").trim()] as const],
    ),
  );
  for (const [n, t] of Object.entries(own ?? {})) if (t) m.set(+n, t);
  return m;
}
export const statsOf = async (userId: string, courseId: string) =>
  new Map(
    (
      await db
        .select({ id: bankStats.questionId, seen: bankStats.seen, ok: bankStats.ok })
        .from(bankStats)
        .innerJoin(questions, eq(questions.id, bankStats.questionId))
        .where(
          and(
            eq(bankStats.userId, userId),
            eq(questions.courseId, courseId),
            isNull(questions.deletedAt),
            questions.live,
          ),
        )
    ).map((s) => [s.id, s]),
  );

export const savedOf = async (userId: string) =>
  new Set(
    (await db.select({ id: bankSaves.questionId }).from(bankSaves).where(eq(bankSaves.userId, userId))).map(
      (x) => x.id,
    ),
  );

/** مكان الرجوع للشرح: قسم التشابتر مفتوح في صفحة المادة، وإذا ما نزل له قسم فالمادة نفسها */
export async function lessonsAt(c: Course, ch?: number | null) {
  const s =
    ch === undefined || ch === null
      ? undefined
      : (await publicTree(c)).sections.find((x) => x.kind === "chapter" && x.number === ch);
  return s
    ? { href: `/courses/${c.slug}?open=${s.id}`, label: `شرح Chapter ${ch}` }
    : { href: `/courses/${c.slug}`, label: `صفحة ${c.name}` };
}

/* ---------- الدخول ---------- */
export type Gate = { own: boolean; free: Set<number> };
export async function gate(user: User | null, c: Course): Promise<Gate> {
  return { own: await owns(user, c.id), free: new Set(c.bankFree) };
}
/** المشترك يفتح كل شيء، وغيره التشابترات المجانية بس */
export const opens = (g: Gate, ch: number | null) => g.own || (ch !== null && g.free.has(ch));

/** عدد الأسئلة المفتوحة له، مجموعة حسب التشابتر والنوع والصعوبة والمصدر */
export function poolOf(l: Lite[], g: Gate) {
  const pool: Pool = [];
  for (const x of l) {
    if (x.chapter === null || !opens(g, x.chapter)) continue;
    const k = { ch: x.chapter, kind: x.kind, diff: x.diff, top: x.level === "top", fin: x.fin },
      old = pool.find(
        (p) => p.ch === k.ch && p.kind === k.kind && p.diff === k.diff && p.top === k.top && p.fin === k.fin,
      );
    if (old) old.n++;
    else pool.push({ ...k, n: 1 });
  }
  return pool;
}
/* ---------- اختيار الأسئلة ---------- */
const shuffle = <T>(l: T[]) => {
  const a = [...l];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const parts = (all: Lite[]) => {
  const m = new Map<string, Lite[]>();
  for (const q of all)
    if (q.grp)
      m.set(
        q.grp,
        [...(m.get(q.grp) ?? []), q].sort((a, b) => a.gi - b.gi),
      );
  return m;
};
/** يرتب حسب النوع، وأجزاء السؤال الواحد ورا بعض */
export function inOrder(ids: Set<string>, all: Lite[]) {
  const groups = parts(all),
    out: string[] = [],
    left = new Set(ids);
  const l = all.filter((q) => ids.has(q.id)).sort((a, b) => QKINDS.indexOf(a.kind) - QKINDS.indexOf(b.kind));
  for (const q of l) {
    if (!left.has(q.id)) continue;
    for (const p of q.grp ? groups.get(q.grp)! : [q]) if (left.delete(p.id)) out.push(p.id);
  }
  return out;
}
const RANK = { top: 0, mid: 1, low: 2 };
/** يبدأ باللي ما مرّ على الطالب، والأهم أول، ويوزع على التشابترات والأنواع */
export function pick(pool: Lite[], n: number, seen: Map<string, { seen: number }>) {
  const groups = parts(pool),
    piles = new Map<string, Lite[]>(),
    order = (q: Lite) => (seen.get(q.id)?.seen ?? 0) * 3 + RANK[q.level];
  for (const q of shuffle(pool).sort((a, b) => order(a) - order(b))) {
    const k = `${q.chapter}:${q.kind}`;
    piles.set(k, [...(piles.get(k) ?? []), q]);
  }
  const out = new Set<string>(),
    late: string[] = [],
    keys = shuffle([...piles.keys()]);
  while (out.size < n) {
    let any = false;
    for (const k of keys) {
      if (out.size >= n) break;
      const p = piles.get(k)!;
      let q = p.shift();
      while (q && out.has(q.id)) q = p.shift();
      if (!q) continue;
      any = true;
      const g = q.grp ? groups.get(q.grp)! : [q];
      if (out.size + g.length <= n) g.forEach((x) => out.add(x.id));
      else late.push(...g.map((x) => x.id));
    }
    if (!any) break;
  }
  for (const x of late) if (out.size < n) out.add(x);
  return inOrder(out, pool);
}
/** تقدير وقت السؤال بالدقائق */
export const MINUTES: Record<QKind, number> = {
  mcq: 1.2,
  tf: 0.7,
  scn: 1.2,
  multi: 1.5,
  output: 4,
  error: 3,
  complete: 9,
  code: 9,
  essay: 5,
};

/* ---------- المحاولة ---------- */
export async function myRun(userId: string, id: string): Promise<Run> {
  const [r] = await db
    .select()
    .from(bankRuns)
    .where(and(eq(bankRuns.id, id), eq(bankRuns.userId, userId)));
  if (!r) throw missing("الاختبار غير موجود");
  return r;
}
export const openRun = async (userId: string, courseId: string) =>
  (
    await db
      .select()
      .from(bankRuns)
      .where(and(eq(bankRuns.userId, userId), eq(bankRuns.courseId, courseId), isNull(bankRuns.doneAt)))
      .orderBy(desc(bankRuns.startedAt))
      .limit(1)
  )[0] ?? null;
export async function startRun(v: typeof bankRuns.$inferInsert) {
  if (!v.qs.length) throw bad("ما فيه أسئلة بهذا الاختيار");
  return db.transaction(async (tx) => {
    await tx
      .delete(bankRuns)
      .where(and(eq(bankRuns.userId, v.userId), eq(bankRuns.courseId, v.courseId), isNull(bankRuns.doneAt)));
    const [r] = await tx
      .insert(bankRuns)
      .values({ ...v, total: round(v.qs.reduce((n, q) => n + q[1], 0)) })
      .returning({ id: bankRuns.id });
    return r.id;
  });
}
export const questionsOf = async (ids: string[]) =>
  new Map<string, Full>(
    ids.length
      ? (await db.select().from(questions).where(inArray(questions.id, ids))).map((q) => [q.id, q])
      : [],
  );
/** أجزاء السؤال اللي قبل هذا، محلولة، عشان يكمل عليها */
async function before(qs: Full[]) {
  const g = [...new Set(qs.flatMap((q) => (q.x.grp ? [q.x.grp] : [])))];
  const all = g.length
    ? await db
        .select()
        .from(questions)
        .where(
          and(inArray(sql`${questions.x}->>'grp'`, g), isNull(questions.deletedAt), isNull(questions.itemId)),
        )
    : [];
  return (q: Full) => {
    if (!q.x.grp) return { gi: 0, gn: 0, prev: [] as string[] };
    const l = all
      .filter((x) => x.x.grp === q.x.grp && x.courseId === q.courseId)
      .sort((a, b) => (a.x.gi ?? 1) - (b.x.gi ?? 1));
    return {
      gi: l.findIndex((x) => x.id === q.id) + 1,
      gn: l.length,
      prev: l.filter((x) => (x.x.gi ?? 1) < (q.x.gi ?? 1)).map((x) => solved(toBQ(x))),
    };
  };
}
export async function runView(r: Run) {
  const by = await questionsOf(r.qs.map((q) => q[0])),
    [part, saved] = await Promise.all([before([...by.values()]), savedOf(r.userId)]),
    whole = r.secs.length > 1;
  return r.qs.flatMap(([id, pts, sec], i) => {
    const q = by.get(id);
    if (!q) return [];
    const m = r.marks[i],
      p = part(q);
    return [
      {
        i,
        pts,
        sec,
        q: { ...pubQ(q), points: 1, auto: "self" as const },
        chapter: q.chapter,
        top: q.level === "top",
        diff: q.diff,
        saved: saved.has(id),
        // في الاختبار الكامل ما فيه تلميح، مثل القاعة
        hint: whole ? "" : q.hint,
        sources: q.sources,
        gi: p.gi,
        gn: p.gn,
        prev: whole ? [] : p.prev,
        r: m || r.doneAt ? reveal(toBQ(q), r.ans[i], m ?? { s: 0, p: 0 }) : null,
      },
    ];
  });
}
export type RunItem = Awaited<ReturnType<typeof runView>>[number];

/** يصحح سؤال، ويشغّله على Java إذا يحتاج */
export async function check(q: BQ, a: AnswerValue): Promise<Marks> {
  let m: Partial<Marks> = {};
  if (needsJava(q, a, grade(q, a))) m = await judge(q, a);
  const g = grade(q, a, m);
  return { ...m, s: g.s, p: g.p };
}
/** نتيجة سؤال. سؤال من اختبار قصير (داخل اختبار أخطائي): صح ينشال من أخطائي، وغلط يبقى فيها */
export const count1 = async (userId: string, q: { id: string; itemId: string | null }, s: number) => {
  if (q.itemId) {
    if (!full(s)) return db.transaction((tx) => addMistake(tx, userId, q.id)).then(() => {});
    return void (await db
      .update(mistakes)
      .set({ resolvedAt: new Date() })
      .where(and(eq(mistakes.userId, userId), eq(mistakes.questionId, q.id), isNull(mistakes.resolvedAt))));
  }
  await db
    .insert(bankStats)
    .values({ userId, questionId: q.id, seen: 1, sum: s, ok: full(s) })
    .onConflictDoUpdate({
      target: [bankStats.userId, bankStats.questionId],
      set: {
        seen: sql`${bankStats.seen} + 1`,
        sum: sql`${bankStats.sum} + ${s}`,
        ok: full(s),
        lastAt: new Date(),
      },
    });
};
/** يضيف مفتاحًا لعمود jsonb بدون ما يمسح اللي انحفظ في نفس اللحظة */
export const patch = (col: typeof bankRuns.ans | typeof bankRuns.marks, v: Record<string, unknown>) =>
  sql`${col} || ${JSON.stringify(v)}::jsonb`;
const scoreOf = (r: Pick<Run, "qs" | "marks">) =>
  round(r.qs.reduce((n, q, i) => n + (r.marks[i]?.s ?? 0) * q[1], 0));
export async function rescore(id: string) {
  const [r] = await db.select().from(bankRuns).where(eq(bankRuns.id, id));
  await db
    .update(bankRuns)
    .set({ score: scoreOf(r) })
    .where(eq(bankRuns.id, id));
}
/** يقفل المحاولة ويصحح الباقي. لو انقطع التصحيح في النص يكمله لما تنفتح النتيجة */
export async function finishRun(r: Run) {
  const [mine] = await db
    .update(bankRuns)
    .set({
      doneAt: r.limitSec
        ? sql`least(now(), ${bankRuns.startedAt} + make_interval(secs => ${r.limitSec}))`
        : new Date(),
    })
    .where(and(eq(bankRuns.id, r.id), isNull(bankRuns.doneAt)))
    .returning();
  if (mine) await gradeRest(mine);
}
export const halfDone = (r: Run) =>
  !!r.doneAt && r.qs.some((_, i) => !r.marks[i]) && Date.now() - r.doneAt.getTime() > 45_000;
export async function gradeRest(r: Run) {
  const by = await questionsOf(r.qs.map((q) => q[0])),
    todo = r.qs.map((q, i) => ({ i, q: by.get(q[0]) })).filter((x) => x.q && !r.marks[x.i]),
    got: Record<string, Marks> = {};
  const work = async () => {
    for (let x = todo.shift(); x; x = todo.shift()) {
      const m = await check(toBQ(x.q!), r.ans[x.i] ?? null);
      got[x.i] = m;
      await count1(r.userId, x.q!, m.s);
    }
  };
  await Promise.all([work(), work(), work()]);
  await db
    .update(bankRuns)
    .set({ marks: patch(bankRuns.marks, got), score: scoreOf({ qs: r.qs, marks: { ...r.marks, ...got } }) })
    .where(eq(bankRuns.id, r.id));
}
export const late = (r: Run) =>
  !!r.limitSec && !r.doneAt && r.startedAt.getTime() + r.limitSec * 1000 + 3000 < Date.now();
export const pastRuns = (userId: string, courseId: string) =>
  db
    .select({
      id: bankRuns.id,
      key: bankRuns.key,
      title: bankRuns.title,
      score: bankRuns.score,
      total: bankRuns.total,
      doneAt: bankRuns.doneAt,
    })
    .from(bankRuns)
    .where(
      and(eq(bankRuns.userId, userId), eq(bankRuns.courseId, courseId), sql`${bankRuns.doneAt} is not null`),
    )
    .orderBy(desc(bankRuns.doneAt))
    .limit(200);
