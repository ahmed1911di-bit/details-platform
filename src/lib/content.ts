import { flatFolders, folderPath, type FolderRow } from "./folders";
import { and, asc, desc, eq, getTableColumns, gte, inArray, isNotNull, isNull, not, sql } from "drizzle-orm";
import { cache } from "react";
import {
  attempts,
  courses,
  db,
  inOp,
  itemOff,
  sectionOff,
  dividers,
  enrollments,
  examDates,
  examVideos,
  folders,
  items,
  itemFiles,
  javaFiles,
  mediaAssets,
  pastExams,
  progress,
  questions,
  quizzes,
  sections,
  studyPlans,
  terms,
  timestamps,
} from "@/db";
import { currentUser, isStaff, type User } from "./auth";
import { addDays, today } from "./fmt";
import type { Badge } from "./labels";
import { type Piece, vkey } from "./offline-key";
import { can } from "./perms";

export type Course = typeof courses.$inferSelect;
export type Item = {
  id: string;
  courseId: string;
  sectionId: string;
  folderId: string | null;
  type: (typeof items.$inferSelect)["type"];
  title: string;
  status: (typeof items.$inferSelect)["status"];
  publishOn: string | null;
  isFree: boolean;
  position: number;
  tags: string[];
  mediaId: string | null;
  durationSec: number;
  javaCount: number;
  drill: boolean;
  videoCount: number;
  soon: boolean;
  live: boolean;
  badge: Badge | null;
  note: string;
  minutes: number | null;
  /** hidden: مخفي هو نفسه. off: مخفي هو أو اللي فوقه (مجلده، قسمه، تبويبه) */
  hidden: boolean;
  off: boolean;
};
/** عنوان فاصل بين الدروس */
export type Divider = { id: string; title: string; folderId: string | null; position: number };
/** items: دروسه المباشرة. path: اسمه مع المجلد اللي فوقه */
export type Folder = FolderRow & { path: string; hidden: boolean; items: Item[] };
export type Section = {
  id: string;
  kind: (typeof sections.$inferSelect)["kind"];
  number: number | null;
  title: string;
  hidden: boolean;
  off: boolean;
  loose: Item[];
  folders: Folder[];
  dividers: Divider[];
  items: Item[];
};
export type Tree = { course: Course; sections: Section[]; items: Item[] };

const everyCourse = cache(() => db.select().from(courses).orderBy(asc(courses.position)));
/** المواد الظاهرة للجميع */
export const allCourses = cache(async () => (await everyCourse()).filter((c) => !c.hidden));
/** المشترك في مادة يشوف مادته بس. الزائر، والطالب بدون اشتراك، والإدارة يشوفون كل المواد */
export const coursesFor = async (user: Pick<User, "id" | "role"> | null) => {
  if (user?.role !== "student") return allCourses();
  const mine = new Set((await activeEnrollments(user.id)).map((e) => e.courseId));
  return mine.size ? (await everyCourse()).filter((c) => mine.has(c.id)) : allCourses();
};
/** مواد القائمة. mine: المعروض هي مواده هو، وإلا كل المواد عشان يختار منها */
export const menuCourses = async (user: Pick<User, "id" | "role"> | null) => ({
  courses: await coursesFor(user),
  mine: user?.role === "student" && (await activeEnrollments(user.id)).length > 0,
});
/** كل المواد مع نسخ الفصل القادم والنسخ السابقة (للوحة التحكم ولمشتركيها) */
export const coursesWithHidden = everyCourse;
export const courseBySlug = async (slug: string) =>
  (await everyCourse()).find((c) => c.slug === slug) ?? null;
export const courseById = async (id: string) => (await everyCourse()).find((c) => c.id === id) ?? null;

/** شجرة المادة كاملة بترتيبها. المصدر الوحيد لكل الأرقام في الموقع، فما تختلف بين صفحة وثانية. */
export async function loadTree(course: Course, opts: { drafts?: boolean } = {}): Promise<Tree> {
  const [allSecs, allFols, its, divs] = await Promise.all([
    db
      .select({ ...getTableColumns(sections), off: sectionOff() })
      .from(sections)
      .where(eq(sections.courseId, course.id))
      .orderBy(asc(sections.position)),
    db
      .select({ f: folders })
      .from(folders)
      .innerJoin(sections, eq(sections.id, folders.sectionId))
      .where(eq(sections.courseId, course.id))
      .orderBy(asc(folders.position)),
    db
      .select({
        id: items.id,
        courseId: items.courseId,
        sectionId: items.sectionId,
        folderId: items.folderId,
        type: items.type,
        title: items.title,
        status: items.status,
        publishOn: items.publishOn,
        isFree: items.isFree,
        position: items.position,
        tags: items.tags,
        mediaId: items.mediaId,
        badge: items.badge,
        note: items.note,
        hidden: items.hidden,
        off: itemOff(),
        minutes: sql<number | null>`(select e.minutes from past_exams e where e.item_id = items.id)`,
        durationSec: sql<number>`coalesce((select m.duration_sec from media_assets m where m.id = items.media_id and m.kind = 'video'), 0) + coalesce((select sum(m.duration_sec)::int from exam_videos v join media_assets m on m.id = v.media_id where v.item_id = items.id), 0)`,
        drill: sql<boolean>`coalesce((select z.interactive from quizzes z where z.item_id = items.id), false)`,
        javaCount: sql<number>`(select count(*)::int from java_files j where j.item_id = items.id)`,
        videoCount: sql<number>`(select count(*)::int from exam_videos v where v.item_id = items.id)`,
      })
      .from(items)
      .where(eq(items.courseId, course.id))
      .orderBy(asc(items.position), asc(items.createdAt)),
    db
      .select({
        id: dividers.id,
        title: dividers.title,
        folderId: dividers.folderId,
        position: dividers.position,
        sectionId: dividers.sectionId,
      })
      .from(dividers)
      .innerJoin(sections, eq(sections.id, dividers.sectionId))
      .where(eq(sections.courseId, course.id))
      .orderBy(asc(dividers.position)),
  ]);
  // المخفي ما يوصل للطالب أبدًا: لا في القوائم ولا في البحث ولا في الأعداد
  const day = today(),
    shut = new Set(allFols.filter((x) => x.f.hidden).map((x) => x.f.id)),
    secs = allSecs.filter((s) => opts.drafts || !s.off),
    fols = allFols.filter(
      ({ f }) => opts.drafts || !(shut.has(f.id) || (f.parentId && shut.has(f.parentId))),
    );
  const list: Item[] = its
    .map((i) => {
      const live =
        i.status === "published" || (i.status === "scheduled" && !!i.publishOn && i.publishOn <= day);
      return { ...i, live, soon: !live && i.status !== "draft" };
    })
    .filter((i) => opts.drafts || (i.status !== "draft" && !i.off));
  const out: Section[] = secs.map((s) => {
    const mine = list.filter((i) => i.sectionId === s.id);
    const own = flatFolders(fols.filter((x) => x.f.sectionId === s.id).map((x) => x.f));
    const fs = own.map((f) => ({
      id: f.id,
      name: f.name,
      parentId: f.parentId,
      path: folderPath(f, own),
      hidden: f.hidden,
      items: mine.filter((i) => i.folderId === f.id),
    }));
    const ids = new Set(fs.map((f) => f.id));
    const loose = mine.filter((i) => !i.folderId || !ids.has(i.folderId));
    return {
      id: s.id,
      kind: s.kind,
      number: s.number,
      title: s.title,
      hidden: s.hidden,
      off: s.off,
      loose,
      folders: fs,
      dividers: divs.flatMap(({ sectionId, ...d }) =>
        sectionId === s.id ? [{ ...d, folderId: d.folderId && ids.has(d.folderId) ? d.folderId : null }] : [],
      ),
      items: [...loose, ...fs.flatMap((f) => f.items)],
    };
  });
  return { course, sections: out, items: out.flatMap((s) => s.items) };
}
/**
 * شجرة المادة نفسها لكل الطلاب، وبناؤها أثقل شيء في الصفحات. نحفظها ثواني قليلة في الذاكرة ويقراها الكل.
 * أي تعديل من لوحة التحكم يمسحها على طول (freshTrees). ومع أكثر من خادم أقصى تأخير هو المدة نفسها.
 * الصلاحية ما تعتمد عليها: كل درس ينفحص من قاعدة البيانات وقت فتحه.
 */
const TREE_MS = Number(process.env.TREE_CACHE_SECONDS ?? 5) * 1000;
type Shared = Map<string, { at: number; day: string; tree: Promise<Tree> }>;
// على globalThis: الصفحات والعمليات حزم منفصلة، ولازم يشوفون نفس النسخة
const TREES = ((globalThis as unknown as { __details_trees?: Shared }).__details_trees ??= new Map());
export const freshTrees = () => TREES.clear();
async function sharedTree(c: Course): Promise<Tree> {
  if (!TREE_MS || inOp()) return loadTree(c);
  let hit = TREES.get(c.id);
  if (!hit || Date.now() - hit.at > TREE_MS || hit.day !== today()) {
    hit = { at: Date.now(), day: today(), tree: loadTree(c) };
    TREES.set(c.id, hit);
    const mine = hit;
    hit.tree.catch(() => TREES.get(c.id) === mine && TREES.delete(c.id));
  }
  return { ...(await hit.tree), course: c };
}
export const publicTree = cache((c: Course) => sharedTree(c));

/** الدروس ومعها العناوين الفاصلة بترتيبها. العنوان اللي ما تحته شي ما يطلع للطالب */
export function withDividers<T extends { position: number }>(
  list: T[],
  divs: Divider[],
  folderId: string | null,
  empty = false,
): ({ d: Divider } | { i: T })[] {
  const out: ({ d: Divider } | { i: T })[] = [],
    mine = divs.filter((d) => d.folderId === folderId);
  for (const i of list) {
    while (mine.length && mine[0].position <= i.position) out.push({ d: mine.shift()! });
    out.push({ i });
  }
  out.push(...mine.map((d) => ({ d })));
  return empty ? out : out.filter((x, k) => "i" in x || (out[k + 1] && "i" in out[k + 1]));
}

export function stats(t: Tree) {
  const live = t.items.filter((i) => i.live);
  return {
    sections: t.sections.filter((s) => s.items.length).length,
    chapters: t.sections.filter((s) => s.kind === "chapter").length,
    items: live.length,
    soon: t.items.filter((i) => i.soon).length,
    seconds: live.reduce((a, i) => a + i.durationSec, 0),
  };
}
/** كم نزل من دروس المادة. الاستبيان وقسم «ابدأ هنا» ما ينحسبون.
 *  soon: ما نزل ولا درس، فنعرض «نبّهني إذا نزلت» بدل الشراء */
export function readiness(t: Tree) {
  const l = t.sections
      .filter((s) => s.kind !== "start")
      .flatMap((s) => s.items)
      .filter((i) => i.type !== "survey"),
    live = l.filter((i) => i.live).length;
  return { live, total: l.length, soon: !live, full: live === l.length };
}
export const percent = (list: Item[], done: Set<string>) => {
  const live = list.filter((i) => i.live);
  return live.length ? Math.floor((live.filter((i) => done.has(i.id)).length / live.length) * 100) : 0;
};

/* ---------- الصلاحية ---------- */
export type Enrollment = typeof enrollments.$inferSelect;
export const activeEnrollments = cache(async (userId: string): Promise<Enrollment[]> => {
  const u = await currentUser();
  // معاينة الإدارة: كأنه مشترك في كل المواد
  if (u?.preview && u.id === userId) {
    const end = (await currentTerm())?.endsOn ?? addDays(today(), 60);
    return (await everyCourse())
      .filter((c) => !c.hidden)
      .map((c) => ({
        id: c.id,
        userId,
        courseId: c.id,
        source: "grant" as const,
        orderId: null,
        expiresOn: end,
        revokedAt: null,
        remindedAt: null,
        createdAt: new Date(),
      }));
  }
  return db
    .select()
    .from(enrollments)
    .where(
      and(eq(enrollments.userId, userId), isNull(enrollments.revokedAt), gte(enrollments.expiresOn, today())),
    );
});

export async function owns(user: User | null, courseId: string) {
  if (!user) return false;
  if (isStaff(user)) return can(user, "content");
  return (await activeEnrollments(user.id)).some((e) => e.courseId === courseId);
}

/** off: مخفي عن الطلاب هو أو اللي فوقه */
export type ItemRow = typeof items.$inferSelect & { off: boolean };
export const itemRow = { ...getTableColumns(items), off: itemOff() };
export async function getItem(id: string): Promise<ItemRow | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  return (await db.select(itemRow).from(items).where(eq(items.id, id)))[0] ?? null;
}
export type Access = "open" | "locked" | "soon" | "hidden";
export async function accessTo(user: User | null, i: ItemRow): Promise<Access> {
  if (can(user, "content")) return "open";
  if (user?.preview) return "open"; // يجرب المسودة قبل ما ينشرها
  if (i.status === "draft" || i.off) return "hidden";
  const live =
    i.status === "published" || (i.status === "scheduled" && !!i.publishOn && i.publishOn <= today());
  if (!live) return "soon";
  if (i.isFree || (await owns(user, i.courseId))) return "open";
  return "locked";
}

export const completed = cache(
  async (userId: string) =>
    new Set(
      (
        await db
          .select({ id: progress.itemId })
          .from(progress)
          .where(and(eq(progress.userId, userId), isNotNull(progress.completedAt)))
      ).map((r) => r.id),
    ),
);

/* ---------- الفصول والاختبارات القادمة ---------- */
export const currentTerm = cache(async () => {
  const [t] = await db
    .select()
    .from(terms)
    .where(gte(terms.endsOn, today()))
    .orderBy(asc(terms.endsOn))
    .limit(1);
  return t ?? null;
});
export async function nextExam(courseId: string) {
  const [e] = await db
    .select({ ...getTableColumns(examDates), planOff: planOff() })
    .from(examDates)
    .leftJoin(studyPlans, eq(studyPlans.id, examDates.planId))
    .where(and(eq(examDates.courseId, courseId), gte(examDates.day, today())))
    .orderBy(asc(examDates.day), sql`${examDates.time} nulls first`)
    .limit(1);
  if (!e) return null;
  const { planOff: off, ...x } = e;
  return off ? { ...x, planId: null } : x;
}
/** خطة مخفية، أو خطة قسم مخفي */
const planOff = () =>
  sql<boolean>`(coalesce(${studyPlans.hidden}, false) or section_off(${studyPlans.sectionId}))`;
/** خطة وحدة مع موعد اختبارها القادم إذا مربوطة بموعد */
export async function planById(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [p] = await db
    .select({ ...getTableColumns(studyPlans), off: planOff() })
    .from(studyPlans)
    .where(eq(studyPlans.id, id));
  if (!p) return null;
  const [e] = await db
    .select()
    .from(examDates)
    .where(and(eq(examDates.planId, id), gte(examDates.day, today())))
    .orderBy(asc(examDates.day))
    .limit(1);
  return { p, exam: e ?? null };
}
/** كل خطط المادة اللي فيها محتوى: خطط الأقسام، وخطط المواعيد القادمة */
export async function coursePlans(courseId: string) {
  const [l, next] = await Promise.all([
    db
      .select()
      .from(studyPlans)
      .where(and(eq(studyPlans.courseId, courseId), not(planOff())))
      .orderBy(asc(studyPlans.createdAt)),
    db
      .select({ id: examDates.planId })
      .from(examDates)
      .where(and(eq(examDates.courseId, courseId), gte(examDates.day, today()))),
  ]);
  return l.filter(
    (p) =>
      (p.sectionId || next.some((n) => n.id === p.id)) &&
      (p.body.trim() || p.steps.length || p.itemIds.length),
  );
}

/** خطط أقسام الاختبارات: لكل قسم خطة وحدة */
export type SecPlan = typeof studyPlans.$inferSelect & { sectionId: string };
export const sectionPlans = async (courseId: string) =>
  (await db
    .select()
    .from(studyPlans)
    .where(
      and(eq(studyPlans.courseId, courseId), isNotNull(studyPlans.sectionId), not(planOff())),
    )) as SecPlan[];

/* ---------- تفاصيل الدرس ---------- */
export async function lessonExtras(i: ItemRow) {
  const codeId = i.type === "code" ? i.id : i.solutionItemId;
  const [stamps, files, code, exam, vids, quiz, nq, asset] = await Promise.all([
    db.select().from(timestamps).where(eq(timestamps.itemId, i.id)).orderBy(asc(timestamps.sec)),
    db
      .select({
        id: itemFiles.id,
        label: itemFiles.label,
        mediaId: itemFiles.mediaId,
        size: mediaAssets.size,
      })
      .from(itemFiles)
      .innerJoin(mediaAssets, eq(mediaAssets.id, itemFiles.mediaId))
      .where(and(eq(itemFiles.itemId, i.id), eq(mediaAssets.status, "ready")))
      .orderBy(asc(itemFiles.position)),
    codeId
      ? db
          .select()
          .from(javaFiles)
          .where(eq(javaFiles.itemId, codeId))
          .orderBy(asc(javaFiles.position), asc(javaFiles.name))
      : [],
    i.type === "exam" ? db.select().from(pastExams).where(eq(pastExams.itemId, i.id)) : [],
    i.type === "exam"
      ? db
          .select({
            id: examVideos.id,
            title: examVideos.title,
            mediaId: examVideos.mediaId,
            durationSec: mediaAssets.durationSec,
            status: mediaAssets.status,
          })
          .from(examVideos)
          .innerJoin(mediaAssets, eq(mediaAssets.id, examVideos.mediaId))
          .where(eq(examVideos.itemId, i.id))
          .orderBy(asc(examVideos.position))
      : [],
    i.type === "quiz" ? db.select().from(quizzes).where(eq(quizzes.itemId, i.id)) : [],
    i.type === "quiz"
      ? db
          .select({ n: sql<number>`count(*)::int` })
          .from(questions)
          .where(and(eq(questions.itemId, i.id), isNull(questions.deletedAt)))
      : [],
    i.mediaId ? db.select().from(mediaAssets).where(eq(mediaAssets.id, i.mediaId)) : [],
  ]);
  return {
    stamps,
    files,
    code,
    exam: exam[0] ?? null,
    vids,
    quiz: quiz[0] ?? null,
    questionCount: nq[0]?.n ?? 0,
    asset: asset[0] ?? null,
  };
}
export const quizAttempts = (userId: string, itemId: string) =>
  db
    .select()
    .from(attempts)
    .where(and(eq(attempts.userId, userId), eq(attempts.itemId, itemId), isNotNull(attempts.submittedAt)))
    .orderBy(desc(attempts.submittedAt));

export async function examCards(courseId: string) {
  return db
    .select({
      itemId: pastExams.itemId,
      kind: pastExams.kind,
      term: pastExams.termLabel,
      doctor: pastExams.doctor,
      chapters: pastExams.chapters,
      minutes: pastExams.minutes,
      q: pastExams.questionsMediaId,
      a: pastExams.answersMediaId,
      bank: pastExams.bankExamId,
    })
    .from(pastExams)
    .innerJoin(items, eq(items.id, pastExams.itemId))
    .where(eq(items.courseId, courseId));
}
export const itemsByIds = (ids: string[]) =>
  ids.length
    ? db
        .select({ id: items.id, title: items.title, type: items.type, courseId: items.courseId })
        .from(items)
        .where(inArray(items.id, ids))
    : Promise.resolve([]);

/** للطالب الداخل: كل بيانات صفحة المادة بدفعة وحدة */
export async function viewer(courseId: string) {
  const user = await currentUser();
  const own = await owns(user, courseId);
  const student = user?.role === "student" && own;
  return {
    user,
    own,
    student,
    staff: isStaff(user),
    done: student ? await completed(user!.id) : new Set<string>(),
    expiry: student
      ? (await activeEnrollments(user!.id)).find((e) => e.courseId === courseId)!.expiresOn
      : null,
  };
}

/** المقاطع اللي تتحمّل في كل خانة: الدروس النازلة وفيديوهات حل الاختبارات. الاختبار التجريبي حله يطلع بعد ما يخلصه */
export async function savable(t: Tree): Promise<Map<string, Piece[]>> {
  const on = t.items.filter(
    (i) => i.live && ((i.type === "video" && i.mediaId) || (i.type === "exam" && i.videoCount && !i.minutes)),
  );
  if (!on.length) return new Map();
  const ids = on.map((i) => i.id),
    [vs, ex] = await Promise.all([
      db
        .select({ id: items.id })
        .from(items)
        .innerJoin(mediaAssets, eq(mediaAssets.id, items.mediaId))
        .where(and(inArray(items.id, ids), eq(items.type, "video"), eq(mediaAssets.status, "ready"))),
      db
        .select({ id: examVideos.itemId, m: examVideos.mediaId })
        .from(examVideos)
        .innerJoin(mediaAssets, eq(mediaAssets.id, examVideos.mediaId))
        .where(and(inArray(examVideos.itemId, ids), eq(mediaAssets.status, "ready")))
        .orderBy(asc(examVideos.position)),
    ]);
  const own = new Set(vs.map((x) => x.id)),
    out = new Map<string, Piece[]>();
  for (const s of t.sections) {
    const l = s.items.flatMap((i) => {
      const f = s.folders.find((x) => x.items.some((k) => k.id === i.id)),
        top = (f?.parentId && s.folders.find((x) => x.id === f.parentId)) || f,
        name = top?.name ?? "";
      return own.has(i.id)
        ? [{ k: vkey(i.id), f: name }]
        : i.type === "exam"
          ? ex
              .filter((x) => x.id === i.id && on.some((o) => o.id === i.id))
              .map((x) => ({ k: vkey(i.id, x.m), f: name }))
          : [];
    });
    if (l.length) out.set(s.id, l);
  }
  return out;
}
