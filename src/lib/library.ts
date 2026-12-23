import { desc, eq, isNull } from "drizzle-orm";
import { courses, db, examVideos, itemFiles, items, mediaAssets, pastExams, questions } from "@/db";
import type { AssetLite } from "@/components/admin/upload";

/** كل ملفات المكتبة ومع كل واحد وين مستخدم */
export async function library(): Promise<(AssetLite & { createdAt: Date; error: string | null })[]> {
  const base = { title: items.title, course: courses.name };
  const [all, a, b, c, d, e, q] = await Promise.all([
    db.select().from(mediaAssets).orderBy(desc(mediaAssets.createdAt)),
    db.select({ m: items.mediaId, ...base }).from(items).innerJoin(courses, eq(courses.id, items.courseId)),
    db.select({ m: itemFiles.mediaId, ...base }).from(itemFiles).innerJoin(items, eq(items.id, itemFiles.itemId)).innerJoin(courses, eq(courses.id, items.courseId)),
    db.select({ m: examVideos.mediaId, ...base }).from(examVideos).innerJoin(items, eq(items.id, examVideos.itemId)).innerJoin(courses, eq(courses.id, items.courseId)),
    db.select({ q: pastExams.questionsMediaId, an: pastExams.answersMediaId, ...base }).from(pastExams).innerJoin(items, eq(items.id, pastExams.itemId)).innerJoin(courses, eq(courses.id, items.courseId)),
    db.select({ m: courses.introMediaId, name: courses.name }).from(courses),
    db.select({ m: questions.fileMediaId, ...base }).from(questions).innerJoin(items, eq(items.id, questions.itemId)).innerJoin(courses, eq(courses.id, items.courseId)).where(isNull(questions.deletedAt)),
  ]);
  const uses = new Map<string, string[]>();
  const add = (m: string | null, t: string) => { if (m) uses.set(m, [...(uses.get(m) ?? []), t]); };
  for (const x of [...a, ...b, ...c, ...q]) add(x.m, `${x.course} › ${x.title}`);
  for (const x of d) { add(x.q, `${x.course} › ${x.title}`); add(x.an, `${x.course} › ${x.title}`); }
  for (const x of e) add(x.m, `${x.name} › المقطع التعريفي`);
  return all.map((m) => ({ id: m.id, kind: m.kind, name: m.name, size: m.size, status: m.status, durationSec: m.durationSec, error: m.error, createdAt: m.createdAt, uses: [...new Set(uses.get(m.id) ?? [])] }));
}
