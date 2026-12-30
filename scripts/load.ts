/**
 * تجربة ضغط: طلاب وهميون يذاكرون بنفس الوقت (لوحة، مادة، درس، فيديو، كويز، بنك)، ثم ينحذفون.
 * npm run test:load -- 200 60     = 200 طالب لمدة 60 ثانية
 * شغّلها على نسخة تجربة فيها نفس مواصفات الاستضافة، ومن جهاز ثاني غير الخادم.
 */
import { and, eq, inArray, like } from "drizzle-orm";
import {
  attempts,
  closeDb,
  courses,
  db,
  devices,
  enrollments,
  items,
  quizzes,
  sessions,
  users,
} from "../src/db";
import { sha, token } from "../src/lib/crypto";
import { addDays, today } from "../src/lib/fmt";

if (process.env.APP_ENV === "production") throw new Error("ما تشتغل على الموقع الحقيقي");
const N = Number(process.argv[2] ?? 100),
  SECS = Number(process.argv[3] ?? 60),
  URL_ = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  TAG = "load-test-";
/** بين كل خطوة وخطوة الطالب يقرأ: من 2 إلى 6 ثواني */
/** كلهم يدخلون خلال كم: 30 ثانية يوم عادي، و5 ثواني لو كلهم فتحوا مع بعض */
const RAMP = Number(process.argv[5] ?? 30) * 1000;
const THINK = [2000, 6000];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const clean = async () => {
  const l = await db
    .select({ id: users.id })
    .from(users)
    .where(like(users.email, `${TAG}%`));
  for (let i = 0; i < l.length; i += 500) {
    const ids = l.slice(i, i + 500).map((u) => u.id);
    await db.delete(attempts).where(inArray(attempts.userId, ids));
    await db.delete(enrollments).where(inArray(enrollments.userId, ids));
    await db.delete(users).where(inArray(users.id, ids));
  }
};
const [c] = await db
    .select()
    .from(courses)
    .where(eq(courses.slug, process.argv[4] ?? "java-2")),
  live = await db
    .select()
    .from(items)
    .where(and(eq(items.courseId, c.id), eq(items.status, "published"))),
  vids = live.filter((i) => i.type === "video" && i.mediaId),
  // التدريب التفاعلي ما له محاولة تتسلّم، فنختار اختبار عادي
  drill = new Set(
    (await db.select().from(quizzes).where(eq(quizzes.interactive, true))).map((x) => x.itemId),
  ),
  quiz = live.find((i) => i.type === "quiz" && !drill.has(i.id));
await clean();
const raws: string[] = [];
for (let i = 0; i < N; i += 500) {
  const n = Math.min(500, N - i),
    us = await db
      .insert(users)
      .values(
        Array.from({ length: n }, (_, k) => ({ email: `${TAG}${i + k}@example.com`, name: `طالب ${i + k}` })),
      )
      .returning({ id: users.id }),
    ds = await db
      .insert(devices)
      .values(us.map((u) => ({ userId: u.id, keyHash: sha(token()), name: "فحص" })))
      .returning({ id: devices.id, userId: devices.userId }),
    t = ds.map(() => token());
  await db.insert(sessions).values(
    ds.map((d, k) => ({
      tokenHash: sha(t[k]),
      userId: d.userId,
      deviceId: d.id,
      expiresAt: new Date(Date.now() + 864e5),
    })),
  );
  await db.insert(enrollments).values(
    us.map((u) => ({
      userId: u.id,
      courseId: c.id,
      source: "grant" as const,
      expiresOn: addDays(today(), 3),
    })),
  );
  raws.push(...t);
}

const took = new Map<string, number[]>(),
  bad = new Map<string, number>();
let end = 0,
  bytes = 0;
async function hit(raw: string, what: string, path: string, body?: object) {
  const t = performance.now();
  try {
    const r = await fetch(URL_ + path, {
      method: body ? "POST" : "GET",
      redirect: "manual",
      headers: {
        cookie: `details_sid=${raw}`,
        ...(body && { "content-type": "application/json", origin: URL_ }),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const x = await r.arrayBuffer();
    bytes += x.byteLength;
    (took.get(what) ?? took.set(what, []).get(what)!).push(performance.now() - t);
    if (r.status !== 200) bad.set(`${what} ${r.status}`, (bad.get(`${what} ${r.status}`) ?? 0) + 1);
    return r.status === 200 ? Buffer.from(x).toString("utf8") : "";
  } catch (e) {
    const k = `${what} ${(e as Error).name}`;
    bad.set(k, (bad.get(k) ?? 0) + 1);
    return "";
  }
}
async function student(raw: string, k: number) {
  const think = () => wait(THINK[0] + Math.random() * (THINK[1] - THINK[0])),
    api = (n: string, b: object) => hit(raw, n, `/api/a/${n}`, b);
  await wait(Math.random() * RAMP);
  while (Date.now() < end) {
    await hit(raw, "لوحتي", "/my");
    await think();
    await hit(raw, "صفحة المادة", `/courses/${c.slug}`);
    await think();
    const v = vids[k % Math.max(1, vids.length)];
    if (v) {
      await hit(raw, "صفحة الدرس", `/lesson/${v.id}`);
      await api("opened", { itemId: v.id });
      const { url } = JSON.parse((await api("video", { itemId: v.id })) || "{}");
      if (url?.startsWith("/")) {
        const base = url.slice(0, url.lastIndexOf("/") + 1),
          low = (await hit(raw, "قائمة الفيديو", url)).split("\n").find((l) => l.endsWith("index.m3u8"));
        const segs = low
          ? (await hit(raw, "قائمة الفيديو", base + low)).split("\n").filter((l) => l.endsWith(".ts"))
          : [];
        for (const s of segs.slice(0, 4)) {
          await hit(raw, "مقطع فيديو", base + low!.replace("index.m3u8", s));
          await wait(1500);
        }
      }
      await api("beat", { itemId: v.id, pos: 10, watched: 10, replayed: [] });
    }
    await think();
    if (quiz && k % 3 === 0) {
      await api("quizStart", { itemId: quiz.id });
      const h = await hit(raw, "صفحة الاختبار", `/lesson/${quiz.id}`),
        a = /attemptId\\?":\\?"([0-9a-f-]{36})/.exec(h)?.[1];
      if (a) {
        for (let i = 0; i < 4; i++) {
          await think();
          await api("quizSave", { attemptId: a, answers: {} });
        }
        await api("quizSubmit", { attemptId: a, answers: {}, force: true });
        await hit(raw, "نتيجة الاختبار", `/lesson/${quiz.id}?r=${a}`);
      } else bad.set("ما لقينا المحاولة", (bad.get("ما لقينا المحاولة") ?? 0) + 1);
    } else await hit(raw, "بنك الأسئلة", `/exams/${c.slug}`);
    await think();
  }
}
end = Date.now() + SECS * 1000;
const t0 = Date.now();
await Promise.all(raws.map(student));
const secs = (Date.now() - t0) / 1000,
  at = (l: number[], p: number) => Math.round(l[Math.min(l.length - 1, Math.floor(l.length * p))]),
  all = [...took.values()].flat().sort((a, b) => a - b);
console.table(
  Object.fromEntries(
    [...took].map(([k, l]) => {
      l.sort((a, b) => a - b);
      return [
        k,
        { عدد: l.length, "نصهم أسرع من (ملي)": at(l, 0.5), "95% أسرع من": at(l, 0.95), الأبطأ: at(l, 1) },
      ];
    }),
  ),
);
console.log(
  `${N} طالب، ${all.length} طلب، ${(all.length / secs).toFixed(0)} طلب بالثانية، نصها ${at(all, 0.5)} و95% ${at(all, 0.95)} ملي، ${(bytes / 1e6).toFixed(0)} MB. أخطاء: ${JSON.stringify(Object.fromEntries(bad))}`,
);
await clean();
await closeDb();
