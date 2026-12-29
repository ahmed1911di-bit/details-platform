import { and, asc, eq, inArray, isNull, max, sql } from "drizzle-orm";
import { z } from "zod";
import { bankExams, courses, db, items, pics, questions, quizzes } from "@/db";
import { bad, forbidden, missing } from "@/lib/api";
import { audit } from "@/lib/audit";
import { questionsN } from "@/lib/fmt";
import { javaOn, tryQuestion } from "@/lib/jgrade";
import { cleanCode } from "@/lib/java";
import { toBQ } from "@/lib/bank-q";
import { DIFF_KEYS, DIFFS, EXAM_KINDS, LEVEL_KEYS, LEVELS } from "@/lib/labels";
import { can } from "@/lib/perms";
import { build, contentOf, qBody, spread } from "@/lib/question";
import { readSheet, warm } from "@/lib/question-sheet";
import { limit } from "@/lib/ratelimit";
import { action } from "./define";

const id = z.uuid("معرّف غير صحيح");
const bank = { perm: "bank" } as const;
const one = <T>(r: T[], m?: string): T => {
  if (!r[0]) throw missing(m);
  return r[0];
};
const theCourse = async (i: string) =>
  one(await db.select().from(courses).where(eq(courses.id, i)), "المادة غير موجودة");
const chapter = z.number().int().min(0).max(99).nullable();
const inBank = (courseId: string) => and(eq(questions.courseId, courseId), isNull(questions.deletedAt));
const nextPos = async (courseId: string) =>
  ((
    await db
      .select({ m: max(questions.position) })
      .from(questions)
      .where(eq(questions.courseId, courseId))
  )[0].m ?? -1) + 1;

const ids = z.array(id).min(1, "حدد سؤال واحد على الأقل").max(1000);
/** إضافة سؤال للبنك أو تعديله. after: جزء جديد يكمل على سؤال موجود */
export const bankQSave = action(
  bank,
  z.object({
    id: id.optional(),
    courseId: id,
    chapter,
    level: z.enum(LEVEL_KEYS).default("mid"),
    diff: z.enum(DIFF_KEYS).default("mid"),
    sources: z.array(z.string().trim().min(1).max(120)).max(12).default([]),
    inFinal: z.boolean().default(false),
    live: z.boolean().default(true),
    after: id.optional(),
    ...qBody,
  }),
  async ({ id, courseId, chapter, level, diff, sources, inFinal, live, after, ...v }, user) => {
    const c = await theCourse(courseId),
      about = { chapter, level, diff, sources: [...new Set(sources)], inFinal, live };
    const old = id
      ? one(
          await db
            .select()
            .from(questions)
            .where(and(eq(questions.id, id), inBank(c.id))),
          "السؤال غير موجود",
        )
      : null;
    const { set, note, ok } = await build(v, old);
    if (old) {
      const n = await spread(old.id, set);
      await db.update(questions).set(about).where(eq(questions.id, old.id));
      await audit(user, "عدّل سؤالًا في البنك", set.prompt.slice(0, 80) || "سؤال بصورة");
      return { id: old.id, note, ok, copies: n };
    }
    let position = await nextPos(c.id);
    if (after) {
      const p = one(
        await db
          .select()
          .from(questions)
          .where(and(eq(questions.id, after), inBank(c.id))),
        "السؤال الأول غير موجود",
      );
      const grp = p.x.grp ?? crypto.randomUUID();
      if (!p.x.grp)
        await db
          .update(questions)
          .set({ x: { ...p.x, grp, gi: 1 } })
          .where(eq(questions.id, p.id));
      const l = await db
        .select({ gi: sql<number>`coalesce((${questions.x}->>'gi')::int, 1)` })
        .from(questions)
        .where(and(inBank(c.id), sql`${questions.x}->>'grp' = ${grp}`));
      set.x = { ...set.x, grp, gi: Math.max(1, ...l.map((x) => x.gi)) + 1 };
      position = p.position;
    }
    const [q] = await db
      .insert(questions)
      .values({ ...set, ...about, courseId: c.id, position })
      .returning({ id: questions.id });
    await audit(user, "أضاف سؤالًا للبنك", set.prompt.slice(0, 80) || "سؤال بصورة");
    return { id: q.id, note, ok, copies: 0 };
  },
);
const mine = async (courseId: string, list: string[]) => {
  const l = await db
    .select()
    .from(questions)
    .where(and(inArray(questions.id, list), inBank(courseId)));
  if (!l.length) throw missing("الأسئلة غير موجودة");
  return list.flatMap((i) => l.find((q) => q.id === i) ?? []);
};
/** تعديل عدة أسئلة مرة وحدة: الأهمية، والتشابتر، والظهور، وأسئلة الفاينل */
export const bankQBulk = action(
  bank,
  z.object({
    courseId: id,
    ids,
    level: z.enum(LEVEL_KEYS).optional(),
    diff: z.enum(DIFF_KEYS).optional(),
    chapter: chapter.optional(),
    live: z.boolean().optional(),
    inFinal: z.boolean().optional(),
    /** مصدر ينضاف لها أو ينشال منها (مثل: فاينل 1447) */
    addSrc: z.string().trim().min(1).max(120).optional(),
    delSrc: z.string().trim().min(1).max(120).optional(),
  }),
  async ({ courseId, ids, addSrc, delSrc, ...v }, user) => {
    const l = await mine(courseId, ids),
      set = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined));
    if (addSrc || delSrc) {
      for (const q of l) {
        const next = [...q.sources.filter((s) => s !== delSrc && s !== addSrc), ...(addSrc ? [addSrc] : [])];
        if (next.join("|") !== q.sources.join("|"))
          await db.update(questions).set({ sources: next }).where(eq(questions.id, q.id));
      }
      await audit(
        user,
        "عدّل أسئلة في البنك",
        `${questionsN(l.length)}، ${addSrc ? `المصدر: ${addSrc}` : `شال المصدر: ${delSrc}`}`,
      );
      return { n: l.length };
    }
    if (!Object.keys(set).length) throw bad("اختر وش تبي تعدل");
    await db
      .update(questions)
      .set(set)
      .where(
        inArray(
          questions.id,
          l.map((q) => q.id),
        ),
      );
    const what = v.level
      ? `الأهمية: ${LEVELS[v.level].label}`
      : v.diff
        ? `الصعوبة: ${DIFFS[v.diff].label}`
        : v.chapter !== undefined
          ? v.chapter === null
            ? "بدون تشابتر"
            : `Chapter ${v.chapter}`
          : v.live !== undefined
            ? v.live
              ? "ظاهرة للطلاب"
              : "مخفية"
            : v.inFinal
              ? "من أسئلة الفاينل"
              : "مو من أسئلة الفاينل";
    await audit(user, "عدّل أسئلة في البنك", `${questionsN(l.length)}، ${what}`);
    return { n: l.length };
  },
);
/** نسخة من سؤال، يغيرها ويصير سؤال جديد. تنزل مخفية لين يخلص منها */
export const bankQCopy = action(bank, z.object({ courseId: id, id }), async ({ courseId, id }, user) => {
  const [q] = await mine(courseId, [id]),
    { id: _i, createdAt: _c, ref: _r, bankId: _b, ...v } = q,
    { grp: _g, gi: _n, ...x } = q.x;
  const [n] = await db
    .insert(questions)
    .values({ ...v, x, live: false })
    .returning({ id: questions.id });
  await audit(user, "نسخ سؤالًا في البنك", q.prompt.slice(0, 80) || "سؤال بصورة");
  return { id: n.id };
});
export const bankQDelete = action(bank, z.object({ courseId: id, ids }), async ({ courseId, ids }, user) => {
  const l = await mine(courseId, ids);
  await db
    .update(questions)
    .set({ deletedAt: new Date(), ref: null })
    .where(
      inArray(
        questions.id,
        l.map((q) => q.id),
      ),
    );
  // نشيلها من الاختبارات عشان يبقى مجموع درجاتها صحيح
  const gone = new Set(l.map((q) => q.id));
  for (const e of await db.select().from(bankExams).where(eq(bankExams.courseId, courseId)))
    if (e.secs.some((s) => s.qs.some((q) => gone.has(q[0]))))
      await db
        .update(bankExams)
        .set({ secs: e.secs.map((s) => ({ ...s, qs: s.qs.filter((q) => !gone.has(q[0])) })) })
        .where(eq(bankExams.id, e.id));
  await audit(user, "حذف أسئلة من البنك", l.length > 1 ? questionsN(l.length) : l[0].prompt.slice(0, 80));
  return { n: l.length };
});

/* ---------- بين البنك والكويزات ---------- */
/** يحط أسئلة من البنك في كويز. السؤال الموجود من قبل ما يتكرر */
export const bankToQuiz = action(
  bank,
  z.object({ courseId: id, itemId: id, ids }),
  async ({ courseId, itemId, ids }, user) => {
    const i = one(
      await db
        .select({ title: items.title, courseId: items.courseId })
        .from(quizzes)
        .innerJoin(items, eq(items.id, quizzes.itemId))
        .where(eq(quizzes.itemId, itemId)),
      "الاختبار غير موجود",
    );
    if (i.courseId !== courseId) throw bad("الاختبار في مادة ثانية");
    const l = await mine(courseId, ids),
      there = await db
        .select({ b: questions.bankId, p: questions.position })
        .from(questions)
        .where(and(eq(questions.itemId, itemId), isNull(questions.deletedAt))),
      add = l.filter((q) => !there.some((t) => t.b === q.id));
    if (!add.length) throw bad("الأسئلة موجودة في الاختبار من قبل");
    const from = Math.max(-1, ...there.map((t) => t.p)) + 1;
    await db.insert(questions).values(
      add.map((q, k) => ({
        ...contentOf(q),
        itemId,
        bankId: q.id,
        points: q.type === "code" || q.type === "essay" ? 5 : 1,
        position: from + k,
      })),
    );
    await audit(user, "أضاف أسئلة من البنك لاختبار", `${i.title}: ${questionsN(add.length)}`);
    return { added: add.length, had: l.length - add.length };
  },
);
/** يحفظ سؤال من كويز في البنك، ويصير الكويز مربوط فيه */
export const quizToBank = action(
  bank,
  z.object({ questionId: id, chapter, level: z.enum(LEVEL_KEYS).default("mid") }),
  async ({ questionId, chapter, level }, user) => {
    const r = one(
      await db
        .select({ q: questions, courseId: items.courseId })
        .from(questions)
        .innerJoin(items, eq(items.id, questions.itemId))
        .where(and(eq(questions.id, questionId), isNull(questions.deletedAt))),
      "السؤال غير موجود",
    );
    if (r.q.bankId) throw bad("السؤال موجود في البنك من قبل");
    if (r.q.fileMediaId) throw bad("السؤال معه ملف PDF. حط صورته بدل الملف، وبعدها احفظه في البنك.");
    const [b] = await db
      .insert(questions)
      .values({
        ...contentOf(r.q),
        courseId: r.courseId,
        chapter,
        level,
        position: await nextPos(r.courseId),
      })
      .returning({ id: questions.id });
    await db.update(questions).set({ bankId: b.id }).where(eq(questions.id, questionId));
    await audit(user, "حفظ سؤال كويز في البنك", r.q.prompt.slice(0, 80));
    return { id: b.id };
  },
);

/* ---------- الاختبارات الكاملة ---------- */
const secs = z
  .array(
    z.object({
      t: z.string().trim().min(1, "اكتب اسم القسم").max(120),
      qs: z.array(z.tuple([id, z.number().min(0.25, "أقل درجة ربع").max(100)])).max(150),
    }),
  )
  .min(1, "أضف قسم واحد على الأقل")
  .max(20);
export const bankExamSave = action(
  bank,
  z.object({
    id: id.optional(),
    courseId: id,
    title: z.string().trim().min(1, "اكتب عنوان الاختبار").max(200),
    kind: z.enum(["mock", "past"]),
    examKind: z.enum(EXAM_KINDS).optional(),
    minutes: z.number().int().min(5, "أقل مدة 5 دقائق").max(300),
    live: z.boolean(),
    isFree: z.boolean(),
    secs: secs.optional(),
  }),
  async ({ id, courseId, ...v }, user) => {
    const c = await theCourse(courseId);
    if (v.secs) {
      const all = v.secs.flatMap((s) => s.qs.map((q) => q[0]));
      if (new Set(all).size !== all.length) throw bad("فيه سؤال مكرر في الاختبار");
      if (all.length && (await mine(c.id, all)).length !== all.length)
        throw bad("فيه سؤال انحذف من البنك. حدّث الصفحة.");
    }
    if (!id) {
      const [{ p }] = await db
        .select({ p: max(bankExams.position) })
        .from(bankExams)
        .where(eq(bankExams.courseId, c.id));
      const [e] = await db
        .insert(bankExams)
        .values({
          ...v,
          live: false,
          secs: v.secs ?? [{ t: "Question 1", qs: [] }],
          courseId: c.id,
          position: (p ?? -1) + 1,
        })
        .returning({ id: bankExams.id });
      await audit(user, "أضاف اختبارًا كاملًا", v.title);
      return { id: e.id };
    }
    const old = one(
      await db
        .select()
        .from(bankExams)
        .where(and(eq(bankExams.id, id), eq(bankExams.courseId, c.id))),
      "الاختبار غير موجود",
    );
    if (v.live && !(v.secs ?? old.secs).some((s) => s.qs.length)) throw bad("أضف أسئلة للاختبار قبل النشر");
    await db
      .update(bankExams)
      .set({ ...v, secs: v.secs ?? old.secs })
      .where(eq(bankExams.id, id));
    await audit(
      user,
      v.live !== old.live ? (v.live ? "نشر اختبارًا كاملًا" : "أخفى اختبارًا كاملًا") : "عدّل اختبارًا كاملًا",
      v.title,
    );
    return { id };
  },
);
export const bankExamDelete = action(bank, z.object({ id }), async ({ id }, user) => {
  const e = one(await db.delete(bankExams).where(eq(bankExams.id, id)).returning());
  await audit(user, "حذف اختبارًا كاملًا", e.title);
  return { ok: true };
});
export const bankToExam = action(
  bank,
  z.object({ courseId: id, examId: id, sec: z.number().int().min(0).max(19), ids }),
  async ({ courseId, examId, sec, ids }, user) => {
    const e = one(
      await db
        .select()
        .from(bankExams)
        .where(and(eq(bankExams.id, examId), eq(bankExams.courseId, courseId))),
      "الاختبار غير موجود",
    );
    if (!e.secs[sec]) throw missing("القسم غير موجود");
    const has = new Set(e.secs.flatMap((s) => s.qs.map((q) => q[0]))),
      add = (await mine(courseId, ids)).filter((q) => !has.has(q.id));
    if (!add.length) throw bad("الأسئلة موجودة في الاختبار من قبل");
    await db
      .update(bankExams)
      .set({
        secs: e.secs.map((s, k) =>
          k === sec
            ? {
                ...s,
                qs: [
                  ...s.qs,
                  ...add.map((q): [string, number] => [
                    q.id,
                    q.type === "code" || q.type === "complete" ? 5 : 1,
                  ]),
                ],
              }
            : s,
        ),
      })
      .where(eq(bankExams.id, e.id));
    await audit(user, "أضاف أسئلة لاختبار كامل", `${e.title}: ${questionsN(add.length)}`);
    return { added: add.length, had: ids.length - add.length };
  },
);
/** ينقل السؤال (وأجزاءه معه) فوق أو تحت، أو لرقم محدد داخل تشابتره */
export const bankQMove = action(
  bank,
  z.object({ courseId: id, id, to: z.number().int().min(1).max(2000) }),
  async ({ courseId, id, to }, user) => {
    const [q] = await mine(courseId, [id]),
      l = await db
        .select({
          id: questions.id,
          position: questions.position,
          grp: sql<string | null>`${questions.x}->>'grp'`,
        })
        .from(questions)
        .where(
          and(
            inBank(courseId),
            q.chapter === null ? isNull(questions.chapter) : eq(questions.chapter, q.chapter),
          ),
        )
        .orderBy(asc(questions.position), asc(questions.createdAt)),
      units = [...Map.groupBy(l, (x) => x.grp ?? x.id).values()],
      from = units.findIndex((u) => u.some((x) => x.id === id)),
      [u] = units.splice(from, 1);
    units.splice(Math.min(to - 1, units.length), 0, u);
    let n = 0;
    for (const x of units) {
      for (const y of x)
        if (y.position !== n) await db.update(questions).set({ position: n }).where(eq(questions.id, y.id));
      n++;
    }
    await audit(user, "رتّب أسئلة البنك", q.prompt.slice(0, 80) || "سؤال بصورة");
    return { at: Math.min(to, units.length) };
  },
);
/** يرتب الاختبارات الكاملة */
export const bankExamOrder = action(
  bank,
  z.object({ courseId: id, ids: z.array(id).max(300) }),
  async ({ courseId, ids }, user) => {
    for (const [k, i] of ids.entries())
      await db
        .update(bankExams)
        .set({ position: k })
        .where(and(eq(bankExams.id, i), eq(bankExams.courseId, courseId)));
    await audit(user, "رتّب الاختبارات الكاملة", `${ids.length}`);
    return { ok: true };
  },
);
/** تشغيل سريع من القائمة: منشور، مجاني */
export const bankExamSet = action(
  bank,
  z.object({ id, live: z.boolean().optional(), isFree: z.boolean().optional() }),
  async ({ id, ...v }, user) => {
    const e = one(await db.select().from(bankExams).where(eq(bankExams.id, id)), "الاختبار غير موجود");
    if (v.live && !e.secs.some((s) => s.qs.length)) throw bad("أضف أسئلة للاختبار قبل النشر");
    if (v.live === undefined && v.isFree === undefined) throw bad("اختر وش تبي تعدل");
    await db.update(bankExams).set(v).where(eq(bankExams.id, id));
    await audit(
      user,
      v.live !== undefined
        ? v.live
          ? "نشر اختبارًا كاملًا"
          : "أخفى اختبارًا كاملًا"
        : v.isFree
          ? "خلّى اختبارًا مجاني"
          : "خلّى اختبارًا للمشتركين",
      e.title,
    );
    return { ok: true };
  },
);
/** نسخة من اختبار كامل، تنزل مسودة */
export const bankExamCopy = action(bank, z.object({ id }), async ({ id }, user) => {
  const e = one(await db.select().from(bankExams).where(eq(bankExams.id, id)), "الاختبار غير موجود"),
    { id: _i, createdAt: _c, ref: _r, ...v } = e;
  const [n] = await db
    .insert(bankExams)
    .values({
      ...v,
      title: `${e.title} (نسخة)`.slice(0, 200),
      live: false,
      isFree: false,
      position: e.position + 1,
    })
    .returning({ id: bankExams.id });
  await audit(user, "نسخ اختبارًا كاملًا", e.title);
  return { id: n.id };
});
/** وش يطلع للطالب في صفحة البنك: التشابترات وترتيبها وأسماؤها، والأقسام، والكلام اللي فوق */
export const bankCtl = action(
  bank,
  z.object({
    courseId: id,
    hide: z.array(z.number().int().min(0).max(99)).max(60),
    order: z.array(z.number().int().min(0).max(99)).max(60),
    names: z.record(z.string().regex(/^\d{1,2}$/), z.string().trim().max(120)),
    off: z.array(z.enum(["mix", "past", "mock", "scn"])).max(4),
    note: z.string().trim().max(1000),
    free: z.array(z.number().int().min(0).max(99)).max(60),
  }),
  async ({ courseId, free, ...v }, user) => {
    const c = one(
      await db
        .update(courses)
        .set({
          bankFree: [...new Set(free)].sort((a, b) => a - b),
          bankCtl: { ...v, names: Object.fromEntries(Object.entries(v.names).filter(([, t]) => t)) },
        })
        .where(eq(courses.id, courseId))
        .returning(),
    );
    await audit(user, "عدّل عرض بنك الاختبارات", c.name);
    return { ok: true };
  },
);
/** التشابترات المفتوحة لغير المشتركين */
export const bankFree = action(
  bank,
  z.object({ courseId: id, chs: z.array(z.number().int().min(0).max(99)).max(40) }),
  async ({ courseId, chs }, user) => {
    const l = [...new Set(chs)].sort((a, b) => a - b),
      c = one(await db.update(courses).set({ bankFree: l }).where(eq(courses.id, courseId)).returning());
    await audit(
      user,
      "غيّر المجاني في بنك الأسئلة",
      `${c.name}: ${l.length ? l.map((n) => `Chapter ${n}`).join("، ") : "بدون مجاني"}`,
    );
    return { ok: true };
  },
);

/* ---------- الصور وتجربة الكود ---------- */
const kindOfPic = (b: Buffer) =>
  b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
    ? "image/png"
    : b.subarray(0, 3).toString("hex") === "ffd8ff"
      ? "image/jpeg"
      : b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP"
        ? "image/webp"
        : null;
/** صورة لسؤال. نتأكد من نوعها الفعلي، مو من اسمها */
export const picUp = action(
  "user",
  z.object({ b64: z.string().max(6_000_000, "الصورة كبيرة. الحد 4 MB") }),
  async ({ b64 }, user) => {
    if (!can(user, "bank") && !can(user, "quizzes")) throw forbidden();
    await limit(`pic:${user.id}`, 120, 600);
    const bytes = Buffer.from(b64, "base64"),
      mime = kindOfPic(bytes);
    if (!mime) throw bad("ارفع صورة PNG أو JPG أو WebP");
    const [p] = await db.insert(pics).values({ mime, bytes }).returning({ id: pics.id });
    return { id: p.id };
  },
);
/** يشغّل الكود أو السؤال كامل من نافذة التعديل، بدون حفظ */
export const codeTry = action(
  "user",
  z.object({ ...qBody, prompt: z.string().max(3000).default("") }),
  async (v, user) => {
    if (!can(user, "bank") && !can(user, "quizzes")) throw forbidden();
    await limit(`java:${user.id}`, 60, 60);
    if (!javaOn()) throw bad("تجربة الكود مو مفعّلة للحين");
    const L = cleanCode(v.code).split("\n");
    const t = await tryQuestion(
      toBQ({
        id: "",
        ...v,
        code: cleanCode(v.code),
        accepted: v.accepted.map(cleanCode),
        x: {
          ...v.x,
          img: undefined,
          errs: v.x.errs?.map((e) => ({
            ...e,
            p: { [e.l[0]]: e.f.trim() ? (/^\s*/.exec(L[e.l[0] - 1] ?? "")?.[0] ?? "") + e.f.trim() : null },
          })),
        },
      }),
    );
    if (!t) throw bad("ما قدرنا نوصل لـ Java الحين. جرّب بعد شوي.");
    return t;
  },
);

/* ---------- رفع من Excel ---------- */
export const bankImport = action(
  bank,
  z.object({ courseId: id, b64: z.string().max(14_000_000), save: z.boolean() }),
  async ({ courseId, b64, save }, user) => {
    const c = await theCourse(courseId),
      rows = await readSheet(b64, c.id, true),
      good = rows.flatMap((r) => (r.q ? [r.q] : []));
    if (save) {
      if (!good.length) throw bad("ما فيه أسئلة سليمة نضيفها");
      await warm(good);
      const from = await nextPos(c.id);
      await db
        .insert(questions)
        .values(good.map(({ about, ...q }, k) => ({ ...q, ...about, courseId: c.id, position: from + k })));
      await audit(user, "أضاف أسئلة للبنك من Excel", `${c.name}: ${good.length}`);
    }
    return { added: save ? good.length : 0, good: good.length, rows: rows.map(({ q: _q, ...r }) => r) };
  },
);
