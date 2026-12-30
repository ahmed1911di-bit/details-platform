import { and, asc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import {
  attempts,
  bankRuns,
  bankSaves,
  bankStats,
  courses,
  db,
  devices,
  enrollments,
  examVideos,
  favorites,
  htmlStates,
  itemFiles,
  mediaAssets,
  mistakes,
  notes,
  notifications,
  orders,
  planTicks,
  lessonQuestions,
  passwords,
  pastExams,
  pendingReviews,
  progress,
  pushSubscriptions,
  questions,
  quizzes,
  replayEvents,
  sessions,
  surveyQuestions,
  surveyResponses,
  users,
  watchDays,
  drills,
  items,
  type AnswerValue,
  type DrillState,
  itemOff,
  contactMessages,
  waitlist,
} from "@/db";
import { joinable, openGroup, pendingGroups } from "@/lib/groups";
import { ApiError, bad, forbidden, missing } from "@/lib/api";
import { HTML_STATE_MAX } from "@/lib/html";
import { clientInfo, endSession, sessionTag, type User } from "@/lib/auth";
import {
  accessTo,
  activeEnrollments,
  courseById,
  currentTerm,
  getItem,
  owns,
  itemRow,
  planById,
  publicTree,
  readiness,
} from "@/lib/content";
import { planOf, isAuto, itemKey, stepKey } from "@/lib/plan";
import { env } from "@/lib/env";
import { clock, today } from "@/lib/fmt";
import { gradeAnswer, gradeBlanks, isBlank, isClose, manual, normOutput } from "@/lib/grade";
import { sendEmail } from "@/lib/messaging";
import { fileUrl, playbackUrl, saveSize } from "@/lib/media";
import { unkey, VKEY } from "@/lib/offline-key";
import {
  couponFits,
  createCheckout,
  discountOf,
  dropCheckout,
  findCoupon,
  realPay,
  reconcile,
  settle,
} from "@/lib/pay";
import {
  addMistake,
  completeItem,
  finishAttempt,
  javaPass,
  type Question,
  lessonsOf,
  liveQuestions,
  totalOf,
  openAttempt,
  UNTIMED,
} from "@/lib/quiz";
import { priceNow } from "@/lib/price";
import { readSettings } from "@/lib/settings";
import { limit } from "@/lib/ratelimit";
import { check, count1 } from "@/lib/bank";
import { mistakesOf } from "@/lib/mistakes";
import { full, grade, toBQ } from "@/lib/bank-q";
import { answer } from "./answer";
import { email, phone } from "./auth";
import { action } from "./define";

const id = z.uuid("معرّف غير صحيح");
const sec = z.number().int().min(0).max(100_000);

async function openItem(user: User | null, itemId: string) {
  const i = await getItem(itemId);
  if (!i) throw missing();
  const a = await accessTo(user, i);
  if (a === "hidden") throw missing();
  if (a !== "open")
    throw forbidden(a === "soon" ? "هذا الدرس ما نزل للحين" : "هذا المحتوى للمشتركين في المادة");
  return i;
}

/* ---------- المشاهدة ---------- */
export const video = action(
  "any",
  z.object({ itemId: id, mediaId: id.optional() }),
  async ({ itemId, mediaId }, user) => {
    const i = await openItem(user, itemId);
    let m = i.mediaId;
    if (mediaId) {
      const [v] = await db.execute<{ media_id: string }>(
        sql`select media_id from exam_videos where item_id = ${itemId} and media_id = ${mediaId}`,
      );
      if (!v) throw missing();
      m = v.media_id;
    }
    const [a] = m ? await db.select().from(mediaAssets).where(eq(mediaAssets.id, m)) : [];
    if (!a) throw missing("ما انرفع الفيديو للحين");
    return { url: playbackUrl(a, await sessionTag()), duration: a.durationSec };
  },
);

/* ---------- المقاطع المحمّلة داخل الموقع ---------- */
const OFFLINE_DAYS = 30;
/** لين متى يشتغل بدون نت: آخر يوم في اشتراكه، وبحد أعلى شهر من آخر مرة اتصل */
async function offlineUntil(user: User, courseId: string, free: boolean) {
  const cap = Date.now() + OFFLINE_DAYS * 86_400_000;
  if (free || user.role !== "student") return cap;
  const e = (await activeEnrollments(user.id)).find((x) => x.courseId === courseId);
  return e ? Math.min(cap, new Date(`${e.expiresOn}T23:59:59+03:00`).getTime()) : cap;
}
/** مكان الدرس في المادة، عشان صفحة المحمّلة تترتب مثل صفحة المادة */
async function placeOf(itemId: string, courseId: string, mediaId: string | null) {
  const c = await courseById(courseId);
  if (!c) return null;
  const t = await publicTree(c),
    order = t.items.findIndex((x) => x.id === itemId),
    s = t.sections.find((x) => x.items.some((k) => k.id === itemId));
  if (!s) return null;
  // فيديوهات حل نفس الاختبار بترتيبها
  const vids = mediaId
    ? await db
        .select({ m: examVideos.mediaId })
        .from(examVideos)
        .where(eq(examVideos.itemId, itemId))
        .orderBy(asc(examVideos.position))
    : [];
  return {
    courseId,
    course: c.name,
    section: s.title,
    number: s.kind === "chapter" ? s.number : null,
    folder: s.folders.find((x) => x.items.some((k) => k.id === itemId))?.path ?? "",
    order:
      order +
      Math.max(
        0,
        vids.findIndex((x) => x.m === mediaId),
      ) /
        1000,
  };
}
const vkey = z.string().regex(VKEY, "معرّف غير صحيح");
export const offlineGet = action("user", z.object({ key: vkey }), async ({ key }, user) => {
  await limit(`offline:${user.id}`, 600, 3600);
  const { itemId, mediaId } = unkey(key),
    i = await openItem(user, itemId);
  if (!(await readSettings()).offline.on) throw forbidden("التحميل موقّف حاليًا");
  const [a] = await videosOf([{ key, itemId, mediaId: mediaId ?? (i.type === "video" ? i.mediaId : null) }]);
  if (!a) throw missing("ما انرفع الفيديو للحين");
  return {
    uid: user.id,
    now: Date.now(),
    url: playbackUrl(a.asset, await sessionTag()),
    duration: a.asset.durationSec,
    title: a.title ? `${i.title} - ${a.title}` : i.title,
    place: await placeOf(itemId, i.courseId, mediaId),
    until: await offlineUntil(user, i.courseId, i.isFree),
  };
});
/** ملفات المقاطع الجاهزة، بعد التأكد إن فيديو الحل تابع لاختباره */
async function videosOf(list: { key: string; itemId: string; mediaId: string | null }[]) {
  const media = list.flatMap((x) => (x.mediaId ? [x.mediaId] : []));
  if (!media.length) return [];
  const [as, ex] = await Promise.all([
    db
      .select()
      .from(mediaAssets)
      .where(
        and(inArray(mediaAssets.id, media), eq(mediaAssets.kind, "video"), eq(mediaAssets.status, "ready")),
      ),
    db.select().from(examVideos).where(inArray(examVideos.mediaId, media)),
  ]);
  return list.flatMap((x) => {
    const asset = as.find((a) => a.id === x.mediaId),
      v = x.key.includes("_") && ex.find((e) => e.itemId === x.itemId && e.mediaId === x.mediaId);
    return asset && (v || !x.key.includes("_")) ? [{ key: x.key, asset, title: v ? v.title : "" }] : [];
  });
}
const keysIn = z.object({ keys: z.array(vkey).max(1000) });
const itemsOf = async (keys: string[]) => {
  const ids = [...new Set(keys.map((k) => unkey(k).itemId))];
  return new Map(
    (ids.length ? await db.select(itemRow).from(items).where(inArray(items.id, ids)) : []).map((i) => [
      i.id,
      i,
    ]),
  );
};
/** أحجام مقاطع الخانة قبل ما يحمّلها */
export const offlineSizes = action("user", keysIn, async ({ keys }) => {
  const its = await itemsOf(keys),
    vs = await videosOf(
      keys.map((key) => {
        const { itemId, mediaId } = unkey(key);
        return { key, itemId, mediaId: mediaId ?? its.get(itemId)?.mediaId ?? null };
      }),
    ),
    out: Record<string, number> = {};
  for (const v of vs) out[v.key] = await saveSize(v.asset);
  return out;
});
/** يتأكد من المقاطع المحمّلة كل ما رجع النت: اللي ما عاد يحق له ما يرجع له تاريخ */
export const offlineCheck = action("user", keysIn, async ({ keys }, user) => {
  const until: Record<string, number> = {},
    place: Record<string, Awaited<ReturnType<typeof placeOf>>> = {},
    its = await itemsOf(keys),
    { on } = (await readSettings()).offline;
  for (const k of on ? keys : []) {
    const i = its.get(unkey(k).itemId);
    if (!i || (await accessTo(user, i)) !== "open") continue;
    until[k] = await offlineUntil(user, i.courseId, i.isFree);
    place[k] = await placeOf(i.id, i.courseId, unkey(k).mediaId);
  }
  return { uid: user.id, now: Date.now(), until, place };
});

export const introVideo = action("any", z.object({ mediaId: id }), async ({ mediaId }) => {
  const [ok] = await db.execute(
    sql`select 1 from courses where intro_media_id = ${mediaId} union all select 1 from settings where key = 'site' and value->>'introMediaId' = ${mediaId} limit 1`,
  );
  const [a] = ok ? await db.select().from(mediaAssets).where(eq(mediaAssets.id, mediaId)) : [];
  if (!a) throw missing();
  return { url: playbackUrl(a, await sessionTag()), duration: a.durationSec };
});

export const file = action(
  "any",
  z.object({ itemId: id, mediaId: id, download: z.boolean().default(false) }),
  async ({ itemId, mediaId, download }, user) => {
    // كتابة الاسم على الملف تاخذ من جهد السيرفر، فلها حد معقول لكل طالب
    await limit(`file:${user?.id ?? (await clientInfo()).ip}`, user ? 120 : 300, 600);
    const i = await openItem(user, itemId);
    let ok = i.mediaId === mediaId;
    if (!ok)
      ok = !!(
        await db
          .select()
          .from(itemFiles)
          .where(and(eq(itemFiles.itemId, itemId), eq(itemFiles.mediaId, mediaId)))
      )[0];
    if (!ok && i.type === "exam") {
      const [x] = await db.select().from(pastExams).where(eq(pastExams.itemId, itemId));
      ok = x?.questionsMediaId === mediaId || x?.answersMediaId === mediaId;
    }
    if (!ok && i.type === "quiz" && user) {
      // ورقة سؤال داخل اختبار: للإدارة وفي التدريب التفاعلي، وللطالب بعد ما يبدأ الاختبار
      const [q] = await db
        .select({ id: questions.id })
        .from(questions)
        .where(and(eq(questions.itemId, itemId), eq(questions.fileMediaId, mediaId)));
      ok =
        !!q &&
        (user.role !== "student" ||
          !!(await drillQuiz(itemId)) ||
          !!(
            await db
              .select({ id: attempts.id })
              .from(attempts)
              .where(and(eq(attempts.itemId, itemId), eq(attempts.userId, user.id)))
              .limit(1)
          )[0]);
    }
    const [a] = ok ? await db.select().from(mediaAssets).where(eq(mediaAssets.id, mediaId)) : [];
    if (!a || a.kind === "video" || a.status !== "ready") throw missing("الملف غير متاح");
    if (download && a.kind === "html" && !i.allowDownload)
      throw new ApiError(403, "تحميل هذا الملف غير متاح");
    // كل نسخة عليها سطر صغير: اسم صاحبها وجواله، بدون أي استثناء. والزائر بدون حساب ينكتب بداله اسم المنصة
    const mark = a.kind === "pdf" || download ? (user?.id ?? "guest") : null;
    return { url: await fileUrl(a, download, mark), marked: !!user && !!mark };
  },
);

/** نبضة المشغّل كل 10 ثوانٍ: مكان التوقف + وقت المشاهدة + المقاطع المُعادة (مجهولة) */
export const beat = action(
  "student",
  z.object({
    itemId: id,
    pos: sec,
    watched: z.number().int().min(0).max(120),
    replayed: z.array(sec).max(60).default([]),
  }),
  async ({ itemId, pos, watched, replayed }, user) => {
    await openItem(user, itemId);
    await db
      .insert(progress)
      .values({ userId: user.id, itemId, positionSec: pos })
      .onConflictDoUpdate({
        target: [progress.userId, progress.itemId],
        set: { positionSec: pos, openedAt: new Date() },
      });
    if (user.preview) return { ok: true }; // معاينة الإدارة ما تدخل في الإحصائيات
    if (watched)
      await db
        .insert(watchDays)
        .values({ userId: user.id, itemId, day: today(), seconds: watched })
        .onConflictDoUpdate({
          target: [watchDays.userId, watchDays.itemId, watchDays.day],
          set: { seconds: sql`${watchDays.seconds} + ${watched}` },
        });
    for (const b of [...new Set(replayed)])
      await db
        .insert(replayEvents)
        .values({ itemId, bucket: b, count: 1 })
        .onConflictDoUpdate({
          target: [replayEvents.itemId, replayEvents.bucket],
          set: { count: sql`${replayEvents.count} + 1` },
        });
    return { ok: true };
  },
);

export const opened = action("student", z.object({ itemId: id }), async ({ itemId }, user) => {
  await openItem(user, itemId);
  await db
    .insert(progress)
    .values({ userId: user.id, itemId })
    .onConflictDoUpdate({ target: [progress.userId, progress.itemId], set: { openedAt: new Date() } });
  return { ok: true };
});

export const done = action(
  "student",
  z.object({ itemId: id, done: z.boolean() }),
  async ({ itemId, done }, user) => {
    const i = await openItem(user, itemId);
    if (i.type === "quiz") throw bad("الاختبار يكتمل لما تسلّم إجاباتك");
    if (i.type === "survey") throw bad("الاستبيان يكتمل لما ترسله");
    const completedAt = done ? new Date() : null;
    await db
      .insert(progress)
      .values({ userId: user.id, itemId, completedAt })
      .onConflictDoUpdate({ target: [progress.userId, progress.itemId], set: { completedAt } });
    return { ok: true };
  },
);

/** تقدم الطالب داخل صفحة HTML: يرجع على أي جهاز. null = زائر، والزائر ينحفظ تقدمه في متصفحه */
export const htmlLoad = action("any", z.object({ itemId: id }), async ({ itemId }, user) => {
  await openItem(user, itemId);
  if (!user) return { user: false, data: null };
  const [r] = await db
    .select({ data: htmlStates.data })
    .from(htmlStates)
    .where(and(eq(htmlStates.userId, user.id), eq(htmlStates.itemId, itemId)));
  return { user: true, data: r ? (JSON.parse(r.data) as Record<string, string>) : null };
});
export const htmlSave = action(
  "user",
  z.object({ itemId: id, data: z.record(z.string(), z.string()) }),
  async ({ itemId, data }, user) => {
    const i = await openItem(user, itemId);
    if (i.type !== "html") throw bad("هذا العنصر مو صفحة تفاعلية");
    const text = JSON.stringify(data);
    if (text.length > HTML_STATE_MAX * 2) throw bad("بيانات الصفحة كبيرة وما انحفظت");
    if (!Object.keys(data).length)
      await db.delete(htmlStates).where(and(eq(htmlStates.userId, user.id), eq(htmlStates.itemId, itemId)));
    else
      await db
        .insert(htmlStates)
        .values({ userId: user.id, itemId, data: text })
        .onConflictDoUpdate({
          target: [htmlStates.userId, htmlStates.itemId],
          set: { data: text, updatedAt: new Date() },
        });
    return { ok: true };
  },
);

export const favorite = action(
  "student",
  z.object({ itemId: id, on: z.boolean() }),
  async ({ itemId, on }, user) => {
    await openItem(user, itemId);
    if (on) await db.insert(favorites).values({ userId: user.id, itemId }).onConflictDoNothing();
    else await db.delete(favorites).where(and(eq(favorites.userId, user.id), eq(favorites.itemId, itemId)));
    return { ok: true };
  },
);

/* ---------- الملاحظات ---------- */
const noteText = z.string().trim().min(1, "اكتب الملاحظة أولًا").max(1000);
export const noteAdd = action(
  "student",
  z.object({ itemId: id, sec, text: noteText }),
  async ({ itemId, sec, text }, user) => {
    await openItem(user, itemId);
    const [n] = await db.insert(notes).values({ userId: user.id, itemId, sec, text }).returning();
    return { id: n.id, sec: n.sec, text: n.text, at: clock(sec) };
  },
);
export const noteEdit = action("student", z.object({ id, text: noteText }), async ({ id, text }, user) => {
  const [n] = await db
    .update(notes)
    .set({ text })
    .where(and(eq(notes.id, id), eq(notes.userId, user.id)))
    .returning();
  if (!n) throw missing();
  return { ok: true };
});
export const noteDelete = action("student", z.object({ id }), async ({ id }, user) => {
  await db.delete(notes).where(and(eq(notes.id, id), eq(notes.userId, user.id)));
  return { ok: true };
});

/* ---------- الاختبار القصير ---------- */

export const quizStart = action("student", z.object({ itemId: id }), async ({ itemId }, user) => {
  const i = await openItem(user, itemId);
  if (i.type !== "quiz") throw missing();
  if (await openAttempt(user.id, itemId)) return { ok: true };
  const [qz] = await db.select().from(quizzes).where(eq(quizzes.itemId, itemId));
  const qs = await liveQuestions(itemId);
  if (!qz || !qs.length) throw bad("الاختبار ما فيه أسئلة للحين");
  await db
    .insert(attempts)
    .values({
      userId: user.id,
      itemId,
      questionIds: qs.map((q) => q.id),
      total: totalOf(qs),
      endsAt: new Date(Date.now() + (qz.timed ? qz.minutes * 60e3 : UNTIMED)),
    })
    .onConflictDoNothing();
  return { ok: true };
});
const myAttempt = async (user: User, attemptId: string) => {
  const [a] = await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.id, attemptId), eq(attempts.userId, user.id)));
  if (!a) throw missing();
  return a;
};
const saveDraft = async (a: typeof attempts.$inferSelect, given: Record<string, z.infer<typeof answer>>) => {
  const draft = Object.fromEntries(Object.entries(given).filter(([k]) => a.questionIds.includes(k)));
  // سماح ثانيتين لتأخر الشبكة عند انتهاء الوقت
  const [r] = await db
    .update(attempts)
    .set({ draft: { ...a.draft, ...draft } })
    .where(
      and(
        eq(attempts.id, a.id),
        isNull(attempts.submittedAt),
        sql`${attempts.endsAt} > now() - interval '2 seconds'`,
      ),
    )
    .returning();
  return !!r;
};
export const quizSave = action(
  "student",
  z.object({ attemptId: id, answers: z.record(z.string(), answer) }),
  async ({ attemptId, answers }, user) => {
    const a = await myAttempt(user, attemptId);
    return { saved: await saveDraft(a, answers) };
  },
);
export const quizSubmit = action(
  "student",
  z.object({ attemptId: id, answers: z.record(z.string(), answer), force: z.boolean().default(false) }),
  async ({ attemptId, answers, force }, user) => {
    let a = await myAttempt(user, attemptId);
    if (a.submittedAt) return { ok: true };
    await saveDraft(a, answers);
    a = await myAttempt(user, attemptId);
    const late = a.endsAt.getTime() <= Date.now();
    if (!force && !late) {
      const qs = (await liveQuestions(a.itemId)).filter((q) => a.questionIds.includes(q.id));
      const blank = qs.filter((q) => isBlank(q.type, a.draft[q.id])).length;
      if (blank) return { blank };
    }
    await finishAttempt(a.id, late);
    await javaPass(a.id);
    return { ok: true };
  },
);

/** نقارن بالنص أول، وإذا ما طابق نجربه على Java */
const rightly = async (q: Question, value: AnswerValue) =>
  gradeAnswer(q, value) ||
  ((q.type === "error" || q.type === "complete") && full((await check(toBQ(q), value)).s));

export const mistakeCheck = action(
  "student",
  z.object({ questionId: id, value: answer }),
  async ({ questionId, value }, user) => {
    await limit(`bank:${user.id}`, 90, 60); // ممكن يشغّل الكود على Java
    const [m] = await db
      .select()
      .from(mistakes)
      .where(
        and(eq(mistakes.userId, user.id), eq(mistakes.questionId, questionId), isNull(mistakes.resolvedAt)),
      );
    const [q] = await db.select().from(questions).where(eq(questions.id, questionId));
    if (!q || manual(q.type)) throw missing();
    if (!m) {
      // سؤال من بنك الاختبارات: لازم يكون غلط فيه فعلًا، ومفتوح له
      const mine = !q.itemId && (await mistakesOf(user)).some((g) => g.open.some((x) => x.q.id === q.id));
      if (!mine) throw missing();
      if (isBlank(q.type, value)) throw bad("اكتب إجابتك أولًا");
      const { s } = await check(toBQ(q), value);
      await count1(user.id, q, s);
      return full(s) ? { correct: true } : { correct: false, explanation: q.explanation };
    }
    if (isBlank(q.type, value)) throw bad("اكتب إجابتك أولًا");
    if (await rightly(q, value)) {
      await db
        .update(mistakes)
        .set({ resolvedAt: new Date() })
        .where(and(eq(mistakes.userId, user.id), eq(mistakes.questionId, questionId)));
      return { correct: true };
    }
    await db.transaction(async (tx) => {
      await addMistake(tx, user.id, questionId);
      if (!isClose(q, value)) return;
      const [dup] = await tx
        .select()
        .from(pendingReviews)
        .where(
          and(
            eq(pendingReviews.userId, user.id),
            eq(pendingReviews.questionId, questionId),
            eq(pendingReviews.status, "pending"),
            sql`${pendingReviews.value} = ${JSON.stringify(value)}::jsonb`,
          ),
        );
      if (!dup) await tx.insert(pendingReviews).values({ userId: user.id, questionId, value });
    });
    return { correct: false, explanation: q.explanation };
  },
);

/* ---------- التدريب التفاعلي ---------- */
const drillQuiz = async (itemId: string) =>
  (
    await db
      .select()
      .from(quizzes)
      .where(and(eq(quizzes.itemId, itemId), eq(quizzes.interactive, true)))
  )[0];
/** يقفل صف الطالب، ويعدّل حالة السؤال، ويكمّل الدرس لما تخلص الأسئلة */
async function drill(
  user: User,
  itemId: string,
  questionId: string,
  step: (q: Question, s: DrillState[string]) => DrillState[string],
) {
  const i = await openItem(user, itemId);
  if (i.type !== "quiz" || !(await drillQuiz(itemId))) throw missing();
  const qs = await liveQuestions(itemId),
    q = qs.find((x) => x.id === questionId);
  if (!q) throw missing("السؤال غير موجود. حدّث الصفحة");
  return db.transaction(async (tx) => {
    const key = and(eq(drills.userId, user.id), eq(drills.itemId, itemId));
    await tx.insert(drills).values({ userId: user.id, itemId }).onConflictDoNothing();
    const [row] = await tx.select().from(drills).where(key).for("update"),
      was = row.state[questionId] ?? { n: 0 },
      res = step(q, was),
      now = was.d ? was : res; // المحلول ما يتغير، بس نصححه من جديد
    const state = { ...row.state, [questionId]: now },
      finished = qs.every((x) => state[x.id]?.d);
    await tx
      .update(drills)
      .set({ state, finishedAt: finished ? (row.finishedAt ?? new Date()) : null })
      .where(key);
    if (user.role === "student" && !user.preview && !manual(q.type)) {
      if (now.n > was.n && !was.n) await addMistake(tx, user.id, questionId);
      else if (now.d === "ok" && !was.d && !now.n)
        await tx
          .update(mistakes)
          .set({ resolvedAt: new Date() })
          .where(
            and(
              eq(mistakes.userId, user.id),
              eq(mistakes.questionId, questionId),
              isNull(mistakes.resolvedAt),
            ),
          );
    }
    if (finished && user.role === "student") await completeItem(tx, user.id, itemId);
    return { q, s: now };
  });
}
const bare = (s: string) => normOutput(s, false).replace(/\s/g, "");
/** ما نعطي الجواب: نقول وش الناقص، والتلميح، ووين انشرح */
export const drillCheck = action(
  "user",
  z.object({ itemId: id, questionId: id, value: answer }),
  async ({ itemId, questionId, value }, user) => {
    await limit(`bank:${user.id}`, 90, 60);
    const [ask] = await db
      .select()
      .from(questions)
      .where(and(eq(questions.id, questionId), eq(questions.itemId, itemId)));
    if (!ask || manual(ask.type)) throw missing();
    if (isBlank(ask.type, value)) throw bad("اكتب إجابتك أولًا");
    await openItem(user, itemId);
    const right = await rightly(ask, value);
    const { q, s } = await drill(user, itemId, questionId, (_q, s) => {
      return right ? { ...s, d: "ok" } : { n: s.n + 1 };
    });
    if (right) return { correct: true as const, explanation: q.explanation };
    let near = "";
    if (q.type === "complete") {
      const m = gradeBlanks(q, value),
        k = m.filter(Boolean).length;
      if (k) near = `الصح لين الحين ${k} من ${m.length}.`;
    } else if (q.x.errs) {
      const g = grade(toBQ(q), value).errs!,
        k = g.filter((e) => e.l).length;
      near = k ? `حددت صح ${k} من ${g.length}. راجع التصحيح.` : "الخطأ مو في هذا السطر.";
    } else if (q.type === "error")
      near =
        typeof value === "object" && value && "line" in value && +value.line === q.errorLine
          ? "رقم السطر صح. راجع التصحيح."
          : "الخطأ مو في هذا السطر.";
    else if (q.type === "output" && q.accepted.some((x) => bare(x) === bare(String(value))))
      near = "قريب! راجع المسافات والأسطر وحالة الأحرف.";
    return { correct: false as const, tries: s.n, near, hint: q.hint, lessons: await lessonsOf(q.lessonIds) };
  },
);
/** الحل: بعد محاولتين، أو لسؤال الكود يقارن حله بالنموذجي */
export const drillShow = action(
  "user",
  z.object({ itemId: id, questionId: id }),
  async ({ itemId, questionId }, user) => {
    const { q } = await drill(user, itemId, questionId, (q, s) => {
      if (!manual(q.type) && !s.d && s.n < 2) throw bad("حاول مرتين أول");
      return { ...s, d: manual(q.type) ? "self" : "shown" };
    });
    return {
      correctIndex: q.correctIndex,
      errorLine: q.errorLine,
      accepted: q.accepted,
      explanation: q.explanation,
      right: q.x.right,
      errs: q.x.errs?.map((e) => ({ l: e.l[0], f: e.f, ex: e.ex ?? "" })),
      exImg: q.x.img?.ex,
    };
  },
);
export const drillReset = action("user", z.object({ itemId: id }), async ({ itemId }, user) => {
  await db
    .update(drills)
    .set({ state: {}, finishedAt: null })
    .where(and(eq(drills.userId, user.id), eq(drills.itemId, itemId)));
  return { ok: true };
});

/** يأشر على خطوة من خطة المذاكرة */
/**
 * علامات الخطة. set: دروس الخطوة وعلامة كل واحد. الدرس النازل علامته هي «تم» نفسها، فتطلع في صفحة المادة
 * والدرس. وإذا الخطوة ما فيها دروس فعلامتها on
 */
export const planTick = action(
  "student",
  z.object({
    planId: id,
    step: z.string().min(1).max(120),
    on: z.boolean(),
    set: z.record(id, z.boolean()).default({}),
  }),
  async ({ planId, step, on, set }, user) => {
    const x = await planById(planId);
    if (!x || x.p.off || !(await owns(user, x.p.courseId))) throw missing();
    if (!isAuto(step) && !planOf(x.p).steps.some((s, i) => stepKey(s, i) === step))
      throw bad("الخطة تغيّرت. حدّث الصفحة.");
    const ids = Object.keys(set);
    if (ids.length > 200) throw bad("عدد كبير مرة وحدة");
    const l = ids.length
      ? await db
          .select({
            id: items.id,
            type: items.type,
            status: items.status,
            day: items.publishOn,
            off: itemOff(),
          })
          .from(items)
          .where(and(inArray(items.id, ids), eq(items.courseId, x.p.courseId), ne(items.status, "draft")))
      : [];
    if (l.length !== ids.length) throw bad("الخطة تغيّرت. حدّث الصفحة.");
    // الكويز يكتمل بالتسليم، واللي ما نزل ما له صفحة: علامتهم مع الخطة بس
    const live = l.filter(
        (i) =>
          (i.status === "published" || (i.status === "scheduled" && !!i.day && i.day <= today())) &&
          !i.off &&
          i.type !== "quiz" &&
          i.type !== "survey",
      ),
      own = (k: string) => !live.some((i) => i.id === k),
      whole = on && !ids.length,
      add = [...(whole ? [step] : []), ...ids.filter((k) => set[k] && own(k)).map(itemKey)],
      cut = [...(whole ? [] : [step]), ...ids.filter((k) => !set[k]).map(itemKey)];
    await db.transaction(async (tx) => {
      if (add.length)
        await tx
          .insert(planTicks)
          .values(add.map((step) => ({ userId: user.id, planId, step })))
          .onConflictDoNothing();
      if (cut.length)
        await tx
          .delete(planTicks)
          .where(
            and(eq(planTicks.userId, user.id), eq(planTicks.planId, planId), inArray(planTicks.step, cut)),
          );
      for (const v of [true, false]) {
        const t = live.filter((i) => set[i.id] === v);
        if (t.length)
          await tx
            .insert(progress)
            .values(t.map((i) => ({ userId: user.id, itemId: i.id, completedAt: v ? new Date() : null })))
            .onConflictDoUpdate({
              target: [progress.userId, progress.itemId],
              set: { completedAt: v ? sql`coalesce(${progress.completedAt}, now())` : null },
              // ما نلمس اللي هو نفسه من قبل
              setWhere: v ? isNull(progress.completedAt) : isNotNull(progress.completedAt),
            });
      }
    });
    return { ok: true };
  },
);

/* ---------- الاستبيان ---------- */
export const survey = action(
  "student",
  z.object({ itemId: id, answers: z.record(z.string(), z.string().max(1000)) }),
  async ({ itemId, answers }, user) => {
    const i = await openItem(user, itemId);
    if (i.type !== "survey") throw missing();
    if (!(await owns(user, i.courseId))) throw forbidden("الاستبيان للمشتركين في المادة");
    const qs = await db
      .select()
      .from(surveyQuestions)
      .where(and(eq(surveyQuestions.courseId, i.courseId), isNull(surveyQuestions.deletedAt)));
    const clean: Record<string, string> = {};
    for (const q of qs) {
      const v = (answers[q.id] ?? "").trim();
      if (q.type === "rating" && !/^[1-5]$/.test(v)) throw bad(`باقي تقييم: ${q.prompt}`);
      if (q.type === "choice" && !q.options.includes(v)) throw bad(`باقي اختيار: ${q.prompt}`);
      if (v) clean[q.id] = v;
    }
    const [r] = await db
      .insert(surveyResponses)
      .values({ courseId: i.courseId, userId: user.id, answers: clean })
      .onConflictDoNothing()
      .returning();
    if (!r) throw bad("وصلنا استبيانك من قبل، شكرًا لك");
    await db
      .insert(progress)
      .values({ userId: user.id, itemId, completedAt: new Date() })
      .onConflictDoUpdate({ target: [progress.userId, progress.itemId], set: { completedAt: new Date() } });
    return { ok: true };
  },
);

/* ---------- الشراء ---------- */
const COUPON_BAD = "الكوبون غير صالح أو منتهي";
const couponFor = async (k: { courseIds: string[] }) =>
  `هذا الكوبون لـ ${(await db.select({ n: courses.name }).from(courses).where(inArray(courses.id, k.courseIds))).map((c) => c.n).join(" و ") || "مادة ثانية"} بس`;
export const coupon = action(
  "student",
  z.object({ courseId: id, code: z.string().trim().min(1, "اكتب الكود").max(40) }),
  async ({ courseId, code }, user) => {
    await limit(`coupon:${user.id}`, 15, 600);
    const [c] = await db.select().from(courses).where(eq(courses.id, courseId));
    const k = await findCoupon(code, today());
    if (!c || c.hidden || !k) throw bad(COUPON_BAD);
    if (!couponFits(k, c.id)) throw bad(await couponFor(k));
    const price = priceNow(c),
      discount = discountOf(price, k);
    return { code: k.code, discount, total: price - discount };
  },
);
const NOT_YET = "ما نزل من دروس المادة شيء للحين، فالاشتراك مقفل. اضغط «نبّهني إذا نزلت» ونرسل لك.";
/** مادة ما نزل منها درس: ما نبيعها حتى لو وصل الطلب بدون الصفحة */
const sellable = async (c: typeof courses.$inferSelect) => {
  if (readiness(await publicTree(c)).soon) throw bad(NOT_YET);
};
export const checkout = action(
  "student",
  z.object({
    courseId: id,
    code: z.string().trim().max(40).default(""),
    expected: z.number().int(),
    group: z.string().max(20).default(""),
  }),
  async ({ courseId, code, expected, group }, user) => {
    await limit(`checkout:${user.id}`, 12, 600);
    const [c] = await db.select().from(courses).where(eq(courses.id, courseId));
    if (!c || c.hidden) throw missing("المادة غير متاحة للاشتراك");
    // دفع قبل شوي وما وصلنا الخبر: نتأكد أول، عشان ما يدفع مرتين
    for (const o of await db
      .select({ id: orders.id, provider: orders.provider })
      .from(orders)
      .where(and(eq(orders.userId, user.id), eq(orders.courseId, c.id), eq(orders.status, "pending"))))
      if (realPay(o.provider)) await reconcile(o.id).catch(console.error);
    if ((await activeEnrollments(user.id)).some((e) => e.courseId === c.id))
      throw bad("أنت مشترك في هذه المادة");
    const term = await currentTerm();
    if (!term) throw bad("التسجيل مقفل لين يبدأ الفصل الجاي");
    if ((await pendingGroups(user.id)).some((g) => g.courseId === c.id))
      throw bad("دفعت ضمن مجموعة، والمادة تنفتح لك أول ما تتفعل");
    await sellable(c);
    const g = group ? await joinable(group, c.id, term.id) : null;
    const { o, old, total } = await db.transaction(async (tx) => {
      // طلبات نفس الطالب ورا بعض، وسطر الكوبون محجوز: ضغطتين أو طالبين بنفس اللحظة ما يتجاوزون الحد
      await tx.execute(sql`select id from users where id = ${user.id} for update`);
      // محاولاتي السابقة غير المدفوعة ما تحجز من حد الكوبون
      const old = await tx
        .update(orders)
        .set({ status: "failed" })
        .where(and(eq(orders.userId, user.id), eq(orders.courseId, c.id), eq(orders.status, "pending")))
        .returning({ provider: orders.provider, providerRef: orders.providerRef });
      const k = code && !g ? await findCoupon(code, today(), tx) : null;
      if (code && !g && !k) throw bad(COUPON_BAD);
      if (k && !couponFits(k, c.id)) throw bad(await couponFor(k));
      const price = priceNow(c),
        discount = g ? Math.max(0, price - g.price) : k ? discountOf(price, k) : 0,
        total = price - discount;
      if (total !== expected) throw new ApiError(409, "تغيّر السعر. حدّث الصفحة وراجع المبلغ قبل الدفع.");
      if (total > 0 && total < 100) throw bad(COUPON_BAD);
      const [o] = await tx
        .insert(orders)
        .values({
          userId: user.id,
          courseId: c.id,
          termId: term.id,
          couponId: k?.id,
          groupId: g?.id,
          price,
          discount,
          total,
          provider: total ? env.payment() : "free",
        })
        .returning();
      return { o, old, total };
    });
    await Promise.all(old.map(dropCheckout));
    if (!total) {
      await settle(o.id, null, "كوبون");
      return { url: `/checkout/result?order=${o.id}` };
    }
    let url: string;
    try {
      url = await createCheckout(o, c.name);
    } catch (e) {
      console.error(e);
      await db.update(orders).set({ status: "failed" }).where(eq(orders.id, o.id));
      throw new ApiError(502, "بوابة الدفع ما ردّت. ما انخصم منك شيء، حاول مرة ثانية.");
    }
    // بدأ الدفع من صفحة ثانية قبل ما يجهز هذا الرابط: نقفله عشان ما يبقى رابطين شغّالين
    const [now] = await db.select().from(orders).where(eq(orders.id, o.id));
    if (now.status === "failed") {
      await dropCheckout(now);
      throw new ApiError(409, "فتحت الدفع من صفحة ثانية. كمّل منها، أو حدّث هذه الصفحة.");
    }
    return { url };
  },
);
/** ينشئ رابط مجموعة. لكل طالب رابط واحد مفتوح لكل مادة */
export const groupCreate = action("student", z.object({ courseId: id }), async ({ courseId }, user) => {
  await limit(`group:${user.id}`, 10, 3600);
  const [c] = await db.select().from(courses).where(eq(courses.id, courseId)),
    term = await currentTerm();
  if (!c || c.hidden || !c.groupPrice || c.groupPrice >= priceNow(c))
    throw bad("عرض المجموعات غير متاح لهذه المادة");
  if (!term) throw bad("التسجيل مقفل لين يبدأ الفصل الجاي");
  if ((await activeEnrollments(user.id)).some((e) => e.courseId === c.id))
    throw bad("أنت مشترك في هذه المادة");
  await sellable(c);
  return {
    code: await openGroup(user.id, { id: c.id, groupPrice: c.groupPrice, groupMin: c.groupMin }, term.id),
  };
});

/* ---------- سؤال عن الدرس ---------- */
export const ask = action(
  "student",
  z.object({ itemId: id, sec: sec.nullable(), body: z.string().trim().min(3, "اكتب سؤالك أول").max(1500) }),
  async ({ itemId, body, ...v }, user) => {
    await openItem(user, itemId);
    await limit(`ask:${user.id}`, 20, 3600, "أرسلت أسئلة كثيرة. حاول بعد ساعة.");
    await db.insert(lessonQuestions).values({ itemId, userId: user.id, body, sec: v.sec });
    return { ok: true };
  },
);
export const orderStatus = action("student", z.object({ orderId: id }), async ({ orderId }, user) => {
  const [o] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)));
  if (!o) throw missing();
  if (o.status !== "pending" || !realPay(o.provider)) return { status: o.status };
  await limit(`reconcile:${orderId}`, 40, 600);
  return { status: (await reconcile(orderId).catch((e) => (console.error(e), o)))?.status ?? o.status };
});

/* ---------- الحساب ---------- */
export const profile = action(
  "user",
  z.object({
    name: z.string().trim().min(2, "اكتب اسمك").max(80),
  }),
  async ({ name }, user) => {
    await db.update(users).set({ name }).where(eq(users.id, user.id));
    return { ok: true };
  },
);
export const prefs = action("user", z.object({ content: z.boolean(), ann: z.boolean() }), async (p, user) => {
  await db.update(users).set({ notifyContent: p.content, notifyAnn: p.ann }).where(eq(users.id, user.id));
  return { ok: true };
});
export const deviceRemove = action("user", z.object({ id }), async ({ id }, user) => {
  if (id === user.deviceId) throw bad("هذا جهازك الحالي. استخدم تسجيل الخروج.");
  const [d] = await db
    .update(devices)
    .set({ revokedAt: new Date() })
    .where(and(eq(devices.id, id), eq(devices.userId, user.id)))
    .returning();
  if (!d) throw missing();
  await db.delete(sessions).where(eq(sessions.deviceId, id));
  return { ok: true };
});
export const deleteAccount = action(
  "student",
  z.object({ confirm: z.literal("حذف", { error: "اكتب كلمة «حذف» للتأكيد" }) }),
  async (_, user) => {
    await db.transaction(async (tx) => {
      for (const t of [
        passwords,
        notes,
        favorites,
        progress,
        drills,
        bankRuns,
        bankStats,
        htmlStates,
        watchDays,
        planTicks,
        bankSaves,
        mistakes,
        notifications,
        pushSubscriptions,
        surveyResponses,
        pendingReviews,
        sessions,
        devices,
        waitlist,
        contactMessages,
      ] as const)
        await tx.delete(t).where(eq(t.userId, user.id));
      await tx.delete(attempts).where(eq(attempts.userId, user.id));
      await tx.execute(sql`delete from login_events where user_id = ${user.id}`);
      await tx.update(enrollments).set({ revokedAt: new Date() }).where(eq(enrollments.userId, user.id));
      await tx
        .update(users)
        .set({
          name: null,
          phone: null,
          email: null,
          emailVerifiedAt: null,
          major: null,
          flagReason: null,
          deletedAt: new Date(),
        })
        .where(eq(users.id, user.id));
    });
    await endSession();
    return { ok: true };
  },
);

/* ---------- الإشعارات ---------- */
export const notifsRead = action("user", z.object({ id: id.optional() }), async ({ id }, user) => {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.userId, user.id),
        isNull(notifications.readAt),
        id ? eq(notifications.id, id) : undefined,
      ),
    );
  return { ok: true };
});
const PUSH_HOSTS = /(^|\.)(googleapis\.com|push\.apple\.com|mozilla\.com|windows\.com)$/;
export const pushOn = action(
  "user",
  z.object({
    endpoint: z
      .url()
      .max(1000)
      .refine((u) => u.startsWith("https://") && PUSH_HOSTS.test(new URL(u).hostname), "متصفحك غير مدعوم"),
    p256dh: z.string().max(200),
    auth: z.string().max(100),
  }),
  async (s, user) => {
    await db
      .insert(pushSubscriptions)
      .values({ ...s, userId: user.id })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: { userId: user.id, p256dh: s.p256dh, auth: s.auth },
      });
    return { ok: true };
  },
);
export const pushOff = action(
  "user",
  z.object({ endpoint: z.string().max(1000) }),
  async ({ endpoint }, user) => {
    await db
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, user.id)));
    return { ok: true };
  },
);

/* ---------- «نبّهني إذا نزلت» و«تواصل» ---------- */
/** جوال أو بريد، ويرجع بصيغة وحدة عشان ما يتكرر نفس الشخص */
const reach = z
  .string()
  .trim()
  .max(200)
  .transform((s, ctx) => {
    const via = s.includes("@") ? ("email" as const) : ("phone" as const),
      p = (via === "email" ? email : phone).safeParse(s);
    if (p.success) return { via, contact: p.data };
    ctx.addIssue({ code: "custom", message: "اكتب رقم جوال يبدأ بـ 05 أو بريد صحيح" });
    return z.NEVER;
  });
const onlyMine = (user: User | null) => (user?.role === "student" ? user.id : null);
export const waitlistJoin = action(
  "any",
  z.object({ courseId: id, contact: reach }),
  async ({ courseId, contact }, user) => {
    await limit(`wait:${(await clientInfo()).ip}`, 20, 3600);
    const c = await courseById(courseId);
    if (!c || c.hidden) throw missing();
    if (!readiness(await publicTree(c)).soon) throw bad("المادة نزلت. حدّث الصفحة وتقدر تشترك الحين.");
    // نفس الرد لو كان مسجّل من قبل، عشان ما ينعرف مين سجّل
    await db
      .insert(waitlist)
      .values({ courseId, userId: onlyMine(user), ...contact })
      .onConflictDoNothing();
    return { ok: true };
  },
);
export const contactSend = action(
  "any",
  z.object({
    topic: z.string().trim().min(1).max(60),
    name: z.string().trim().max(80).default(""),
    reply: reach,
    message: z.string().trim().min(10, "اكتب رسالتك بتفصيل أكثر شوي").max(2000),
  }),
  async ({ topic, name, reply, message }, user) => {
    await limit(
      `contact:${(await clientInfo()).ip}`,
      6,
      3600,
      "أرسلت رسائل كثيرة. حاول بعد ساعة، أو كلّمنا من الحسابات اللي في الصفحة.",
    );
    await db
      .insert(contactMessages)
      .values({ userId: onlyMine(user), topic, name, reply: reply.contact, body: message });
    const { site } = await readSettings();
    // الرسالة محفوظة في لوحة التحكم. البريد زيادة، ولو تعذّر ما نقول للطالب إن رسالته ما وصلت
    if (site.email)
      await sendEmail(
        site.email,
        `رسالة من الموقع: ${topic}`,
        `${name || "بدون اسم"} (${reply.contact})\n${message}`,
        {
          label: "افتح الرسائل",
          path: "/admin/inbox",
        },
      ).catch(console.error);
    return { ok: true };
  },
);
