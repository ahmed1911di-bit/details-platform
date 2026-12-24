import { asc, inArray } from "drizzle-orm";
import type { Places } from "@/components/admin/quiz-place";
import { courses, db, folders, sections } from "@/db";

/** أقسام المادة ومجلداتها كقائمة أماكن */
export async function quizPlaces(courseIds: string[]): Promise<Places> {
  const [cs, ss] = await Promise.all([db.select().from(courses).where(inArray(courses.id, courseIds)), db.select().from(sections).where(inArray(sections.courseId, courseIds)).orderBy(asc(sections.position))]);
  const fs = ss.length ? await db.select().from(folders).where(inArray(folders.sectionId, ss.map((s) => s.id))).orderBy(asc(folders.position)) : [];
  return cs.map((c) => ({ id: c.id, course: c.name, sections: ss.filter((s) => s.courseId === c.id && s.kind !== "head").map((s) => ({ id: s.id, title: s.title, folders: fs.filter((f) => f.sectionId === s.id).map((f) => ({ id: f.id, name: f.name })) })) }));
}
