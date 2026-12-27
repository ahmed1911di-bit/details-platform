/**
 * يعبي بنك أسئلة Java 2 مرة وحدة من scripts/data/java-2-bank.json. يستدعيه setup.ts.
 * بعدها كل التعديل من لوحة التحكم، وتشغيله مرة ثانية ما يغير شيء.
 */
import { readFile } from "node:fs/promises";
import { and, eq, sql } from "drizzle-orm";
import { bankExams, courses, db, questions, settings } from "../src/db";

type Data = {
  free: number[];
  questions: (typeof questions.$inferInsert & { ref: string })[];
  exams: (Omit<typeof bankExams.$inferInsert, "courseId"> & { ref: string })[];
};
const KEY = "bankSeed";
export async function seedBank() {
  const [c] = await db.select().from(courses).where(eq(courses.slug, "java-2")),
    [was] = await db.select().from(settings).where(eq(settings.key, KEY));
  if (!c || was) console.log(c ? "بنك الأسئلة معبأ من قبل" : "ما فيه مادة Java 2");
  else {
    const d = JSON.parse(await readFile(new URL("./data/java-2-bank.json", import.meta.url), "utf8")) as Data;
    await db.transaction(async (tx) => {
      const ids = new Map(d.questions.map((q) => [q.ref, crypto.randomUUID() as string]));
      for (let i = 0; i < d.questions.length; i += 60)
        await tx.insert(questions).values(
          d.questions.slice(i, i + 60).map((q, k) => ({
            ...q,
            id: ids.get(q.ref),
            courseId: c.id,
            answerMode: "text" as const,
            position: i + k,
          })),
        );
      await tx.insert(bankExams).values(
        d.exams.map((e, position) => ({
          ...e,
          courseId: c.id,
          live: true,
          position,
          secs: e.secs!.map((s) => ({
            t: s.t,
            qs: s.qs.map(([r, p]): [string, number] => [ids.get(r)!, p]),
          })),
        })),
      );
      await tx.update(courses).set({ bankFree: d.free }).where(eq(courses.id, c.id));
      await tx
        .insert(settings)
        .values({ key: KEY, value: { at: new Date().toISOString(), n: d.questions.length } });
    });
    console.log(`انضاف ${d.questions.length} سؤال و${d.exams.length} اختبارات لبنك Java 2`);
  }
}

const LKEY = "bankLevels";
/** صعوبة كل سؤال وتلميحه، مرة وحدة. التلميح اللي كتبه المدرس ما ينلمس */
export async function seedLevels() {
  const [c] = await db.select().from(courses).where(eq(courses.slug, "java-2")),
    [was] = await db.select().from(settings).where(eq(settings.key, LKEY));
  if (!c || was) return;
  const d = JSON.parse(
    await readFile(new URL("./data/java-2-levels.json", import.meta.url), "utf8"),
  ) as Record<string, ["easy" | "mid" | "hard", string]>;
  await db.transaction(async (tx) => {
    for (const [ref, [diff, hint]] of Object.entries(d))
      await tx
        .update(questions)
        .set({ diff, hint: sql`case when ${questions.hint} = '' then ${hint} else ${questions.hint} end` })
        .where(and(eq(questions.courseId, c.id), eq(questions.ref, ref)));
    await tx.insert(settings).values({ key: LKEY, value: { at: new Date().toISOString() } });
  });
  console.log(`تصنفت ${Object.keys(d).length} سؤال حسب الصعوبة وانضافت التلميحات`);
}
