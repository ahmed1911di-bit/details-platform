/** محتوى تجريبي لبيئة التطوير فقط: فيديوهات قصيرة من شرائح ثابتة وملف PDF ولاب واختبار. ممنوع في الإنتاج. */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isNotNull, and, eq } from "drizzle-orm";
import {
  announcements,
  closeDb,
  coupons,
  courses,
  db,
  examDates,
  examVideos,
  folders,
  itemFiles,
  items,
  javaFiles,
  mediaAssets,
  pastExams,
  questions,
  quizzes,
  sections,
  studyPlans,
  terms,
  timestamps,
} from "../src/db";
import { env, isProd } from "../src/lib/env";
import { addDays, today } from "../src/lib/fmt";
import { transcode } from "../src/lib/media";
if (isProd()) throw new Error("البيانات التجريبية ممنوعة في الإنتاج");
const data = JSON.parse(readFileSync(new URL("./demo-data.json", import.meta.url), "utf8"));
if ((await db.select({ id: items.id }).from(items).where(isNotNull(items.mediaId)).limit(1)).length) {
  console.log("فيه محتوى من قبل، ما أضفنا شيء.");
  await closeDb();
  process.exit(0);
}

const root = path.resolve(env.storageDir());
mkdirSync(path.join(root, "incoming"), { recursive: true });
mkdirSync(path.join(root, "pdf"), { recursive: true });
/** فيديو من شرائح ثابتة: [اسم الشريحة، مدتها بالثواني] */
async function video(name: string, slides: [string, number][]) {
  const [a] = await db
    .insert(mediaAssets)
    .values({ kind: "video", name, provider: "local", ref: "-", status: "processing" })
    .returning();
  const png = (s: string) => fileURLToPath(new URL(`./demo-slides/${s}.png`, import.meta.url));
  const sec = slides.reduce((n, [, d]) => n + d, 0);
  const r = spawnSync("ffmpeg", [
    "-y",
    "-v",
    "error",
    ...slides.flatMap(([s, d]) => ["-loop", "1", "-framerate", "10", "-t", String(d), "-i", png(s)]),
    "-f",
    "lavfi",
    "-t",
    String(sec),
    "-i",
    "anullsrc=r=44100:cl=stereo",
    "-filter_complex",
    `${slides.map((_, i) => `[${i}:v]`).join("")}concat=n=${slides.length}:v=1[v]`,
    "-map",
    "[v]",
    "-map",
    `${slides.length}:a`,
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-f",
    "mp4",
    path.join(root, "incoming", a.id),
  ]);
  if (r.status) throw new Error(r.stderr.toString());
  await transcode(a);
  return a.id;
}
function minimalPdf(lines: string[]) {
  const body = lines
    .map((l, i) => `BT /F1 ${i ? 14 : 24} Tf 60 ${770 - i * 34} Td (${l.replace(/[()\\]/g, "\\$&")}) Tj ET`)
    .join("\n");
  const o = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
  ];
  let s = "%PDF-1.4\n";
  const at: number[] = [];
  o.forEach((x, i) => {
    at.push(s.length);
    s += `${i + 1} 0 obj\n${x}\nendobj\n`;
  });
  const x = s.length;
  return Buffer.from(
    `${s}xref\n0 ${o.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer << /Size ${o.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`,
    "latin1",
  );
}
async function pdf(name: string, lines: string[]) {
  const id = crypto.randomUUID(),
    buf = minimalPdf(lines);
  writeFileSync(path.join(root, "pdf", `${id}.pdf`), buf);
  await db.insert(mediaAssets).values({
    id,
    kind: "pdf",
    name,
    provider: "local",
    ref: `${id}.pdf`,
    status: "ready",
    size: buf.length,
  });
  return id;
}
const [v1, v2, v3, v4] = [
  await video("Setup_Eclipse.mp4", [
    ["setup-1", 20],
    ["setup-2", 20],
  ]),
  await video("CH1_P1.mp4", [
    ["ch1-1", 30],
    ["ch1-2", 30],
    ["ch1-3", 30],
  ]),
  await video("CH6_P2.mp4", [
    ["ch6-1", 25],
    ["ch6-2", 25],
    ["ch6-3", 25],
  ]),
  await video("Lab6_Solution.mp4", [
    ["lab6-1", 35],
    ["lab6-2", 35],
    ["lab6-3", 30],
  ]),
];
const [q6, sheet, model] = [
  await pdf("Lab6_Questions.pdf", [
    "Lab 6 - Generics",
    "Ex1: Write a generic method printArray.",
    "Ex2: Write a bounded generic method max.",
    "Ex3: Write a generic class Pair<K, V>.",
  ]),
  await pdf("Quiz1_Questions.pdf", ["Quiz 1", "Q1: Define a class Rectangle."]),
  await pdf("Quiz1_Answers.pdf", ["Quiz 1 - Model Answer"]),
];
const [c] = await db.select().from(courses).where(eq(courses.slug, "java-2"));
const secs = await db.select().from(sections).where(eq(sections.courseId, c.id));
const S = (k: string, n?: number) => secs.find((s) => s.kind === k && (n === undefined || s.number === n))!;
const fold = async (s: string, i: number) =>
  (
    await db
      .select()
      .from(folders)
      .where(and(eq(folders.sectionId, s), eq(folders.position, i)))
  )[0].id;
let pos = 0;
const add = async (
  v: Partial<typeof items.$inferInsert> & {
    sectionId: string;
    type: typeof items.$inferInsert.type;
    title: string;
  },
) =>
  (
    await db
      .insert(items)
      .values({ courseId: c.id, status: "published", position: pos++, ...v })
      .returning()
  )[0].id;
await add({
  sectionId: S("start").id,
  type: "video",
  title: "تثبيت JDK و Eclipse خطوة بخطوة",
  mediaId: v1,
  isFree: true,
});
const c1 = S("chapter", 1).id,
  c6 = S("chapter", 6).id;
const p1 = await add({
  sectionId: c1,
  folderId: await fold(c1, 0),
  type: "video",
  title: "Chapter 1 (Part 1) | Defining Classes",
  mediaId: v2,
  isFree: true,
  tags: ["Classes"],
});
const p2 = await add({
  sectionId: c1,
  folderId: await fold(c1, 0),
  type: "video",
  title: "Chapter 1 (Part 2) | Constructors",
  mediaId: v2,
  tags: ["Constructors"],
});
await add({
  sectionId: c1,
  folderId: await fold(c1, 0),
  type: "text",
  title: "Chapter 1 | شرح نصي: Constructors",
  body: data.text.intro,
  code: data.text.code,
});
const g = await add({
  sectionId: c6,
  folderId: await fold(c6, 0),
  type: "video",
  title: "Chapter 6 (Part 2) | Bounded Types",
  mediaId: v3,
  tags: ["Generics"],
});
const qz = await add({
  sectionId: c6,
  folderId: await fold(c6, 0),
  type: "quiz",
  title: "اختبار قصير | Chapter 6 Generics",
  tags: ["Quiz", "Generics"],
});
await db.insert(quizzes).values({ itemId: qz, minutes: 10 });
await db
  .insert(questions)
  .values(data.quiz.map((q: object, position: number) => ({ ...q, itemId: qz, position, lessonItemId: g })));
await add({
  sectionId: c6,
  folderId: await fold(c6, 1),
  type: "pdf",
  title: "Lab 6 | أسئلة اللاب",
  mediaId: q6,
  tags: ["Lab"],
});
const code = await add({
  sectionId: c6,
  folderId: await fold(c6, 1),
  type: "code",
  title: "Lab 6 | ملفات حل Java",
  codeGroups: ["Ex1", "Ex2", "Ex3"],
  tags: ["Lab"],
});
await db.insert(javaFiles).values(
  data.lab6.map((f: { name: string; exercise: string; code: string }, position: number) => ({
    name: f.name,
    code: f.code,
    exercises: f.exercise ? [f.exercise] : [],
    position,
    itemId: code,
  })),
);
const lab = await add({
  sectionId: c6,
  folderId: await fold(c6, 1),
  type: "video",
  title: "Lab 6 | فيديو الحل",
  mediaId: v4,
  solutionItemId: code,
  tags: ["Lab", "Generics"],
});
await db.insert(timestamps).values([
  { itemId: lab, sec: 0, label: "Ex1" },
  { itemId: lab, sec: 35, label: "Ex2" },
  { itemId: lab, sec: 70, label: "Ex3" },
  { itemId: p1, sec: 0, label: "المقدمة" },
  { itemId: p1, sec: 30, label: "مثال 1" },
]);
await db.insert(itemFiles).values({ itemId: p1, mediaId: q6, label: "ورقة العمل.pdf" });
await add({
  sectionId: S("chapter", 7).id,
  folderId: await fold(S("chapter", 7).id, 0),
  type: "video",
  title: "Chapter 7 (Part 1) | JFrame Basics",
  status: "scheduled",
  publishOn: addDays(today(), 5),
});
await add({
  sectionId: S("chapter", 7).id,
  folderId: await fold(S("chapter", 7).id, 0),
  type: "video",
  title: "Chapter 7 (Part 2) | Layout Managers",
  status: "draft",
});
for (const [t, free, kind, ch] of [
  ["Quiz | الفصل الأول 2025", true, "Quiz", [1, 2]],
  ["Midterm | الفصل الأول 2025", false, "Midterm", [1, 2, 3, 4]],
  ["Midterm | الفصل الثاني 2025", false, "Midterm", [1, 2, 3, 4]],
] as const) {
  const e = await add({ sectionId: S("exams").id, type: "exam", title: t, isFree: free });
  await db.insert(pastExams).values({
    itemId: e,
    kind,
    termLabel: t.split("| ")[1],
    doctor: kind === "Quiz" ? "دكتور تجريبي" : "",
    chapters: [...ch],
    questionsMediaId: sheet,
    answersMediaId: model,
  });
  await db.insert(examVideos).values([
    { itemId: e, mediaId: v3, title: "حل السؤال الأول", position: 0 },
    { itemId: e, mediaId: v2, title: "حل السؤال الثاني", position: 1 },
  ]);
}
await db
  .insert(terms)
  .values({ name: "فصل تجريبي", startsOn: addDays(today(), -60), endsOn: addDays(today(), 90) });
const [plan] = await db
  .select({ id: studyPlans.id })
  .from(studyPlans)
  .innerJoin(sections, eq(sections.id, studyPlans.sectionId))
  .where(and(eq(studyPlans.courseId, c.id), eq(sections.title, "Midterm")));
await db
  .insert(examDates)
  .values({ courseId: c.id, name: "الميد", day: addDays(today(), 3), planId: plan?.id });
await db.insert(announcements).values([
  {
    courseId: c.id,
    title: "نزل حل Lab 6 كامل",
    body: "فيديو الحل وملفات Java موجودة داخل Chapter 6.",
    pinned: true,
    membersOnly: true,
  },
  { title: "أهلًا بكم في ديتيلز", body: "الشروحات صارت مرتبة هنا، وقروب كل مادة للنقاش." },
]);
await db.insert(coupons).values([
  { code: "TEST20", type: "pct", value: 20, expiresOn: addDays(today(), 60), maxUses: 100 },
  { code: "OLD10", type: "pct", value: 10, expiresOn: addDays(today(), -10), maxUses: 100 },
]);
console.log("انضاف المحتوى التجريبي");
await closeDb();
