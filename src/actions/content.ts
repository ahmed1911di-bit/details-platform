import { and, asc, eq, gte, inArray, isNull, max, ne, sql } from "drizzle-orm";
import { z } from "zod";
import {
  bankExams,
  courses,
  db,
  examVideos,
  dividers,
  folders,
  itemFiles,
  items,
  javaFiles,
  mediaFolders,
  mediaAssets,
  pastExams,
  questions,
  quizzes,
  sections,
  studyPlans,
  timestamps,
  type Db,
  type Tx,
} from "@/db";
import { sessionTag } from "@/lib/auth";
import { flatFolders } from "@/lib/folders";
import { library } from "@/lib/library";
import { bad, forbidden, missing } from "@/lib/api";
import { can } from "@/lib/perms";
import { audit } from "@/lib/audit";
import { clock, elements, parseClock } from "@/lib/fmt";
import { cleanCode } from "@/lib/java";
import {
  BADGE_KEYS,
  blanksOf,
  EXAM_FOLDERS,
  EXAM_KINDS,
  fileTitle,
  QTYPE,
  shortTitle,
  type QType,
} from "@/lib/labels";
import { parseRow, Q_COLS } from "@/lib/quiz-import";
import { deleteAsset, fileUrl, finishUpload, playbackUrl, refreshAsset, startUpload } from "@/lib/media";
import { copyBank } from "@/lib/bank-copy";
import { build, qBody, qPoints, spread, tidy } from "@/lib/question";
import { readSheet } from "@/lib/question-sheet";
import { regrade } from "@/lib/quiz";
import { getSettings, saveSetting } from "@/lib/settings";
import { readXlsx, safeUnzip } from "@/lib/xlsx";
import { action } from "./define";

const id = z.uuid("معرّف غير صحيح");
const title = z.string().trim().min(1, "اكتب العنوان").max(200);
const content = { perm: "content" } as const;
const status = z.enum(["draft", "published", "scheduled", "soon"]);
const day = z.iso.date("اختر تاريخًا صحيحًا");
export const STATUS_AR = { draft: "مسودة", published: "منشور", scheduled: "مجدول", soon: "قريبًا" } as const;

const one = <T>(r: T[], m?: string): T => {
  if (!r[0]) throw missing(m);
  return r[0];
};
const theItem = async (i: string, tx: Tx | typeof db = db) =>
  one(await tx.select().from(items).where(eq(items.id, i)));
const nextPos = async (tx: Tx | typeof db, sectionId: string) => {
  const [i, d] = await Promise.all([
    tx
      .select({ m: max(items.position) })
      .from(items)
      .where(eq(items.sectionId, sectionId)),
    tx
      .select({ m: max(dividers.position) })
      .from(dividers)
      .where(eq(dividers.sectionId, sectionId)),
  ]);
  return Math.max(i[0].m ?? -1, d[0].m ?? -1) + 1;
};

/* ---------- الأقسام ---------- */
export const chapterAdd = action(
  content,
  z.object({
    courseId: id,
    title,
    folders: z.array(z.string().trim().min(1).max(60)).max(12).optional(),
    keep: z.boolean().default(false),
  }),
  async ({ courseId, title, folders: own, keep }, user) => {
    const tpl = own ?? (await getSettings()).folderTemplate;
    if (keep && own?.length) await saveSetting("folderTemplate", own);
    return db.transaction(async (tx) => {
      await tx.execute(sql`select 1 from courses where id = ${courseId} for update`);
      const secs = await tx
        .select()
        .from(sections)
        .where(eq(sections.courseId, courseId))
        .orderBy(asc(sections.position));
      const n = Math.max(0, ...secs.filter((s) => s.kind === "chapter").map((s) => s.number ?? 0)) + 1;
      // بعد آخر Chapter. وإذا هذا أول واحد: في تبويب التشابترز، ولو ما كان موجود نسويه أول التبويبات
      const lastCh = secs.findLastIndex((s) => s.kind === "chapter"),
        tab = secs.findIndex((s) => s.kind === "head" && /تشابتر|chapter/i.test(s.title)),
        firstHead = secs.findIndex((s) => s.kind === "head");
      const end = (k: number) => {
        const x = secs.findIndex((s, i) => i > k && s.kind === "head");
        return x < 0 ? secs.length : x;
      };
      const newTab = lastCh < 0 && tab < 0 && firstHead >= 0,
        at = lastCh >= 0 ? lastCh + 1 : tab >= 0 ? end(tab) : firstHead >= 0 ? firstHead : secs.length,
        step = newTab ? 2 : 1;
      for (const [i, s] of secs.entries())
        await tx
          .update(sections)
          .set({ position: i >= at ? i + step : i })
          .where(eq(sections.id, s.id));
      if (newTab)
        await tx.insert(sections).values({ courseId, kind: "head", title: "التشابترز", position: at });
      const [s] = await tx
        .insert(sections)
        .values({
          courseId,
          kind: "chapter",
          number: n,
          title: `Chapter ${n} | ${title}`,
          position: at + step - 1,
        })
        .returning();
      if (tpl.length)
        await tx.insert(folders).values(tpl.map((name, position) => ({ sectionId: s.id, name, position })));
      await audit(user, "أضاف Chapter من القالب", s.title, tx);
      return { id: s.id, title: s.title, folders: tpl.length };
    });
  },
);
/** قسم جديد أو عنوان يجمع الأقسام اللي تحته (head)، قبل القسم المختار أو في الآخر */
export const sectionAdd = action(
  content,
  z.object({
    courseId: id,
    kind: z.enum(["exams", "tutorials", "head"]),
    title,
    before: id.nullable().default(null),
    tab: z.string().trim().min(1, "اكتب اسم التبويب").max(40).optional(),
    folders: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  }),
  async ({ courseId, kind, title, before, tab, folders: own }, user) =>
    db.transaction(async (tx) => {
      await tx.execute(sql`select 1 from courses where id = ${courseId} for update`);
      const secs = await tx
          .select()
          .from(sections)
          .where(eq(sections.courseId, courseId))
          .orderBy(asc(sections.position)),
        k = before ? secs.findIndex((s) => s.id === before) : -1,
        at = k >= 0 ? k : secs.length;
      for (const [i, s] of secs.entries())
        await tx
          .update(sections)
          .set({ position: i >= at ? i + 1 : i })
          .where(eq(sections.id, s.id));
      // تبويب جديد في الآخر ومعه أول قسم فيه
      if (tab && kind !== "head")
        await tx.insert(sections).values({ courseId, kind: "head", title: tab, position: secs.length });
      const [s] = await tx
        .insert(sections)
        .values({ courseId, kind, title, position: tab && kind !== "head" ? secs.length + 1 : at })
        .returning();
      const names = kind === "head" ? [] : (own ?? (kind === "exams" ? EXAM_FOLDERS : []));
      if (names.length)
        await tx.insert(folders).values(names.map((name, position) => ({ sectionId: s.id, name, position })));
      await audit(user, kind === "head" ? "أضاف تبويبًا" : "أضاف قسمًا", title, tx);
      return { id: s.id };
    }),
);
export const sectionRename = action(content, z.object({ id, title }), async ({ id, title }, user) => {
  one(await db.update(sections).set({ title }).where(eq(sections.id, id)).returning());
  await audit(user, "أعاد تسمية قسم", title);
  return { ok: true };
});
export const sectionDelete = action(content, z.object({ id }), async ({ id }, user) => {
  const s = one(await db.select().from(sections).where(eq(sections.id, id)));
  const n = (await db.select({ id: items.id }).from(items).where(eq(items.sectionId, id))).length;
  if (n) throw bad(`القسم فيه ${elements(n)}. انقلها أو احذفها أولًا.`);
  await db.delete(sections).where(eq(sections.id, id));
  await audit(user, s.kind === "head" ? "حذف تبويبًا" : "حذف قسمًا", s.title);
  return { ok: true };
});
export const sectionOrder = action(
  content,
  z.object({ courseId: id, ids: z.array(id).max(200) }),
  async ({ courseId, ids }, user) => {
    await db.transaction(async (tx) => {
      for (const [position, i] of ids.entries())
        await tx
          .update(sections)
          .set({ position })
          .where(and(eq(sections.id, i), eq(sections.courseId, courseId)));
    });
    await audit(user, "أعاد ترتيب الأقسام");
    return { ok: true };
  },
);

/* ---------- الإخفاء ---------- */
const HIDE = { section: sections, folder: folders, item: items, plan: studyPlans },
  HIDE_AR = { section: "قسم", folder: "مجلد", item: "درس", plan: "خطة" };
/** يخفي أي شيء عن الطلاب ويرجّعه مثل ما كان، بدون ما تتغير حالة نشره. إخفاء القسم أو المجلد يشمل كل اللي داخله */
export const contentHide = action(
  content,
  z.object({
    kind: z.enum(["section", "folder", "item", "plan"]),
    ids: z.array(id).min(1).max(500),
    hidden: z.boolean(),
  }),
  async ({ kind, ids, hidden }, user) => {
    const t = HIDE[kind],
      l = await db.update(t).set({ hidden }).where(inArray(t.id, ids)).returning();
    if (!l.length) throw missing();
    const name = l.length > 1 ? elements(l.length) : "name" in l[0] ? l[0].name : l[0].title;
    await audit(user, `${hidden ? "أخفى" : "أظهر"} ${l.length > 1 ? "عناصر" : HIDE_AR[kind]}`, name);
    return { n: l.length };
  },
);

/* ---------- المجلدات ---------- */
const fname = z.string().trim().min(1, "اكتب اسم المجلد").max(60);
/** المجلد الرئيسي في نفس القسم، ومستويين بس */
const parentOf = async (tx: Db | Tx, sectionId: string, parentId: string | null) => {
  if (!parentId) return;
  const p = one(
    await tx
      .select()
      .from(folders)
      .where(and(eq(folders.id, parentId), eq(folders.sectionId, sectionId))),
    "المجلد الرئيسي غير موجود",
  );
  if (p.parentId) throw bad("المجلدات مستويين بس. اختر مجلد رئيسي.");
};
/** مجلد أو أكثر مرة وحدة. subs: مجلدات تنضاف داخل كل واحد منها */
export const folderAdd = action(
  content,
  z.object({
    sectionId: id,
    names: z.array(fname).min(1, "اكتب اسم المجلد").max(20),
    parentId: id.nullable().default(null),
    subs: z.array(fname).max(12).default([]),
  }),
  async ({ sectionId, names, parentId, subs }, user) => {
    if (parentId && subs.length) throw bad("المجلدات مستويين بس");
    return db.transaction(async (tx) => {
      one(
        await tx
          .select({ id: sections.id })
          .from(sections)
          .where(and(eq(sections.id, sectionId), ne(sections.kind, "head"))),
        "القسم غير موجود",
      );
      await parentOf(tx, sectionId, parentId);
      let [{ position }] = await tx
        .select({ position: sql<number>`coalesce(max(position), -1)::int + 1` })
        .from(folders)
        .where(eq(folders.sectionId, sectionId));
      for (const name of names) {
        const [f] = await tx
          .insert(folders)
          .values({ sectionId, name, parentId, position: position++ })
          .returning();
        if (subs.length)
          await tx
            .insert(folders)
            .values(subs.map((n) => ({ sectionId, name: n, parentId: f.id, position: position++ })));
      }
      await audit(user, names.length > 1 ? "أضاف مجلدات" : "أضاف مجلدًا", names.join("، ").slice(0, 200), tx);
      return { added: names.length * (1 + subs.length) };
    });
  },
);
/** الاسم، والمكان: في القسم مباشرة أو داخل مجلد رئيسي */
export const folderSave = action(
  content,
  z.object({ id, name: fname, parentId: id.nullable() }),
  async ({ id, name, parentId }, user) => {
    await db.transaction(async (tx) => {
      const f = one(await tx.select().from(folders).where(eq(folders.id, id)));
      if (parentId !== f.parentId) {
        if (parentId === id) throw bad("ما يصير المجلد داخل نفسه");
        await parentOf(tx, f.sectionId, parentId);
        if (
          parentId &&
          (await tx.select({ id: folders.id }).from(folders).where(eq(folders.parentId, id)).limit(1)).length
        )
          throw bad("هذا المجلد داخله مجلدات، فما ينحط داخل مجلد ثاني");
      }
      await tx.update(folders).set({ name, parentId }).where(eq(folders.id, id));
      await audit(user, parentId !== f.parentId ? "نقل مجلدًا" : "أعاد تسمية مجلد", name, tx);
    });
    return { ok: true };
  },
);
export const folderDelete = action(content, z.object({ id }), async ({ id }, user) => {
  const f = one(await db.delete(folders).where(eq(folders.id, id)).returning()); // العناصر تنتقل لـ «بدون مجلد»
  await audit(user, "حذف مجلدًا", f.name);
  return { ok: true };
});
export const folderOrder = action(
  content,
  z.object({ sectionId: id, ids: z.array(id).max(200) }),
  async ({ sectionId, ids }) => {
    await db.transaction(async (tx) => {
      for (const [position, i] of ids.entries())
        await tx
          .update(folders)
          .set({ position })
          .where(and(eq(folders.id, i), eq(folders.sectionId, sectionId)));
    });
    return { ok: true };
  },
);

/* ---------- العناوين الفاصلة ---------- */
const dname = z.string().trim().min(1, "اكتب العنوان").max(120);
/** عنوان يفصل بين الدروس، في القسم مباشرة أو داخل مجلد. ينضاف في الآخر ويتحرك مثل الدروس */
export const dividerAdd = action(
  content,
  z.object({
    sectionId: id,
    folderId: id.nullable().default(null),
    title: dname,
    /** يطلع قبل هذا الدرس. فاضي = في الآخر */
    before: id.nullable().default(null),
  }),
  async ({ sectionId, folderId, title, before }, user) =>
    db.transaction(async (tx) => {
      one(
        await tx
          .select({ id: sections.id })
          .from(sections)
          .where(and(eq(sections.id, sectionId), ne(sections.kind, "head"))),
        "القسم غير موجود",
      );
      if (folderId)
        one(
          await tx
            .select({ id: folders.id })
            .from(folders)
            .where(and(eq(folders.id, folderId), eq(folders.sectionId, sectionId))),
          "المجلد غير موجود",
        );
      const [to] = before
        ? await tx
            .select({ p: items.position })
            .from(items)
            .where(and(eq(items.id, before), eq(items.sectionId, sectionId)))
        : [];
      if (to)
        for (const t of [items, dividers])
          await tx
            .update(t)
            .set({ position: sql`${t.position} + 1` })
            .where(and(eq(t.sectionId, sectionId), gte(t.position, to.p)));
      const [d] = await tx
        .insert(dividers)
        .values({ sectionId, folderId, title, position: to ? to.p : await nextPos(tx, sectionId) })
        .returning();
      await audit(user, "أضاف عنوانًا فاصلًا", title, tx);
      return { id: d.id };
    }),
);
export const dividerSave = action(content, z.object({ id, title: dname }), async ({ id, title }, user) => {
  one(await db.update(dividers).set({ title }).where(eq(dividers.id, id)).returning(), "العنوان انحذف");
  await audit(user, "عدّل عنوانًا فاصلًا", title);
  return { ok: true };
});
export const dividerDelete = action(content, z.object({ id }), async ({ id }, user) => {
  const d = one(await db.delete(dividers).where(eq(dividers.id, id)).returning(), "العنوان انحذف");
  await audit(user, "حذف عنوانًا فاصلًا", d.title);
  return { ok: true };
});

/* ---------- العناصر ---------- */
export const itemAdd = action(
  content,
  z.object({
    sectionId: id,
    folderId: id.nullable().default(null),
    type: z.enum(["video", "pdf", "html", "text", "code", "quiz", "exam"]),
    title,
    status: status.default("draft"),
    mediaId: id.nullable().default(null),
  }),
  async (v, user) => {
    const s = one(await db.select().from(sections).where(eq(sections.id, v.sectionId)), "القسم غير موجود");
    if (s.kind === "head") throw bad("هذا عنوان. اختر القسم اللي تحته");
    if (v.type === "exam" && s.kind !== "exams")
      throw bad("الاختبار السابق ينضاف في أقسام الاختبارات مثل Midterm أو Final");
    if (v.mediaId) {
      const m = one(
        await db.select().from(mediaAssets).where(eq(mediaAssets.id, v.mediaId)),
        "الملف غير موجود في المكتبة",
      );
      if (m.kind !== v.type) throw bad("نوع الملف ما يناسب نوع العنصر");
    }
    if (v.status === "scheduled" || v.status === "soon") v.status = "draft";
    return db.transaction(async (tx) => {
      const [i] = await tx
        .insert(items)
        .values({
          courseId: s.courseId,
          sectionId: s.id,
          folderId: v.folderId,
          type: v.type,
          title: v.title,
          status: v.status,
          mediaId: v.mediaId,
          position: await nextPos(tx, s.id),
        })
        .returning();
      if (v.type === "quiz") await tx.insert(quizzes).values({ itemId: i.id });
      if (v.type === "exam")
        await tx.insert(pastExams).values({
          itemId: i.id,
          kind: EXAM_KINDS.find((k) => s.title.toLowerCase().startsWith(k.toLowerCase())) ?? "Quiz",
        });
      await audit(user, "أضاف عنصرًا", i.title, tx);
      return { id: i.id };
    });
  },
);

export const itemSave = action(
  content,
  z.object({
    id,
    title: title.optional(),
    status: status.optional(),
    publishOn: day.nullable().optional(),
    isFree: z.boolean().optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(15).optional(),
    body: z.string().max(50_000).optional(),
    code: z.string().max(100_000).optional(),
    allowDownload: z.boolean().optional(),
    mediaId: id.nullable().optional(),
    solutionItemId: id.nullable().optional(),
    badge: z.enum(BADGE_KEYS).nullable().optional(),
    note: z.string().trim().max(500).optional(),
  }),
  async ({ id, ...v }, user) => {
    const i = await theItem(id);
    if (v.code !== undefined) v.code = cleanCode(v.code);
    const st = v.status ?? i.status,
      on = v.publishOn !== undefined ? v.publishOn : i.publishOn;
    if (st === "scheduled" && !on) throw bad("حدد تاريخ النزول");
    if (st === "published" && i.status !== "published") {
      if (i.type === "video" || i.type === "pdf" || i.type === "html") {
        const [m] =
          (v.mediaId ?? i.mediaId)
            ? await db
                .select()
                .from(mediaAssets)
                .where(eq(mediaAssets.id, (v.mediaId ?? i.mediaId)!))
            : [];
        if (!m) throw bad("ما تقدر تنشر عنصرًا بدون ملف");
        if (m.status !== "ready") throw bad("الملف لسا يتجهز. انشره بعد ما يخلص.");
      }
      if (
        i.type === "quiz" &&
        !(
          await db
            .select({ id: questions.id })
            .from(questions)
            .where(and(eq(questions.itemId, id), isNull(questions.deletedAt)))
            .limit(1)
        ).length
      )
        throw bad("أضف أسئلة للاختبار قبل النشر");
    }
    await db.update(items).set(v).where(eq(items.id, id));
    if (v.status && v.status !== i.status)
      await audit(user, `غيّر حالة النشر إلى ${STATUS_AR[v.status]}`, i.title);
    else if (v.isFree !== undefined && v.isFree !== i.isFree)
      await audit(user, v.isFree ? "فعّل المعاينة المجانية" : "ألغى المعاينة المجانية", i.title);
    else await audit(user, "عدّل عنصرًا", v.title ?? i.title);
    return { ok: true };
  },
);
export const itemDelete = action(content, z.object({ id }), async ({ id }, user) => {
  const i = await theItem(id);
  if (i.type === "survey") throw bad("استبيان نهاية المادة ما ينحذف. غيّر حالته إلى مسودة لإخفائه.");
  await db.transaction(async (tx) => {
    await tx.update(items).set({ solutionItemId: null }).where(eq(items.solutionItemId, id));
    await tx.delete(items).where(eq(items.id, id));
    await audit(user, "حذف عنصرًا", i.title, tx);
  });
  return { ok: true };
});
/** ينقل عنصرًا (سحب وإفلات أو قائمة) ويحفظ ترتيب الوجهة كامل */
/** ينقل أكثر من عنصر مرة وحدة، بنفس ترتيبهم، لآخر المجلد */
export const itemsMove = action(
  content,
  z.object({ ids: z.array(id).min(1).max(200), sectionId: id, folderId: id.nullable() }),
  async ({ ids, sectionId, folderId }, user) => {
    const s = one(await db.select().from(sections).where(eq(sections.id, sectionId)), "القسم غير موجود");
    if (s.kind === "head") throw bad("هذا عنوان. اختر القسم اللي تحته");
    if (folderId)
      one(
        await db
          .select()
          .from(folders)
          .where(and(eq(folders.id, folderId), eq(folders.sectionId, sectionId))),
        "المجلد غير موجود",
      );
    return db.transaction(async (tx) => {
      const l = await tx.select().from(items).where(inArray(items.id, ids));
      if (!l.length || l.some((i) => i.courseId !== s.courseId)) throw bad("العناصر لازم تكون من نفس المادة");
      if (s.kind !== "exams" && l.some((i) => i.type === "exam"))
        throw bad("الاختبارات السابقة تنتقل بين أقسام الاختبارات بس");
      let position = await nextPos(tx, sectionId);
      for (const x of ids)
        if (l.some((i) => i.id === x))
          await tx.update(items).set({ sectionId, folderId, position: position++ }).where(eq(items.id, x));
      await audit(user, "نقل عناصر", `${l.length}: ${l.map((i) => i.title).join("، ")}`.slice(0, 200), tx);
      return { moved: l.length };
    });
  },
);
export const itemMove = action(
  content,
  z.object({ id, sectionId: id, folderId: id.nullable(), order: z.array(id).max(1000) }),
  async ({ id, sectionId, folderId, order }, user) => {
    const [d] = await db.select().from(dividers).where(eq(dividers.id, id)),
      i = d
        ? {
            ...d,
            type: null,
            courseId: one(await db.select().from(sections).where(eq(sections.id, d.sectionId))).courseId,
          }
        : await theItem(id);
    const s = one(await db.select().from(sections).where(eq(sections.id, sectionId)));
    if (s.courseId !== i.courseId) throw bad("النقل داخل نفس المادة فقط");
    if (s.kind === "head") throw bad("هذا عنوان. اختر القسم اللي تحته");
    if (i.type === "exam" && s.kind !== "exams") throw bad("الاختبار السابق مكانه أقسام الاختبارات فقط");
    if (folderId)
      one(
        await db
          .select()
          .from(folders)
          .where(and(eq(folders.id, folderId), eq(folders.sectionId, sectionId))),
        "المجلد غير موجود",
      );
    await db.transaction(async (tx) => {
      const t = d ? dividers : items;
      await tx.update(t).set({ sectionId, folderId }).where(eq(t.id, id));
      // الدروس والعناوين الفاصلة لها ترتيب واحد
      const divs = new Set(
        (await tx.select({ id: dividers.id }).from(dividers).where(eq(dividers.sectionId, sectionId))).map(
          (x) => x.id,
        ),
      );
      for (const [position, x] of order.entries()) {
        const t = divs.has(x) ? dividers : items;
        await tx
          .update(t)
          .set({ position })
          .where(and(eq(t.id, x), eq(t.sectionId, sectionId)));
      }
    });
    if (i.sectionId !== sectionId || i.folderId !== folderId) await audit(user, "نقل عنصرًا", i.title);
    return { ok: true };
  },
);
export const publishMany = action(
  content,
  z.object({ ids: z.array(id).min(1).max(500) }),
  async ({ ids }, user) => {
    const r = await db.execute<{ id: string }>(sql`
    update items i set status = 'published' where i.id = any(${sql.raw(`array[${ids.map((x) => `'${x}'::uuid`).join(",")}]`)}) and i.status in ('draft', 'soon') and (
      i.type in ('text','survey')
      or (i.type = 'exam' and exists (select 1 from past_exams e where e.item_id = i.id and (e.questions_media_id is not null or e.answers_media_id is not null or exists (select 1 from exam_videos v where v.item_id = i.id))))
      or (i.type = 'code' and exists (select 1 from java_files j where j.item_id = i.id))
      or (i.type = 'quiz' and exists (select 1 from questions q where q.item_id = i.id and q.deleted_at is null))
      or (i.type in ('video','pdf','html') and exists (select 1 from media_assets m where m.id = i.media_id and m.status = 'ready')))
    returning i.id`);
    if (r.length) await audit(user, "نشر مجموعة عناصر", elements(r.length));
    return { published: r.length, skipped: ids.length - r.length };
  },
);

/* ---------- الفواصل والملفات المرفقة ---------- */
export function parseStamps(text: string, duration: number) {
  const out: { sec: number; label: string }[] = [];
  for (const [n, raw] of text.split(/\n|;/).entries()) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^(\d{1,2}(?::\d{2}){1,2})\s+(.+)$/.exec(line);
    const sec = m ? parseClock(m[1]) : null;
    if (!m || sec === null) throw bad(`السطر ${n + 1}: اكتب الوقت ثم الاسم، مثل 11:56 Ex2`);
    if (duration && sec >= duration)
      throw bad(`السطر ${n + 1}: الوقت ${m[1]} بعد نهاية الفيديو (${clock(duration)})`);
    out.push({ sec, label: m[2].slice(0, 80) });
  }
  if (new Set(out.map((o) => o.sec)).size !== out.length) throw bad("فيه فاصلان بنفس الوقت");
  return out.sort((a, b) => a.sec - b.sec);
}
export const stampsSave = action(
  content,
  z.object({ itemId: id, text: z.string().max(10_000) }),
  async ({ itemId, text }, user) => {
    const i = await theItem(itemId);
    const [m] = i.mediaId ? await db.select().from(mediaAssets).where(eq(mediaAssets.id, i.mediaId)) : [];
    const list = parseStamps(text, m?.durationSec ?? 0);
    await db.transaction(async (tx) => {
      await tx.delete(timestamps).where(eq(timestamps.itemId, itemId));
      if (list.length) await tx.insert(timestamps).values(list.map((s) => ({ itemId, ...s })));
      await audit(user, "عدّل الفواصل الزمنية", i.title, tx);
    });
    return { count: list.length };
  },
);
export const filesSave = action(
  content,
  z.object({ itemId: id, files: z.array(z.object({ mediaId: id, label: title })).max(20) }),
  async ({ itemId, files }, user) => {
    const i = await theItem(itemId);
    await db.transaction(async (tx) => {
      await tx.delete(itemFiles).where(eq(itemFiles.itemId, itemId));
      if (files.length)
        await tx.insert(itemFiles).values(files.map((f, position) => ({ itemId, ...f, position })));
    });
    await audit(user, "عدّل الملفات المرفقة", i.title);
    return { ok: true };
  },
);

/* ---------- ملفات Java ---------- */
const exName = z.string().trim().min(1, "اكتب اسم الاكسرسايز").max(40);
export const javaUpload = action(
  content,
  z.object({
    itemId: id,
    files: z
      .array(z.object({ name: z.string().max(200), b64: z.string().max(6_000_000) }))
      .min(1)
      .max(60),
    exercise: exName.nullable().optional(),
  }),
  async ({ itemId, files, exercise }, user) => {
    const i = await theItem(itemId);
    if (i.type !== "code") throw bad("هذا العنصر مو لملفات Java");
    const found: { name: string; code: string }[] = [];
    const add = (name: string, buf: Uint8Array) => {
      if (buf.length > 500_000) throw bad(`الملف ${name} كبير جدًا`);
      let code: string;
      try {
        code = new TextDecoder("utf-8", { fatal: true }).decode(buf);
      } catch {
        code = new TextDecoder("windows-1256").decode(buf);
      } // ملفات Eclipse القديمة
      if (code.includes("\0")) throw bad(`الملف ${name} مو ملف نصي`);
      found.push({ name: name.split(/[\\/]/).pop()!, code: cleanCode(code) });
    };
    for (const f of files) {
      const buf = new Uint8Array(Buffer.from(f.b64, "base64"));
      if (/\.java$/i.test(f.name)) add(f.name, buf);
      else if (/\.zip$/i.test(f.name))
        for (const [n, b] of Object.entries(
          safeUnzip(buf, (n) => /\.java$/i.test(n) && !/(^|\/)(__MACOSX|\.)/.test(n)),
        ).sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })))
          add(n, b);
      else throw bad("ارفع ملفات .java أو ZIP فقط");
    }
    if (!found.length) throw bad("ما لقينا ملفات .java");
    if (exercise && !i.codeGroups?.includes(exercise)) throw bad("هذا الاكسرسايز ما عاد موجود. حدّث الصفحة.");
    const now = await db
      .select({ id: javaFiles.id, name: javaFiles.name, ex: javaFiles.exercises })
      .from(javaFiles)
      .where(eq(javaFiles.itemId, itemId));
    let pos = now.length,
      added = 0,
      replaced = 0;
    await db.transaction(async (tx) => {
      for (const f of found) {
        const same = now.filter((x) => x.name === f.name),
          hit = exercise
            ? same.find((x) => x.ex.includes(exercise))
            : (same.find((x) => !x.ex.length) ?? (same.length === 1 ? same[0] : undefined));
        if (hit && (!exercise || hit.ex.length === 1)) {
          await tx.update(javaFiles).set({ code: f.code }).where(eq(javaFiles.id, hit.id));
          replaced++;
          continue;
        }
        // الملف مشترك مع اكسرسايز ثاني: نترك نسخته القديمة هناك، والجديدة لهذا بس
        if (hit) {
          hit.ex = hit.ex.filter((x) => x !== exercise);
          await tx.update(javaFiles).set({ exercises: hit.ex }).where(eq(javaFiles.id, hit.id));
        }
        const no = /ex(?:ercise)?_?(\d+)/i.exec(f.name)?.[1],
          ex = exercise ? [exercise] : no && !i.codeGroups ? [`Ex${no}`] : [];
        const [n] = await tx
          .insert(javaFiles)
          .values({ itemId, ...f, exercises: ex, position: pos++ })
          .returning({ id: javaFiles.id });
        now.push({ id: n.id, name: f.name, ex });
        added++;
      }
      await audit(user, exercise ? `رفع ملفات حل ${exercise}` : "رفع ملفات حل", i.title, tx);
    });
    return { added, replaced };
  },
);
/** في أي اكسرسايز يطلع الملف. نفس الاسم ما يتكرر داخل الاكسرسايز الواحد */
export const javaSave = action(
  content,
  z.object({ id, exercises: z.array(exName).max(20) }),
  async ({ id, exercises }) => {
    const f = one(await db.select().from(javaFiles).where(eq(javaFiles.id, id))),
      ex = [...new Set(exercises)];
    for (const o of await db
      .select()
      .from(javaFiles)
      .where(and(eq(javaFiles.itemId, f.itemId), eq(javaFiles.name, f.name)))) {
      const k = o.id !== id && ex.find((x) => o.exercises.includes(x));
      if (k) throw bad(`فيه ملف ثاني اسمه ${f.name} في ${k}`);
    }
    await db.update(javaFiles).set({ exercises: ex }).where(eq(javaFiles.id, id));
    return { ok: true };
  },
);
/** كل اكسرسايز لحاله أو كلها مع بعض، وإضافة اكسرسايز وتسميته وحذفه */
export const codeGroupsSave = action(
  content,
  z.object({
    itemId: id,
    groups: z.array(exName).min(1).max(20).nullable(),
    rename: z.object({ from: exName, to: exName }).optional(),
  }),
  async ({ itemId, groups, rename }, user) => {
    const i = await theItem(itemId);
    if (i.type !== "code") throw bad("هذا العنصر مو لملفات Java");
    if (groups && new Set(groups).size !== groups.length) throw bad("فيه اكسرسايز بنفس الاسم");
    if (
      rename &&
      (!i.codeGroups?.includes(rename.from) || !groups?.includes(rename.to) || groups.includes(rename.from))
    )
      throw bad("حدّث الصفحة وحاول مرة ثانية");
    await db.transaction(async (tx) => {
      await tx.update(items).set({ codeGroups: groups }).where(eq(items.id, itemId));
      const gone =
        groups && i.codeGroups ? i.codeGroups.filter((x) => !groups.includes(x) && x !== rename?.from) : [];
      if (rename || gone.length)
        for (const f of await tx.select().from(javaFiles).where(eq(javaFiles.itemId, itemId))) {
          const ex = f.exercises
            .filter((x) => !gone.includes(x))
            .map((x) => (x === rename?.from ? rename.to : x));
          if (f.exercises.length && !ex.length)
            await tx.delete(javaFiles).where(eq(javaFiles.id, f.id)); // كان لهذا الاكسرسايز بس
          else if (ex.join() !== f.exercises.join())
            await tx.update(javaFiles).set({ exercises: ex }).where(eq(javaFiles.id, f.id));
        }
      await audit(
        user,
        !groups
          ? "جمع ملفات الحل مع بعض"
          : !i.codeGroups
            ? "قسّم ملفات الحل حسب الاكسرسايز"
            : gone.length
              ? `حذف ${gone.join("، ")} من ملفات الحل`
              : "عدّل اكسرسايزات ملفات الحل",
        i.title,
        tx,
      );
    });
    return { ok: true };
  },
);
export const javaOrder = action(
  content,
  z.object({ itemId: id, ids: z.array(id).max(200) }),
  async ({ itemId, ids }) => {
    await db.transaction(async (tx) => {
      for (const [position, i] of ids.entries())
        await tx
          .update(javaFiles)
          .set({ position })
          .where(and(eq(javaFiles.id, i), eq(javaFiles.itemId, itemId)));
    });
    return { ok: true };
  },
);
export const javaDelete = action(content, z.object({ id }), async ({ id }, user) => {
  const f = one(await db.delete(javaFiles).where(eq(javaFiles.id, id)).returning());
  await audit(user, "حذف ملف حل", f.name);
  return { ok: true };
});
export const examSave = action(
  content,
  z.object({
    itemId: id,
    kind: z.enum(EXAM_KINDS),
    minutes: z.number().int().min(1, "أقل مدة دقيقة").max(300).nullable().default(null),
    termLabel: z.string().trim().max(60),
    doctor: z.string().trim().max(60),
    chapters: z.array(z.number().int().min(1).max(40)).max(40),
    questionsMediaId: id.nullable(),
    answersMediaId: id.nullable(),
    bankExamId: id.nullable().optional(),
    videos: z.array(z.object({ mediaId: id, title })).max(40),
  }),
  async ({ itemId, videos, ...v }, user) => {
    const i = await theItem(itemId);
    if (i.type !== "exam") throw bad("هذا العنصر مو حزمة اختبار");
    const [x] = v.bankExamId
      ? await db
          .select({ id: bankExams.id })
          .from(bankExams)
          .where(and(eq(bankExams.id, v.bankExamId), eq(bankExams.courseId, i.courseId)))
      : [];
    if (v.bankExamId && !x) throw bad("الحل التفاعلي غير موجود في بنك هذه المادة. حدّث الصفحة.");
    if (v.kind !== "Quiz") v.doctor = ""; // الاختبارات موحدة، والكويز بس يختلف من دكتور لدكتور
    await db.transaction(async (tx) => {
      await tx
        .update(pastExams)
        .set({ ...v, chapters: [...new Set(v.chapters)].sort((a, b) => a - b) })
        .where(eq(pastExams.itemId, itemId));
      // نفس الحل ما يرتبط باختبارين، ونوعه يتبع الحزمة
      if (x) {
        await tx
          .update(pastExams)
          .set({ bankExamId: null })
          .where(and(eq(pastExams.bankExamId, x.id), ne(pastExams.itemId, itemId)));
        await tx
          .update(bankExams)
          .set({ kind: v.minutes ? "mock" : "past", examKind: v.kind })
          .where(eq(bankExams.id, x.id));
      }
      await tx.delete(examVideos).where(eq(examVideos.itemId, itemId));
      if (videos.length)
        await tx.insert(examVideos).values(videos.map((x, position) => ({ itemId, ...x, position })));
      await audit(user, "عدّل حزمة اختبار", i.title, tx);
    });
    return { ok: true };
  },
);

/** حل تفاعلي ما له ورقة: ننشئ له حزمة في قسم نوعه، ويرفع أحمد ورقته وفيديوهاته فيها */
export const examPack = action(content, z.object({ id }), async ({ id }, user) => {
  const b = one(await db.select().from(bankExams).where(eq(bankExams.id, id)), "الاختبار غير موجود"),
    [has] = await db.select().from(pastExams).where(eq(pastExams.bankExamId, id));
  if (has) return { id: has.itemId };
  const secs = await db
      .select()
      .from(sections)
      .where(and(eq(sections.courseId, b.courseId), eq(sections.kind, "exams")))
      .orderBy(asc(sections.position)),
    s = secs.find((x) => x.title.toLowerCase().startsWith(b.examKind.toLowerCase())) ?? secs[0];
  if (!s) throw bad("ما فيه قسم اختبارات في المادة. أضفه من «المواد والمحتوى» أول.");
  return db.transaction(async (tx) => {
    const [f] = await tx
      .select()
      .from(folders)
      .where(and(eq(folders.sectionId, s.id), eq(folders.name, EXAM_FOLDERS[b.kind === "mock" ? 2 : 1])));
    const [i] = await tx
      .insert(items)
      .values({
        courseId: b.courseId,
        sectionId: s.id,
        folderId: f?.id ?? null,
        type: "exam",
        title: `${b.examKind} | ${b.title}`,
        status: b.live ? "published" : "draft",
        isFree: b.isFree,
        notifiedAt: new Date(), // الاختبار موجود من قبل، فما نرسل عنه إشعار
        position: await nextPos(tx, s.id),
      })
      .returning();
    await tx.insert(pastExams).values({
      itemId: i.id,
      kind: b.examKind,
      minutes: b.kind === "mock" ? b.minutes : null,
      bankExamId: b.id,
    });
    await audit(user, "جهّز مكان ورقة الاختبار", i.title, tx);
    return { id: i.id };
  });
});

/* ---------- القالب ونسخ المادة ---------- */
/** نسخ هيكل المادة للفصل القادم: مادة جديدة بنفس الأقسام والمجلدات والعناوين كمسودات، والملفات مربوطة من المكتبة بدون تكرار */
export const cloneCourse = action(
  content,
  z.object({ courseId: id, label: z.string().trim().min(1, "اكتب اسم الفصل").max(60) }),
  async ({ courseId, label }, user) => {
    const c = one(await db.select().from(courses).where(eq(courses.id, courseId)));
    return db.transaction(async (tx) => {
      const secs = await tx.select().from(sections).where(eq(sections.courseId, courseId));
      let n = 0;
      const map = new Map<string, string>(),
        secMap = new Map<string, string>();
      const slug = `${c.slug}-${Date.now().toString(36)}`;
      const [{ p }] = await tx.select({ p: max(courses.position) }).from(courses);
      const [nc] = await tx
        .insert(courses)
        .values({
          slug,
          name: `${c.name} — ${label}`,
          nameAr: c.nameAr,
          code: c.code,
          description: c.description,
          price: c.price,
          groupPrice: c.groupPrice,
          groupMin: c.groupMin,
          groupUrl: "",
          alertsUrl: "",
          introMediaId: c.introMediaId,
          position: (p ?? 0) + 1,
          hidden: true,
          clonedFrom: c.id,
          bankFree: c.bankFree,
          bankCtl: c.bankCtl,
        })
        .returning();
      for (const s of secs) {
        const [ns] = await tx
          .insert(sections)
          .values({
            courseId: nc.id,
            kind: s.kind,
            number: s.number,
            title: s.title,
            position: s.position,
            hidden: s.hidden,
          })
          .returning();
        secMap.set(s.id, ns.id);
        const fm = new Map<string, string>();
        for (const f of flatFolders(await tx.select().from(folders).where(eq(folders.sectionId, s.id))))
          fm.set(
            f.id,
            (
              await tx
                .insert(folders)
                .values({
                  sectionId: ns.id,
                  name: f.name,
                  hidden: f.hidden,
                  parentId: f.parentId ? fm.get(f.parentId) : null,
                  position: f.position,
                })
                .returning()
            )[0].id,
          );
        for (const { id: _d, ...d } of await tx.select().from(dividers).where(eq(dividers.sectionId, s.id)))
          await tx
            .insert(dividers)
            .values({ ...d, sectionId: ns.id, folderId: d.folderId ? fm.get(d.folderId) : null });
        for (const { id: old, createdAt: _c, notifiedAt: _n, ...i } of await tx
          .select()
          .from(items)
          .where(eq(items.sectionId, s.id))) {
          const [ni] = await tx
            .insert(items)
            .values({
              ...i,
              courseId: nc.id,
              sectionId: ns.id,
              folderId: i.folderId ? fm.get(i.folderId) : null,
              status: "draft",
              publishOn: null,
            })
            .returning();
          map.set(old, ni.id);
          n++;
        }
      }
      const exams = new Map<string, string>(),
        bank = await copyBank(tx, courseId, nc.id, map, exams);
      for (const [old, now] of map) {
        const copy = async <T extends { id: string; itemId: string }>(
          t: typeof timestamps | typeof itemFiles | typeof javaFiles | typeof examVideos,
        ) => {
          const rows = (await tx
            .select()
            .from(t as typeof timestamps)
            .where(eq((t as typeof timestamps).itemId, old))) as unknown as T[];
          if (rows.length)
            await tx
              .insert(t as typeof timestamps)
              .values(rows.map(({ id: _i, ...r }) => ({ ...r, itemId: now })) as never);
        };
        await copy(timestamps);
        await copy(itemFiles);
        await copy(javaFiles);
        await copy(examVideos);
        for (const x of await tx.select().from(pastExams).where(eq(pastExams.itemId, old)))
          await tx
            .insert(pastExams)
            .values({ ...x, itemId: now, bankExamId: (x.bankExamId && exams.get(x.bankExamId)) || null });
        for (const x of await tx.select().from(quizzes).where(eq(quizzes.itemId, old)))
          await tx.insert(quizzes).values({ ...x, itemId: now });
        for (const { id: _i, ...x } of await tx
          .select()
          .from(questions)
          .where(and(eq(questions.itemId, old), isNull(questions.deletedAt))))
          await tx.insert(questions).values({
            ...x,
            itemId: now,
            lessonItemId: null,
            bankId: x.bankId ? (bank.get(x.bankId) ?? null) : null,
            lessonIds: x.lessonIds.flatMap((l) => map.get(l) ?? []),
          });
        const [i] = await tx.select().from(items).where(eq(items.id, now));
        if (i.solutionItemId)
          await tx
            .update(items)
            .set({ solutionItemId: map.get(i.solutionItemId) ?? null })
            .where(eq(items.id, now));
      }
      for (const { id: _i, createdAt: _c, ...x } of await tx
        .select()
        .from(studyPlans)
        .where(eq(studyPlans.courseId, courseId)))
        if (x.sectionId)
          await tx.insert(studyPlans).values({
            ...x,
            courseId: nc.id,
            sectionId: secMap.get(x.sectionId),
            itemIds: x.itemIds.flatMap((k) => map.get(k) ?? []),
            steps: x.steps.map((st) => ({ ...st, itemIds: st.itemIds.flatMap((k) => map.get(k) ?? []) })),
          });
      await audit(user, "نسخ هيكل المادة", nc.name, tx);
      return { slug, name: nc.name, sections: secs.length, items: n };
    });
  },
);

/** يعتمد نسخة الفصل القادم: تاخذ مكان المادة الأصلية، ومشتركو النسخة السابقة يكملون عليها لين تنتهي صلاحيتهم */
export const cloneActivate = action(content, z.object({ courseId: id }), async ({ courseId }, user) => {
  const n = one(await db.select().from(courses).where(eq(courses.id, courseId)));
  if (!n.hidden || !n.clonedFrom) throw bad("هذه المادة مو نسخة للفصل القادم");
  const o = one(await db.select().from(courses).where(eq(courses.id, n.clonedFrom)));
  if (o.hidden) throw bad("المادة الأصلية انتقلت من قبل");
  await db.transaction(async (tx) => {
    await tx
      .update(courses)
      .set({
        slug: `${o.slug}-old-${Date.now().toString(36)}`,
        name: `${o.name} (نسخة سابقة)`,
        hidden: true,
        clonedFrom: null,
      })
      .where(eq(courses.id, o.id));
    await tx
      .update(courses)
      .set({
        slug: o.slug,
        name: o.name,
        price: o.price,
        salePrice: o.salePrice,
        saleUntil: o.saleUntil,
        position: o.position,
        hidden: false,
        clonedFrom: null,
        groupUrl: n.groupUrl || o.groupUrl,
        alertsUrl: n.alertsUrl || o.alertsUrl,
      })
      .where(eq(courses.id, n.id));
    await audit(user, "اعتمد نسخة الفصل القادم", o.name, tx);
  });
  return { slug: o.slug };
});
export const cloneDelete = action(content, z.object({ courseId: id }), async ({ courseId }, user) => {
  const c = one(await db.select().from(courses).where(eq(courses.id, courseId)));
  if (!c.hidden || !c.clonedFrom) throw bad("تقدر تحذف نسخة ما انعتمدت فقط");
  await db.delete(courses).where(eq(courses.id, courseId));
  await audit(user, "حذف نسخة مادة", c.name);
  return { ok: true };
});

/* ---------- مكتبة الوسائط ---------- */
const media = { perm: "media" } as const;
export const uploadStart = action(
  media,
  z.object({
    kind: z.enum(["video", "pdf", "html"]),
    name: z.string().min(1).max(200),
    size: z.number().positive(),
  }),
  ({ kind, name, size }) => startUpload(kind, name, size),
);
export const uploadFinish = action(media, z.object({ assetId: id }), async ({ assetId }, user) => {
  const a = one(await db.select().from(mediaAssets).where(eq(mediaAssets.id, assetId)));
  if (a.status === "uploading") {
    await finishUpload(a);
    await audit(user, "رفع ملفًا", a.name);
  }
  return { ok: true };
});
/** يحط ملفات في مادة أو أكثر داخل المكتبة، وممكن يضيفها كدروس (مسودات) في أكثر من قسم بضغطة وحدة. الملف نفسه ما يتكرر */
export const mediaPlace = action(
  media,
  z.object({
    files: z
      .array(z.object({ id, title: z.string().trim().max(200).default("") }))
      .min(1)
      .max(50),
    courseIds: z.array(id).max(50),
    spots: z
      .array(z.object({ sectionId: id, folderId: id.nullable().default(null) }))
      .max(20)
      .default([]),
  }),
  async ({ files, courseIds, spots }, user) => {
    if (spots.length && !can(user, "content")) throw forbidden("إضافة الدروس تحتاج صلاحية المحتوى");
    if (
      courseIds.length &&
      (await db.select({ id: courses.id }).from(courses).where(inArray(courses.id, courseIds))).length !==
        new Set(courseIds).size
    )
      throw missing("المادة غير موجودة");
    return db.transaction(async (tx) => {
      const list = await tx
        .select()
        .from(mediaAssets)
        .where(
          inArray(
            mediaAssets.id,
            files.map((f) => f.id),
          ),
        );
      if (list.length !== files.length) throw missing("فيه ملف ما عاد موجود في المكتبة");
      for (const a of list)
        await tx
          .update(mediaAssets)
          .set({ courseIds: [...new Set(courseIds)] })
          .where(eq(mediaAssets.id, a.id));
      let added = 0;
      for (const x of spots) {
        const s = one(
          await tx.select().from(sections).where(eq(sections.id, x.sectionId)),
          "القسم غير موجود",
        );
        if (s.kind === "head") throw bad("اختر القسم اللي داخل التبويب");
        if (x.folderId)
          one(
            await tx
              .select({ id: folders.id })
              .from(folders)
              .where(and(eq(folders.id, x.folderId), eq(folders.sectionId, s.id))),
            "المجلد غير موجود في هذا القسم",
          );
        let position = await nextPos(tx, s.id);
        for (const f of files) {
          const a = list.find((y) => y.id === f.id)!;
          await tx.insert(items).values({
            courseId: s.courseId,
            sectionId: s.id,
            folderId: x.folderId,
            type: a.kind,
            title: f.title || fileTitle(a.name),
            mediaId: a.id,
            position: position++,
          });
          added++;
        }
      }
      await audit(
        user,
        added ? "أضاف ملفات كدروس" : "رتّب ملفات المكتبة",
        list
          .map((a) => a.name)
          .join("، ")
          .slice(0, 200),
        tx,
      );
      return { added };
    });
  },
);
export const assetStatus = action(media, z.object({ ids: z.array(id).max(50) }), async ({ ids }) => {
  if (!ids.length) return [];
  for (const a of await db.select().from(mediaAssets).where(inArray(mediaAssets.id, ids)))
    await refreshAsset(a).catch(console.error);
  return db
    .select({
      id: mediaAssets.id,
      status: mediaAssets.status,
      durationSec: mediaAssets.durationSec,
      error: mediaAssets.error,
    })
    .from(mediaAssets)
    .where(inArray(mediaAssets.id, ids));
});
export const mediaRename = action(media, z.object({ id, name: title }), async ({ id, name }) => {
  const a = one(await db.select().from(mediaAssets).where(eq(mediaAssets.id, id))),
    ext = /\.\w{2,4}$/.exec(a.name)?.[0] ?? "";
  await db
    .update(mediaAssets)
    .set({ name: ext && !name.toLowerCase().endsWith(ext.toLowerCase()) ? name + ext : name })
    .where(eq(mediaAssets.id, id));
  return { ok: true };
});
/* ---------- مجلدات المكتبة ---------- */
const mfName = z.string().trim().min(1, "اكتب اسم المجلد").max(80);
/** الاسم ما يتكرر في نفس المكان */
const freeName = async (tx: Tx, name: string, parentId: string | null, but?: string) => {
  const l = await tx.select().from(mediaFolders);
  if (l.some((f) => f.id !== but && f.parentId === parentId && f.name.toLowerCase() === name.toLowerCase()))
    throw bad("فيه مجلد بنفس الاسم هنا");
  return l;
};
export const mediaFolderAdd = action(
  media,
  z.object({ name: mfName, parentId: id.nullable().default(null), ids: z.array(id).max(200).default([]) }),
  async ({ name, parentId, ids }, user) =>
    db.transaction(async (tx) => {
      const l = await freeName(tx, name, parentId);
      if (
        parentId &&
        one(
          l.filter((f) => f.id === parentId),
          "المجلد غير موجود",
        ).parentId
      )
        throw bad("المجلدات مستويين بس");
      const [f] = await tx.insert(mediaFolders).values({ name, parentId }).returning();
      if (ids.length)
        await tx.update(mediaAssets).set({ folderId: f.id }).where(inArray(mediaAssets.id, ids));
      await audit(user, "أضاف مجلدًا في المكتبة", name, tx);
      return { id: f.id };
    }),
);
export const mediaFolderSave = action(media, z.object({ id, name: mfName }), async ({ id, name }, user) =>
  db.transaction(async (tx) => {
    const f = one(await tx.select().from(mediaFolders).where(eq(mediaFolders.id, id)), "المجلد غير موجود");
    await freeName(tx, name, f.parentId, id);
    await tx.update(mediaFolders).set({ name }).where(eq(mediaFolders.id, id));
    await audit(user, "غيّر اسم مجلد في المكتبة", `${f.name} ← ${name}`, tx);
    return { ok: true };
  }),
);
/** ما ينحذف ولا ملف: ملفاته ومجلداته تطلع للمكان اللي فوقه */
export const mediaFolderDelete = action(media, z.object({ id }), async ({ id }, user) =>
  db.transaction(async (tx) => {
    const f = one(await tx.select().from(mediaFolders).where(eq(mediaFolders.id, id)), "المجلد غير موجود");
    await tx.update(mediaAssets).set({ folderId: f.parentId }).where(eq(mediaAssets.folderId, id));
    await tx.update(mediaFolders).set({ parentId: f.parentId }).where(eq(mediaFolders.parentId, id));
    await tx.delete(mediaFolders).where(eq(mediaFolders.id, id));
    await audit(user, "حذف مجلدًا من المكتبة", f.name, tx);
    return { ok: true };
  }),
);
export const mediaMove = action(
  media,
  z.object({ ids: z.array(id).min(1).max(200), folderId: id.nullable() }),
  async ({ ids, folderId }, user) => {
    const f = folderId
      ? one(await db.select().from(mediaFolders).where(eq(mediaFolders.id, folderId)), "المجلد غير موجود")
      : null;
    await db.update(mediaAssets).set({ folderId }).where(inArray(mediaAssets.id, ids));
    await audit(user, "نقل ملفات في المكتبة", `${ids.length} إلى ${f?.name ?? "برا المجلدات"}`);
    return { ok: true };
  },
);
/** يرتب الملفات اللي برا المجلدات: مجلد لكل مادة، وداخله مجلد لكل قسم الملف مستخدم فيه */
export const mediaSort = action(media, z.object({}), async (_, user) => {
  const loose = await library().then((l) => l.filter((a) => !a.folderId && a.spots.length));
  return db.transaction(async (tx) => {
    const all = await tx.select().from(mediaFolders);
    const get = async (name: string, parentId: string | null) => {
      const x = all.find((f) => f.parentId === parentId && f.name === name);
      if (x) return x.id;
      const [f] = await tx.insert(mediaFolders).values({ name, parentId }).returning();
      all.push(f);
      return f.id;
    };
    for (const a of loose) {
      const cs = [...new Set(a.spots.map((s) => s.course))],
        ss = [...new Set(a.spots.map((s) => s.section))],
        top = await get((cs.length > 1 ? "مشترك بين المواد" : cs[0]).slice(0, 80), null),
        folderId = cs.length === 1 && ss.length === 1 && ss[0] ? await get(ss[0].slice(0, 80), top) : top;
      await tx.update(mediaAssets).set({ folderId }).where(eq(mediaAssets.id, a.id));
    }
    await audit(user, "رتّب المكتبة في مجلدات", String(loose.length), tx);
    return { moved: loose.length };
  });
});
/** يفتح الملف من المكتبة نفسها، عشان يتأكد منه قبل ما يستخدمه */
export const mediaOpen = action(media, z.object({ id }), async ({ id }) => {
  const a = one(await db.select().from(mediaAssets).where(eq(mediaAssets.id, id)), "الملف غير موجود");
  if (a.status !== "ready") throw bad("الملف لسا ما جهز");
  return {
    kind: a.kind,
    duration: a.durationSec,
    url: a.kind === "video" ? playbackUrl(a, await sessionTag()) : await fileUrl(a, false),
  };
});
export const mediaDelete = action(media, z.object({ id }), async ({ id }, user) => {
  const a = one(await db.select().from(mediaAssets).where(eq(mediaAssets.id, id)));
  const [{ n }] = await db.execute<{
    n: number;
  }>(sql`select (select count(*) from items where media_id = ${id}) + (select count(*) from item_files where media_id = ${id}) + (select count(*) from exam_videos where media_id = ${id})
    + (select count(*)
      from past_exams
      where questions_media_id = ${id} or answers_media_id = ${id}) + (select count(*)
      from courses
      where intro_media_id = ${id}) + (select count(*)
      from questions
      where file_media_id = ${id} and deleted_at is null) + (select count(*)
      from settings
      where key = 'site' and value->>'introMediaId' = ${id}) as n`);
  if (Number(n)) throw bad("الملف مستخدم في المادة. افصله من العناصر أولًا.");
  await deleteAsset(a);
  await audit(user, "حذف ملفًا من المكتبة", a.name);
  return { ok: true };
});

/* ---------- الرفع الجماعي ---------- */
export const BULK_COLS = [
  "المادة",
  "القسم",
  "المجلد",
  "الترتيب",
  "العنوان",
  "اسم الملف",
  "الفواصل",
  "مجاني/مدفوع",
] as const;
export type BulkRow = { n: number; cells: string[]; problems: string[] };
const bulk = { perm: "bulk" } as const;

async function checkRows(rows: string[][]) {
  const [cs, med] = await Promise.all([db.select().from(courses), db.select().from(mediaAssets)]);
  const secs = await db.select().from(sections);
  return rows.map((r, k) => {
    const c = r.map((x) => String(x ?? "").trim());
    const [course, section, , pos, ttl, file, stamps, free] = c;
    const p: string[] = [];
    const co = cs.find((x) =>
      [x.name, x.code, x.slug].some((v) => v.toLowerCase() === course?.toLowerCase()),
    );
    if (!co) p.push("المادة غير معروفة");
    if (!section) p.push("القسم ناقص");
    else if (
      co &&
      !secs.some((s) => s.courseId === co.id && matchSection(s, section)) &&
      !/^chapter\s+\d+/i.test(section)
    )
      p.push("القسم غير موجود");
    if (!ttl) p.push("العنوان ناقص");
    const m = med.find((x) => x.name.toLowerCase() === file?.toLowerCase());
    if (!file) p.push("اسم الملف ناقص");
    else if (!m) p.push("الملف مو في المكتبة");
    if (pos && !/^\d+$/.test(pos)) p.push("الترتيب لازم يكون رقمًا");
    if (stamps)
      try {
        parseStamps(stamps, m?.durationSec ?? 0);
      } catch (e) {
        p.push(`الفواصل: ${(e as Error).message}`);
      }
    if (free && !["مجاني", "مدفوع"].includes(free)) p.push("اكتب مجاني أو مدفوع");
    return { n: k + 2, cells: BULK_COLS.map((_, i) => c[i] ?? ""), problems: p } satisfies BulkRow;
  });
}
const plain = (t: string) => t.toLowerCase().replace(/[\s()|\-_]+/g, "");
const matchSection = (s: { title: string; kind: string; number: number | null }, name: string) => {
  const ch = /^chapter\s+(\d+)/i.exec(name);
  return ch
    ? s.kind === "chapter" && s.number === +ch[1]
    : s.kind !== "head" && s.title.trim() === name.trim();
};
export const bulkPreview = action(bulk, z.object({ b64: z.string().max(14_000_000) }), async ({ b64 }) => {
  const all = readXlsx(new Uint8Array(Buffer.from(b64, "base64")));
  const head = all[0] ?? [];
  const idx = BULK_COLS.map((c) => head.findIndex((h) => h.replace(/\s/g, "") === c.replace(/\s/g, "")));
  const lost = BULK_COLS.filter(
    (_, i) => idx[i] < 0 && !["المجلد", "الفواصل", "الترتيب"].includes(BULK_COLS[i]),
  );
  if (lost.length) throw bad(`الأعمدة الناقصة في الملف: ${lost.join("، ")}. نزّل النموذج وعبّيه.`);
  const rows = all.slice(1).map((r) => idx.map((i) => (i < 0 ? "" : (r[i] ?? ""))));
  if (!rows.length) throw bad("الملف ما فيه صفوف");
  return { rows: await checkRows(rows) };
});
export const bulkImport = action(
  bulk,
  z.object({
    rows: z
      .array(z.array(z.string().max(5000)).length(BULK_COLS.length))
      .min(1)
      .max(2000),
  }),
  async ({ rows }, user) => {
    const checked = await checkRows(rows);
    const tpl = (await getSettings()).folderTemplate;
    const cs = await db.select().from(courses),
      med = await db.select().from(mediaAssets);
    let n = 0,
      partial = 0;
    await db.transaction(async (tx) => {
      for (const { cells, problems } of checked) {
        const [course, section, folder, pos, ttl, file, stamps, free] = cells;
        const co = cs.find((x) =>
          [x.name, x.code, x.slug].some((v) => v.toLowerCase() === course.toLowerCase()),
        );
        if (!co || !section || problems.includes("القسم غير موجود")) continue; // بدون مكان واضح ما ينستورد
        const secs = await tx
          .select()
          .from(sections)
          .where(eq(sections.courseId, co.id))
          .orderBy(asc(sections.position));
        let s = secs.find((x) => matchSection(x, section));
        if (!s) {
          const num = +/\d+/.exec(section)![0],
            less = secs.findLastIndex((x) => x.kind === "chapter" && (x.number ?? 0) < num),
            next = secs.findIndex((x) => x.kind === "chapter"),
            at = less >= 0 ? less + 1 : next >= 0 ? next : secs.length;
          for (const [i, x] of secs.entries())
            if (i >= at)
              await tx
                .update(sections)
                .set({ position: i + 1 })
                .where(eq(sections.id, x.id));
          [s] = await tx
            .insert(sections)
            .values({ courseId: co.id, kind: "chapter", number: num, title: section, position: at })
            .returning();
          await tx
            .insert(folders)
            .values(tpl.map((name, position) => ({ sectionId: s!.id, name, position })));
        }
        let folderId: string | null = null;
        if (folder) {
          const fs = await tx.select().from(folders).where(eq(folders.sectionId, s.id));
          folderId =
            (fs.find((f) => f.name === folder && !f.parentId) ?? fs.find((f) => f.name === folder))?.id ??
            (
              await tx
                .insert(folders)
                .values({ sectionId: s.id, name: folder, position: fs.length })
                .returning()
            )[0].id;
        }
        const m = med.find((x) => x.name.toLowerCase() === file.toLowerCase());
        // عنوان موجود بدون ملف (من هيكل المادة): نركّب عليه الملف بدل ما نكرره
        const same = m
          ? (
              await tx
                .select()
                .from(items)
                .where(and(eq(items.sectionId, s.id), isNull(items.mediaId), eq(items.type, m.kind)))
            ).find((x) => plain(x.title) === plain(ttl))
          : undefined;
        const [i] = same
          ? await tx
              .update(items)
              .set({ mediaId: m!.id, ...(folderId && { folderId }) })
              .where(eq(items.id, same.id))
              .returning()
          : await tx
              .insert(items)
              .values({
                courseId: co.id,
                sectionId: s.id,
                folderId,
                type: m?.kind ?? (/\.pdf$/i.test(file) ? "pdf" : /\.html?$/i.test(file) ? "html" : "video"),
                title: ttl || "عنصر بدون عنوان",
                status: "draft",
                isFree: free === "مجاني",
                mediaId: m?.id ?? null,
                position: /^\d+$/.test(pos) ? +pos : await nextPos(tx, s.id),
              })
              .returning();
        if (stamps && !problems.some((p) => p.startsWith("الفواصل"))) {
          const l = parseStamps(stamps, m?.durationSec ?? 0);
          if (l.length) await tx.insert(timestamps).values(l.map((x) => ({ itemId: i.id, ...x })));
        }
        n++;
        if (problems.length) partial++;
      }
      await audit(user, "استيراد جماعي", elements(n), tx);
    });
    return { imported: n, partial, skipped: rows.length - n };
  },
);

/* ---------- بناء الاختبارات القصيرة ---------- */
const quiz = { perm: "quizzes" } as const;
const how = {
  interactive: z.boolean().default(false),
  timed: z.boolean().default(true),
  minutes: z.number().int().min(1, "أقل مدة دقيقة واحدة").max(240).default(10),
  oneByOne: z.boolean().default(false),
};
export const quizSettings = action(quiz, z.object({ itemId: id, ...how }), async ({ itemId, ...v }, user) => {
  one(await db.update(quizzes).set(v).where(eq(quizzes.itemId, itemId)).returning());
  await audit(user, "عدّل إعدادات اختبار", (await theItem(itemId)).title);
  return { ok: true };
});
/** يضيف اختبار جديد ويحدد مكانه في المادة، من صفحة الاختبارات نفسها */
const place = async (sectionId: string, folderId: string | null) => {
  const s = one(await db.select().from(sections).where(eq(sections.id, sectionId)), "اختر مكان الاختبار");
  if (s.kind === "head") throw bad("هذا عنوان. اختر القسم اللي تحته");
  if (folderId)
    one(
      await db
        .select()
        .from(folders)
        .where(and(eq(folders.id, folderId), eq(folders.sectionId, sectionId))),
      "المجلد غير موجود",
    );
  return s;
};
export const quizAdd = action(
  quiz,
  z.object({ sectionId: id, folderId: id.nullable(), title, ...how }),
  async ({ sectionId, folderId, title, ...v }, user) => {
    const s = await place(sectionId, folderId);
    return db.transaction(async (tx) => {
      const [i] = await tx
        .insert(items)
        .values({
          courseId: s.courseId,
          sectionId,
          folderId,
          type: "quiz",
          title,
          position: await nextPos(tx, sectionId),
        })
        .returning();
      await tx.insert(quizzes).values({ itemId: i.id, ...v });
      await audit(user, "أضاف اختبارًا قصيرًا", title, tx);
      return { id: i.id };
    });
  },
);
/** عنوان الاختبار ومكانه وحالته */
export const quizPlace = action(
  quiz,
  z.object({
    itemId: id,
    sectionId: id,
    folderId: id.nullable(),
    title,
    status: z.enum(["draft", "published", "soon"]),
    isFree: z.boolean().optional(),
  }),
  async ({ itemId, sectionId, folderId, title, status, isFree }, user) => {
    const i = await theItem(itemId),
      s = await place(sectionId, folderId);
    if (i.type !== "quiz") throw missing();
    if (s.courseId !== i.courseId) throw bad("النقل داخل نفس المادة فقط");
    if (
      status === "published" &&
      !(
        await db
          .select({ id: questions.id })
          .from(questions)
          .where(and(eq(questions.itemId, itemId), isNull(questions.deletedAt)))
          .limit(1)
      ).length
    )
      throw bad("أضف أسئلة للاختبار قبل النشر");
    const moved = i.sectionId !== sectionId || i.folderId !== folderId;
    await db
      .update(items)
      .set({
        title,
        status,
        sectionId,
        folderId,
        isFree,
        publishOn: null,
        ...(moved && { position: await nextPos(db, sectionId) }),
      })
      .where(eq(items.id, itemId));
    await audit(
      user,
      status !== i.status
        ? `غيّر حالة الاختبار إلى ${STATUS_AR[status]}`
        : moved
          ? "نقل اختبارًا"
          : "عدّل اختبارًا",
      title,
    );
    return { ok: true };
  },
);
const nextQ = async (itemId: string, tx: Db = db) =>
  ((
    await tx
      .select({ m: max(questions.position) })
      .from(questions)
      .where(eq(questions.itemId, itemId))
  )[0].m ?? -1) + 1;
export const questionSave = action(
  quiz,
  z.object({ id: id.optional(), itemId: id, points: qPoints, ...qBody }),
  async ({ id, itemId, points, ...v }, user) => {
    const old = id
      ? one(
          await db
            .select()
            .from(questions)
            .where(and(eq(questions.id, id), eq(questions.itemId, itemId))),
        )
      : null;
    if (!old) one(await db.select().from(quizzes).where(eq(quizzes.itemId, itemId)), "الاختبار غير موجود");
    const { set, note, ok } = await build(v, old);
    if (old) {
      await db
        .update(questions)
        .set({ ...set, points })
        .where(eq(questions.id, old.id));
      await regrade(old.id);
      // السؤال من البنك: الأصل وكل نسخه تتعدل معه
      if (old.bankId) await spread(old.bankId, set);
    } else await db.insert(questions).values({ ...set, itemId, points, position: await nextQ(itemId) });
    await audit(user, id ? "عدّل سؤالًا" : "أضاف سؤالًا", set.prompt.slice(0, 80) || "سؤال بصورة");
    return { note, ok };
  },
);
/** أسئلة من ملف Excel: معاينة أول، وبعدها إضافة الصفوف السليمة دفعة وحدة */
export const questionsImport = action(
  quiz,
  z.object({ itemId: id, b64: z.string().max(14_000_000), save: z.boolean() }),
  async ({ itemId, b64, save }, user) => {
    const i = await theItem(itemId);
    if (i.type !== "quiz") throw missing();
    const rows = await readSheet(b64, i.courseId, false);
    const good = rows.flatMap((r) => (r.q ? [r.q] : []));
    if (save) {
      if (!good.length) throw bad("ما فيه أسئلة سليمة نضيفها");
      await db.transaction(async (tx) => {
        const from = await nextQ(itemId, tx);
        await tx
          .insert(questions)
          .values(good.map(({ about: _a, ...q }, k) => ({ ...q, itemId, position: from + k })));
        await audit(user, "أضاف أسئلة من Excel", `${i.title}: ${good.length}`, tx);
      });
    }
    return { added: save ? good.length : 0, good: good.length, rows: rows.map(({ q: _q, ...r }) => r) };
  },
);
export const questionDelete = action(quiz, z.object({ id }), async ({ id }, user) => {
  const q = one(
    await db.update(questions).set({ deletedAt: new Date() }).where(eq(questions.id, id)).returning(),
  );
  await audit(user, "حذف سؤالًا", q.prompt.slice(0, 80));
  return { ok: true };
});
export const questionOrder = action(
  quiz,
  z.object({ itemId: id, ids: z.array(id).max(200) }),
  async ({ itemId, ids }) => {
    await db.transaction(async (tx) => {
      for (const [position, i] of ids.entries())
        await tx
          .update(questions)
          .set({ position })
          .where(and(eq(questions.id, i), eq(questions.itemId, itemId)));
    });
    return { ok: true };
  },
);
