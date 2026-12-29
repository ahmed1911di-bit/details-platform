import { desc, eq, isNull } from "drizzle-orm";
import { courses, db, examVideos, itemFiles, items, mediaAssets, pastExams, questions, sections } from "@/db";
import type { AssetLite } from "@/components/admin/upload";

/** كل ملفات المكتبة ومع كل واحد وين مستخدم */
export async function library(): Promise<
  (AssetLite & {
    createdAt: Date;
    error: string | null;
    courses: string[];
    courseIds: string[];
    folderId: string | null;
    /** المادة والقسم لكل درس يستخدمه */
    spots: { course: string; section: string }[];
  })[]
> {
  const base = { title: items.title, course: courses.name, section: sections.title };
  const [all, a, b, c, d, e, q] = await Promise.all([
    db.select().from(mediaAssets).orderBy(desc(mediaAssets.createdAt)),
    db
      .select({ m: items.mediaId, ...base })
      .from(items)
      .innerJoin(courses, eq(courses.id, items.courseId))
      .innerJoin(sections, eq(sections.id, items.sectionId)),
    db
      .select({ m: itemFiles.mediaId, ...base })
      .from(itemFiles)
      .innerJoin(items, eq(items.id, itemFiles.itemId))
      .innerJoin(courses, eq(courses.id, items.courseId))
      .innerJoin(sections, eq(sections.id, items.sectionId)),
    db
      .select({ m: examVideos.mediaId, ...base })
      .from(examVideos)
      .innerJoin(items, eq(items.id, examVideos.itemId))
      .innerJoin(courses, eq(courses.id, items.courseId))
      .innerJoin(sections, eq(sections.id, items.sectionId)),
    db
      .select({ q: pastExams.questionsMediaId, an: pastExams.answersMediaId, ...base })
      .from(pastExams)
      .innerJoin(items, eq(items.id, pastExams.itemId))
      .innerJoin(courses, eq(courses.id, items.courseId))
      .innerJoin(sections, eq(sections.id, items.sectionId)),
    db.select({ m: courses.introMediaId, name: courses.name, id: courses.id }).from(courses),
    db
      .select({ m: questions.fileMediaId, ...base })
      .from(questions)
      .innerJoin(items, eq(items.id, questions.itemId))
      .innerJoin(courses, eq(courses.id, items.courseId))
      .innerJoin(sections, eq(sections.id, items.sectionId))
      .where(isNull(questions.deletedAt)),
  ]);
  const uses = new Map<string, string[]>(),
    at = new Map<string, Set<string>>(),
    spots = new Map<string, { course: string; section: string }[]>();
  const add = (m: string | null, c: string, t: string, section = "") => {
    if (!m) return;
    uses.set(m, [...(uses.get(m) ?? []), `${c} › ${t}`]);
    at.set(m, (at.get(m) ?? new Set()).add(c));
    spots.set(m, [...(spots.get(m) ?? []), { course: c, section }]);
  };
  for (const x of [...a, ...b, ...c, ...q]) add(x.m, x.course, x.title, x.section);
  for (const x of d) {
    add(x.q, x.course, x.title, x.section);
    add(x.an, x.course, x.title, x.section);
  }
  for (const x of e) add(x.m, x.name, "المقطع التعريفي");
  return all.map((m) => ({
    id: m.id,
    kind: m.kind,
    name: m.name,
    size: m.size,
    status: m.status,
    durationSec: m.durationSec,
    error: m.error,
    createdAt: m.createdAt,
    uses: [...new Set(uses.get(m.id) ?? [])],
    courses: [
      ...new Set([
        ...m.courseIds.flatMap((c) => e.find((x) => x.id === c)?.name ?? []),
        ...(at.get(m.id) ?? []),
      ]),
    ],
    courseIds: m.courseIds,
    folderId: m.folderId,
    spots: spots.get(m.id) ?? [],
  }));
}
