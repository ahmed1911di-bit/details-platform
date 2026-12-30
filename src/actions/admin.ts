import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { z } from "zod";
import {
  contactMessages,
  waitlist,
  announcements,
  coupons,
  courses,
  db,
  devices,
  enrollments,
  examDates,
  folders,
  groups,
  items,
  lessonQuestions,
  marketers,
  mediaAssets,
  orders,
  pendingReviews,
  pics,
  questions,
  sections,
  sessions,
  settings,
  staffPermissions,
  studyPlans,
  surveyQuestions,
  terms,
  testimonials,
  users,
} from "@/db";
import { bad, missing } from "@/lib/api";
import { audit } from "@/lib/audit";
import { activate } from "@/lib/groups";
import { PREVIEW, revokeAllDevices } from "@/lib/auth";
import { examWhen, fdate, today } from "@/lib/fmt";
import { audience, notify } from "@/lib/messaging";
import { refundOrder } from "@/lib/pay";
import { ASSIGNABLE, can, type Perm } from "@/lib/perms";
import { gradeCode, quizTitle, regrade } from "@/lib/quiz";
import {
  DEFAULTS,
  getSettings,
  homeEdit,
  homeExtra,
  PAST_N,
  readSettings,
  saveSetting,
  type HomeEdit,
} from "@/lib/settings";
import { HOME_KEYS, okLink } from "@/lib/home";
import { redoLast, undoLast } from "@/lib/undo";
import { email, phone } from "./auth";
import { action } from "./define";

const id = z.uuid("معرّف غير صحيح");
const day = z.iso.date("اختر تاريخًا صحيحًا");
const line = (m: string, n = 200) => z.string().trim().min(1, m).max(n);
const ok = { ok: true } as const;
const p = <P extends Perm>(perm: P) => ({ perm });
const one = <T>(r: T[], m?: string): T => {
  if (!r[0]) throw missing(m);
  return r[0];
};
const who = (u: { name: string | null; phone: string | null; email: string | null }) =>
  u.name || u.phone || u.email || "طالب";
const theUser = async (i: string) =>
  one(
    await db
      .select()
      .from(users)
      .where(and(eq(users.id, i), isNull(users.deletedAt))),
    "الطالب غير موجود",
  );
const theCourse = async (i: string) =>
  one(await db.select().from(courses).where(eq(courses.id, i)), "المادة غير موجودة");

/* ---------- الإعلانات ---------- */
export const annAdd = action(
  p("announcements"),
  z.object({
    courseId: id.nullable(),
    title: line("اكتب العنوان"),
    body: line("اكتب نص الإعلان", 5000),
    pinned: z.boolean(),
    membersOnly: z.boolean(),
    notify: z.boolean(),
  }),
  async ({ notify: ping, ...v }, user) => {
    if (!v.courseId) v.membersOnly = false;
    await db.insert(announcements).values(v);
    await audit(user, "أضاف إعلانًا", v.title);
    const sent = ping
      ? await notify(await audience(v.courseId), "ann", `إعلان: ${v.title}`, "/announcements")
      : 0;
    return { sent };
  },
);
export const annSave = action(
  p("announcements"),
  z.object({
    id,
    pinned: z.boolean().optional(),
    title: line("اكتب العنوان").optional(),
    body: line("اكتب نص الإعلان", 5000).optional(),
  }),
  async ({ id, ...v }, user) => {
    const a = one(await db.update(announcements).set(v).where(eq(announcements.id, id)).returning());
    await audit(user, v.title ? "عدّل إعلانًا" : v.pinned ? "ثبّت إعلانًا" : "ألغى تثبيت إعلان", a.title);
    return ok;
  },
);
export const annDelete = action(p("announcements"), z.object({ id }), async ({ id }, user) => {
  const a = one(await db.delete(announcements).where(eq(announcements.id, id)).returning());
  await audit(user, "حذف إعلانًا", a.title);
  return ok;
});

/* ---------- خطط المذاكرة ومواعيد الاختبارات ---------- */
const hour = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "اختر وقتًا صحيحًا")
  .nullable()
  .default(null);
const planOfCourse = async (planId: string | null, courseId: string) => {
  if (planId)
    one(
      await db
        .select({ id: studyPlans.id })
        .from(studyPlans)
        .where(and(eq(studyPlans.id, planId), eq(studyPlans.courseId, courseId))),
      "الخطة غير موجودة في هذه المادة",
    );
};
/** موعد اختبار: يوم ووقت، وخطة مذاكرة اختيارية */
export const examDateSave = action(
  p("plans"),
  z.object({
    id: id.optional(),
    courseId: id,
    name: line("اكتب اسم الاختبار", 80),
    day,
    time: hour,
    planId: id.nullable().default(null),
  }),
  async ({ id: k, courseId, ...v }, user) => {
    await theCourse(courseId);
    await planOfCourse(v.planId, courseId);
    if (!k && v.day < today()) throw bad("تاريخ الاختبار لازم يكون قادم");
    if (k)
      one(
        await db
          .update(examDates)
          .set(v)
          .where(and(eq(examDates.id, k), eq(examDates.courseId, courseId)))
          .returning(),
      );
    else await db.insert(examDates).values({ courseId, ...v });
    await audit(user, k ? "عدّل موعد اختبار" : "أضاف موعد اختبار", `${v.name} — ${examWhen(v.day, v.time)}`);
    return ok;
  },
);
export const examDateDelete = action(p("plans"), z.object({ id }), async ({ id }, user) => {
  const e = one(await db.delete(examDates).where(eq(examDates.id, id)).returning());
  await audit(user, "حذف موعد اختبار", e.name);
  return ok;
});
const step = z.object({
  title: z.string().trim().max(200),
  text: z.string().trim().max(10_000),
  itemIds: z.array(id).max(60),
  pri: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  kind: z.enum(["chapter", "lessons", "lab", "quiz", "bank", "review", "task", "head"]).optional(),
  k: z
    .string()
    .regex(/^[\w-]{1,20}$/)
    .optional(),
  min: z.number().int().min(1).max(1000).optional(),
  bank: z
    .object({
      ch: z.number().int().min(1).max(99),
      n: z.number().int().min(1).max(100),
      from: z.enum(["all", "top", "final"]),
    })
    .optional(),
});
/** خطة المذاكرة: مقدمة وخطوات. ممكن تنربط بقسم اختبار وتطلع أعلاه */
export const planSave = action(
  p("plans"),
  z.object({
    id: id.optional(),
    courseId: id,
    title: line("اكتب عنوان الخطة"),
    body: z.string().trim().max(10_000).default(""),
    steps: z.array(step).max(60, "الحد الأعلى 60 خطوة").default([]),
    sectionId: id.nullable().default(null),
    ordered: z.boolean().default(false),
  }),
  async ({ id: k, courseId, ...v }, user) => {
    await theCourse(courseId);
    v.steps = v.steps.filter((x) => x.title || x.text || x.itemIds.length || x.bank);
    if (v.sectionId) {
      const s = one(
        await db
          .select()
          .from(sections)
          .where(and(eq(sections.id, v.sectionId), eq(sections.courseId, courseId))),
        "القسم غير موجود في هذه المادة",
      );
      const [other] = await db
        .select({ id: studyPlans.id, title: studyPlans.title })
        .from(studyPlans)
        .where(eq(studyPlans.sectionId, s.id));
      if (other && other.id !== k) throw bad(`قسم «${s.title}» له خطة ثانية: ${other.title}`);
    }
    const ids = [...new Set(v.steps.flatMap((x) => x.itemIds))];
    if (ids.length) {
      const own = new Set(
        (await db.select({ id: items.id }).from(items).where(eq(items.courseId, courseId))).map((i) => i.id),
      );
      if (ids.some((i) => !own.has(i))) throw bad("فيه عنصر من مادة ثانية");
    }
    const [x] = k
      ? await db
          .update(studyPlans)
          .set({ ...v, itemIds: [] })
          .where(and(eq(studyPlans.id, k), eq(studyPlans.courseId, courseId)))
          .returning()
      : await db
          .insert(studyPlans)
          .values({ courseId, ...v })
          .returning();
    if (!x) throw missing("الخطة غير موجودة");
    await audit(user, k ? "عدّل خطة مذاكرة" : "أضاف خطة مذاكرة", v.title);
    return { id: x.id };
  },
);
export const planDelete = action(p("plans"), z.object({ id }), async ({ id }, user) => {
  const x = one(await db.delete(studyPlans).where(eq(studyPlans.id, id)).returning());
  await audit(user, "حذف خطة مذاكرة", x.title);
  return ok;
});

/* ---------- أسئلة الطلاب ---------- */
export const askSave = action(
  p("questions"),
  z.object({
    id,
    body: line("اكتب السؤال", 1500),
    answer: z.string().trim().max(5000),
    status: z.enum(["new", "published", "archived"]),
  }),
  async ({ id, ...v }, user) => {
    if (v.status === "published" && !v.answer) throw bad("اكتب الجواب قبل النشر");
    const [was] = await db.select().from(lessonQuestions).where(eq(lessonQuestions.id, id));
    const q = one(await db.update(lessonQuestions).set(v).where(eq(lessonQuestions.id, id)).returning());
    // أول مرة يصير الجواب ظاهر للطالب في «أسئلتي» يوصله إشعار
    const shown = (x?: { status: string; answer: string }) => !!x && x.status !== "new" && !!x.answer.trim();
    if (q.userId && shown(q) && !shown(was))
      await notify([q.userId], "answer", "جاوب المدرّس على سؤالك", `/questions#q-${q.id}`).catch(
        console.error,
      );
    await audit(
      user,
      v.status === "published" ? "نشر سؤالًا تحت درس" : v.status === "archived" ? "أرشف سؤالًا" : "عدّل سؤالًا",
      v.body.slice(0, 80),
    );
    return ok;
  },
);
export const askDelete = action(p("questions"), z.object({ id }), async ({ id }, user) => {
  const q = one(await db.delete(lessonQuestions).where(eq(lessonQuestions.id, id)).returning());
  await audit(user, "حذف سؤال طالب", q.body.slice(0, 80));
  return ok;
});

/* ---------- المجموعات ---------- */
export const groupActivate = action(p("groups"), z.object({ id }), async ({ id }, user) => {
  const x = await db.transaction(async (tx) => {
    const g = one(
      await tx.select().from(groups).where(eq(groups.id, id)).for("update"),
      "المجموعة غير موجودة",
    );
    if (g.activatedAt) throw bad("المجموعة متفعلة من قبل");
    const list = await activate(tx, id);
    if (!list.length) throw bad("ما دفع أحد في هذه المجموعة للحين");
    const [c] = await tx.select().from(courses).where(eq(courses.id, g.courseId));
    await audit(user, "فعّل مجموعة", `${c.name} — ${list.length} من ${g.min}`, tx);
    return { list, c };
  });
  await notify(x.list, "reply", `تفعلت مجموعتكم وانفتحت لكم ${x.c.name}`, `/courses/${x.c.slug}`).catch(
    console.error,
  );
  return { count: x.list.length };
});
export const groupOpen = action(
  p("groups"),
  z.object({ id, open: z.boolean() }),
  async ({ id, open }, user) => {
    one(
      await db
        .update(groups)
        .set({ closedAt: open ? null : new Date(), updatedAt: new Date() })
        .where(eq(groups.id, id))
        .returning(),
    );
    await audit(user, open ? "فتح رابط مجموعة" : "قفل رابط مجموعة");
    return ok;
  },
);

export const groupEdit = action(
  p("groups"),
  z.object({ id, title: z.string().trim().max(80), note: z.string().trim().max(500) }),
  async ({ id, ...v }, user) => {
    const g = one(
      await db
        .update(groups)
        .set({ ...v, updatedAt: new Date() })
        .where(eq(groups.id, id))
        .returning(),
      "الرابط غير موجود",
    );
    await audit(user, "عدّل بيانات رابط مجموعة", v.title || g.code);
    return ok;
  },
);
/** ما ينحذف رابط دفع فيه أحد: طلباته وفواتيره مربوطة فيه. يتقفل بدالها */
export const groupDelete = action(p("groups"), z.object({ id }), async ({ id }, user) => {
  const g = await db.transaction(async (tx) => {
    const g = one(await tx.select().from(groups).where(eq(groups.id, id)).for("update"), "الرابط غير موجود");
    const [paid] = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.groupId, id), inArray(orders.status, ["paid", "refunded"])))
      .limit(1);
    if (paid) throw bad("فيه طلاب دفعوا من هذا الرابط، فما ينحذف. تقدر تقفله.");
    const [now] = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.groupId, id), gt(orders.createdAt, new Date(Date.now() - 2 * 3600e3))))
      .limit(1);
    if (now) throw bad("فيه طالب فتح صفحة الدفع من هذا الرابط قبل شوي. اقفله الحين واحذفه بعد ساعتين.");
    await tx.update(orders).set({ groupId: null }).where(eq(orders.groupId, id));
    await tx.delete(groups).where(eq(groups.id, id));
    return g;
  });
  await audit(user, "حذف رابط مجموعة", g.title || g.code);
  return ok;
});

/* ---------- إجابات للمراجعة ---------- */
async function accept(
  questionId: string,
  text: string,
  user: { id: string; name: string | null; role: string },
) {
  const q = one(await db.select().from(questions).where(eq(questions.id, questionId)));
  if (!q.accepted.includes(text))
    await db
      .update(questions)
      .set({ accepted: [...q.accepted, text] })
      .where(eq(questions.id, questionId));
  const fixed = await regrade(questionId);
  await audit(user, "اعتمد إجابة كصحيحة", text.slice(0, 120));
  const t = await quizTitle(q.itemId!);
  await notify(
    [...new Set(fixed.map((f) => f.userId))],
    "reply",
    `اعتمد المدرّس إجابتك في «${t}» وتعدّلت درجتك`,
    `/lesson/${q.itemId}`,
  );
  return { fixed: fixed.length };
}
export const answerAccept = action(p("answers"), z.object({ id }), async ({ id }, user) => {
  const r = one(
    await db
      .select()
      .from(pendingReviews)
      .where(and(eq(pendingReviews.id, id), eq(pendingReviews.status, "pending"))),
    "انتهت مراجعة هذه الإجابة من قبل",
  );
  const text = typeof r.value === "object" && r.value && "fix" in r.value ? r.value.fix : String(r.value);
  return accept(r.questionId, text, user);
});
export const answerReject = action(p("answers"), z.object({ id }), async ({ id }, user) => {
  const r = one(
    await db
      .update(pendingReviews)
      .set({ status: "rejected", reviewedAt: new Date() })
      .where(and(eq(pendingReviews.id, id), eq(pendingReviews.status, "pending")))
      .returning(),
    "انتهت مراجعة هذه الإجابة من قبل",
  );
  const [q] = await db.select().from(questions).where(eq(questions.id, r.questionId));
  await notify(
    [r.userId],
    "reply",
    `راجع المدرّس إجابتك في «${await quizTitle(q.itemId!)}» وطلعت غير صحيحة. السؤال موجود في أخطائي.`,
    "/mistakes",
  );
  await audit(
    user,
    "رفض إجابة",
    (typeof r.value === "object" && r.value && "fix" in r.value ? r.value.fix : String(r.value)).slice(
      0,
      120,
    ),
  );
  return ok;
});
export const answerAdd = action(
  p("answers"),
  z.object({ questionId: id, text: z.string().min(1, "اكتب الإجابة").max(5000) }),
  ({ questionId, text }, user) => accept(questionId, text.replace(/\r\n/g, "\n"), user),
);
export const answerCase = action(
  p("answers"),
  z.object({ questionId: id, caseSensitive: z.boolean() }),
  async ({ questionId, caseSensitive }, user) => {
    one(await db.update(questions).set({ caseSensitive }).where(eq(questions.id, questionId)).returning());
    await audit(user, caseSensitive ? "فعّل حساسية الأحرف لسؤال" : "ألغى حساسية الأحرف لسؤال");
    return { fixed: (await regrade(questionId)).length };
  },
);

/** تصحيح سؤال «اكتب الكود» */
export const codeGrade = action(
  p("answers"),
  z.object({
    id,
    points: z.number().int("الدرجة رقم صحيح").min(0).max(100),
    feedback: z.string().trim().max(5000).default(""),
  }),
  async ({ id, points, feedback }, user) => {
    const r = await gradeCode(id, points, feedback);
    if (!r) throw missing("انتهى تصحيح هذه الإجابة من قبل");
    const t = await quizTitle(r.q.itemId!);
    await audit(user, "صحّح سؤال كود", `${t} — ${r.got} من ${r.q.points}`);
    await notify(
      [r.a.userId],
      "reply",
      `صحّح المدرّس كودك في «${t}»: ${r.got} من ${r.q.points}`,
      `/lesson/${r.q.itemId}?r=${r.a.id}`,
    );
    return ok;
  },
);
/** فتح الصفحة يكفي عشان يروح العدد. السؤال نفسه يبقى في قائمته لين تخلصه */
export const seen = action(
  p("home"),
  z.object({ what: z.enum(["questions", "answers"]) }),
  async ({ what }, user) => {
    if (!can(user, what)) return ok;
    if (what === "questions")
      await db.update(lessonQuestions).set({ seenAt: new Date() }).where(isNull(lessonQuestions.seenAt));
    else await db.update(pendingReviews).set({ seenAt: new Date() }).where(isNull(pendingReviews.seenAt));
    return ok;
  },
);
/** زر التراجع: يرجّع آخر عملية سواها نفس الشخص */
export const undo = action(p("home"), z.object({ id }), ({ id }, user) => undoLast(user, id));
/** معاينة الموقع كطالب مشترك أو زائر، أو الرجوع لحساب الإدارة */
export const preview = action(
  p("home"),
  z.object({ mode: z.enum(["member", "visitor", "off"]) }),
  async ({ mode }) => {
    const jar = await cookies();
    if (mode === "off") jar.delete(PREVIEW);
    else jar.set(PREVIEW, mode, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 86400 });
    return ok;
  },
);
/** عكس التراجع */
export const redo = action(p("home"), z.object({ id }), ({ id }, user) => redoLast(user, id));

/* ---------- الاستبيانات ---------- */
export const surveyAdd = action(
  p("surveys"),
  z.object({
    courseId: id,
    type: z.enum(["rating", "choice", "text"]),
    prompt: line("اكتب السؤال", 500),
    options: z.array(line("خيار فاضي")).max(12).default([]),
  }),
  async (v, user) => {
    if (v.type === "choice" && v.options.length < 2) throw bad("اكتب خيارين على الأقل");
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(surveyQuestions)
      .where(eq(surveyQuestions.courseId, v.courseId));
    await db.insert(surveyQuestions).values({ ...v, position: n });
    await audit(user, "أضاف سؤال استبيان", v.prompt);
    return ok;
  },
);
export const surveyEdit = action(
  p("surveys"),
  z.object({ id, prompt: line("اكتب السؤال", 500) }),
  async ({ id, prompt }, user) => {
    one(await db.update(surveyQuestions).set({ prompt }).where(eq(surveyQuestions.id, id)).returning());
    await audit(user, "عدّل سؤال استبيان", prompt);
    return ok;
  },
);
export const surveyDelete = action(p("surveys"), z.object({ id }), async ({ id }, user) => {
  const q = one(
    await db
      .update(surveyQuestions)
      .set({ deletedAt: new Date() })
      .where(eq(surveyQuestions.id, id))
      .returning(),
  );
  await audit(user, "حذف سؤال استبيان", q.prompt);
  return ok;
});

/* ---------- الطلاب ---------- */
const student = async (i: string) => {
  const u = await theUser(i);
  if (u.role !== "student") throw bad("هذا حساب إدارة");
  return u;
};
export const grant = action(
  p("students"),
  z.object({ userId: id, courseId: id, until: day }),
  async ({ userId, courseId, until }, user) => {
    const [u, c] = [await student(userId), await theCourse(courseId)];
    if (until < today()) throw bad("تاريخ النهاية لازم يكون قادم");
    const refunded = sql`exists (select 1 from orders o where o.id = ${enrollments.orderId} and o.status = 'refunded')`;
    await db
      .insert(enrollments)
      .values({ userId, courseId, source: "grant", expiresOn: until })
      .onConflictDoUpdate({
        target: [enrollments.userId, enrollments.courseId],
        set: {
          expiresOn: until,
          revokedAt: null,
          remindedAt: null,
          // رجعنا له فلوسه ثم فتحناها له: صارت منحة، وما تنحسب مدفوعة في التقارير
          source: sql`case when ${refunded} then 'grant' else ${enrollments.source} end`,
          orderId: sql`case when ${refunded} then null else ${enrollments.orderId} end`,
        },
      });
    await audit(user, "منح صلاحية", `${who(u)} ← ${c.name} حتى ${fdate(until)}`);
    await notify([userId], "reply", `انفتحت لك ${c.name} حتى ${fdate(until)}`, `/courses/${c.slug}`);
    return ok;
  },
);
export const revoke = action(
  p("students"),
  z.object({ userId: id, courseId: id }),
  async ({ userId, courseId }, user) => {
    const [u, c] = [await student(userId), await theCourse(courseId)];
    await db
      .update(enrollments)
      .set({ revokedAt: new Date() })
      .where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId)));
    await audit(user, "سحب صلاحية", `${who(u)} ← ${c.name}`);
    return ok;
  },
);
export const suspend = action(
  p("students"),
  z.object({ userId: id, on: z.boolean() }),
  async ({ userId, on }, user) => {
    const u = await student(userId);
    await db
      .update(users)
      .set({ suspendedAt: on ? new Date() : null })
      .where(eq(users.id, userId));
    if (on) await db.delete(sessions).where(eq(sessions.userId, userId));
    await audit(user, on ? "أوقف حسابًا" : "ألغى إيقاف حساب", who(u));
    return ok;
  },
);
export const logoutAll = action(p("students"), z.object({ userId: id }), async ({ userId }, user) => {
  const u = await student(userId);
  await revokeAllDevices(userId);
  await audit(user, "سجّل خروج كل الأجهزة", who(u));
  return ok;
});
/** يطلّع الطالب من جهاز واحد */
export const deviceDrop = action(p("students"), z.object({ userId: id, id }), async (v, user) => {
  const u = await student(v.userId),
    d = one(
      await db
        .update(devices)
        .set({ revokedAt: new Date() })
        .where(and(eq(devices.id, v.id), eq(devices.userId, u.id)))
        .returning(),
      "الجهاز غير موجود",
    );
  await db.delete(sessions).where(eq(sessions.deviceId, d.id));
  await audit(user, "سجّل خروج جهاز", `${who(u)} — ${d.name}`);
  return ok;
});
export const clearFlag = action(p("students"), z.object({ userId: id }), async ({ userId }, user) => {
  const u = await student(userId);
  await db.update(users).set({ flagReason: null }).where(eq(users.id, userId));
  await db.execute(sql`delete from login_events where user_id = ${userId}`);
  await audit(user, "أزال تنبيه النمط المشبوه", who(u));
  return ok;
});

/* ---------- الفصول ---------- */
export const termAdd = action(
  p("terms"),
  z.object({ name: line("اكتب اسم الفصل", 80), startsOn: day, endsOn: day }),
  async (v, user) => {
    if (v.endsOn <= v.startsOn) throw bad("نهاية الفصل لازم تكون بعد بدايته");
    await db.insert(terms).values(v);
    await audit(user, "أضاف فصلًا دراسيًا", `${v.name} حتى ${fdate(v.endsOn)}`);
    return ok;
  },
);
export const termSave = action(
  p("terms"),
  z.object({ id, name: line("اكتب اسم الفصل", 80), startsOn: day, endsOn: day }),
  async ({ id, ...v }, user) => {
    if (v.endsOn <= v.startsOn) throw bad("نهاية الفصل لازم تكون بعد بدايته");
    one(await db.update(terms).set(v).where(eq(terms.id, id)).returning());
    await audit(user, "عدّل فصلًا دراسيًا", `${v.name} حتى ${fdate(v.endsOn)}`);
    return ok;
  },
);
export const extendAll = action(
  p("terms"),
  z.object({ courseId: id, until: day }),
  async ({ courseId, until }, user) => {
    const c = await theCourse(courseId);
    const r = await db
      .update(enrollments)
      .set({ expiresOn: until, remindedAt: null })
      .where(
        and(
          eq(enrollments.courseId, courseId),
          isNull(enrollments.revokedAt),
          sql`${enrollments.expiresOn} >= ${today()}`,
          sql`${enrollments.expiresOn} < ${until}`,
        ),
      )
      .returning({ u: enrollments.userId });
    await audit(user, "تمديد جماعي", `${c.name} حتى ${fdate(until)} (${r.length})`);
    await notify(
      r.map((x) => x.u),
      "reply",
      `تمددت صلاحية ${c.name} حتى ${fdate(until)}`,
      "/my",
    );
    return { count: r.length };
  },
);
export const extendOne = action(
  p("terms"),
  z.object({ contact: z.string().trim().min(1, "اكتب جوال الطالب أو بريده"), courseId: id, until: day }),
  async ({ contact, courseId, until }, user) => {
    const c = await theCourse(courseId);
    const ph = phone.safeParse(contact),
      em = email.safeParse(contact);
    const [u] = ph.success
      ? await db.select().from(users).where(eq(users.phone, ph.data))
      : em.success
        ? await db.select().from(users).where(eq(users.email, em.data))
        : [];
    if (!u) throw missing("ما لقينا طالبًا بهذا الجوال أو البريد");
    if (until < today()) throw bad("تاريخ النهاية لازم يكون قادم");
    const [e] = await db
      .update(enrollments)
      .set({ expiresOn: until, remindedAt: null })
      .where(
        and(eq(enrollments.userId, u.id), eq(enrollments.courseId, courseId), isNull(enrollments.revokedAt)),
      )
      .returning();
    if (!e) throw bad(`${who(u)} مو مشترك في ${c.name}. امنحه الصلاحية من صفحته.`);
    await audit(user, "تمديد فردي", `${who(u)} ← ${c.name} حتى ${fdate(until)}`);
    await notify([u.id], "reply", `تمددت صلاحية ${c.name} حتى ${fdate(until)}`, "/my");
    return { name: who(u) };
  },
);

/* ---------- المالية (للمدير فقط) ---------- */
/** المسوّقون: كل واحد له كوبوناته، وتنحسب مبيعاته وعمولته منها */
export const marketerSave = action(
  p("marketers"),
  z.object({
    id: id.optional(),
    name: line("اكتب اسم المسوّق", 80),
    contact: z.string().trim().max(120).default(""),
    rate: z.number().int("العمولة رقم صحيح").min(0).max(100, "العمولة من 0 إلى 100").default(0),
    note: z.string().trim().max(500).default(""),
    active: z.boolean().default(true),
  }),
  async ({ id: k, ...v }, user) => {
    const [m] = k
      ? await db.update(marketers).set(v).where(eq(marketers.id, k)).returning()
      : await db.insert(marketers).values(v).returning();
    if (!m) throw missing("المسوّق غير موجود");
    await audit(user, k ? "عدّل مسوّقًا" : "أضاف مسوّقًا", v.name);
    return { id: m.id };
  },
);
export const marketerDelete = action(p("marketers"), z.object({ id }), async ({ id }, user) => {
  if ((await db.select({ id: coupons.id }).from(coupons).where(eq(coupons.marketerId, id)).limit(1)).length)
    throw bad("هذا المسوّق له كوبونات ومبيعات محسوبة. أوقفه بدل الحذف.");
  const m = one(await db.delete(marketers).where(eq(marketers.id, id)).returning());
  await audit(user, "حذف مسوّقًا", m.name);
  return ok;
});
const couponBits = {
  expiresOn: day,
  maxUses: z.number().int().min(1).max(100_000),
  marketerId: id.nullable().default(null),
  courseIds: z.array(id).max(50).default([]),
};
const couponOk = async (v: { marketerId: string | null; courseIds: string[] }) => {
  if (v.marketerId)
    one(await db.select().from(marketers).where(eq(marketers.id, v.marketerId)), "المسوّق غير موجود");
  if (
    v.courseIds.length &&
    (await db.select({ id: courses.id }).from(courses).where(inArray(courses.id, v.courseIds))).length !==
      new Set(v.courseIds).size
  )
    throw missing("المادة غير موجودة");
};
/** تعديل كوبون موجود. الكود والخصم ثابتين لأن فواتير سابقة ممكن تكون عليه */
export const couponSave = action(
  p("coupons"),
  z.object({ id, ...couponBits }),
  async ({ id, ...v }, user) => {
    await couponOk(v);
    const c = one(await db.update(coupons).set(v).where(eq(coupons.id, id)).returning());
    await audit(user, "عدّل كوبونًا", c.code);
    return ok;
  },
);
export const couponAdd = action(
  p("coupons"),
  z.object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{3,24}$/, "الكود حروف إنجليزية وأرقام، من 3 إلى 24"),
    type: z.enum(["pct", "amt"]),
    value: z.number().positive("القيمة لازم تكون أكبر من صفر"),
    ...couponBits,
  }),
  async (v, user) => {
    await couponOk(v);
    if (v.type === "pct" && (v.value > 100 || !Number.isInteger(v.value)))
      throw bad("النسبة رقم صحيح من 1 إلى 100");
    if (v.expiresOn < today()) throw bad("تاريخ الانتهاء لازم يكون قادم");
    const [c] = await db
      .insert(coupons)
      .values({ ...v, value: v.type === "amt" ? Math.round(v.value * 100) : v.value })
      .onConflictDoNothing()
      .returning();
    if (!c) throw bad("فيه كوبون بنفس الكود");
    await audit(user, "أنشأ كوبونًا", v.code);
    return ok;
  },
);
export const couponToggle = action(
  p("coupons"),
  z.object({ id, active: z.boolean() }),
  async ({ id, active }, user) => {
    const c = one(await db.update(coupons).set({ active }).where(eq(coupons.id, id)).returning());
    await audit(user, active ? "فعّل كوبونًا" : "أوقف كوبونًا", c.code);
    return ok;
  },
);
export const refund = action(
  p("refunds"),
  z.object({ orderId: id, reason: line("اختر السبب") }),
  async ({ orderId, reason }, user) => {
    await refundOrder(orderId, reason, user);
    return ok;
  },
);

/* ---------- المساعدون ---------- */
const perms = z.array(z.enum(ASSIGNABLE.map((a) => a.key) as [string, ...string[]])).max(20);
export const assistantAdd = action(
  p("assistants"),
  z.object({
    name: line("اكتب الاسم", 80),
    contact: z.string().trim().min(1, "اكتب البريد أو الجوال"),
    perms,
  }),
  async ({ name, contact, perms }, user) => {
    const ph = phone.safeParse(contact),
      em = email.safeParse(contact);
    if (!ph.success && !em.success) throw bad("اكتب بريدًا أو رقم جوال صحيح");
    const key = ph.success ? { phone: ph.data } : { email: em.data! };
    const [ex] = await db
      .select()
      .from(users)
      .where(ph.success ? eq(users.phone, ph.data) : eq(users.email, em.data!));
    if (ex && ex.role !== "student") throw bad("هذا الحساب مضاف من قبل");
    // بريد كتبه طالب بدون تأكيد ما يكفي لإعطائه صلاحيات
    if (ex && !ph.success && !ex.emailVerifiedAt)
      throw bad("هذا البريد في حساب طالب وغير مؤكد. أضف المساعد برقم جواله.");
    await db.transaction(async (tx) => {
      const [u] = ex
        ? await tx.update(users).set({ name, role: "assistant" }).where(eq(users.id, ex.id)).returning()
        : await tx
            .insert(users)
            .values({ ...key, name, role: "assistant" })
            .returning();
      if (perms.length)
        await tx
          .insert(staffPermissions)
          .values(perms.map((perm) => ({ userId: u.id, perm })))
          .onConflictDoNothing();
      await audit(user, "أضاف مساعدًا", name, tx);
    });
    return ok;
  },
);
const assistant = async (i: string) => {
  const u = await theUser(i);
  if (u.role !== "assistant") throw missing("المساعد غير موجود");
  return u;
};
export const assistantPerms = action(
  p("assistants"),
  z.object({ userId: id, perms }),
  async ({ userId, perms }, user) => {
    const u = await assistant(userId);
    await db.transaction(async (tx) => {
      await tx.delete(staffPermissions).where(eq(staffPermissions.userId, userId));
      if (perms.length)
        await tx.insert(staffPermissions).values([...new Set(perms)].map((perm) => ({ userId, perm })));
      await audit(user, "عدّل صلاحيات مساعد", u.name ?? "", tx);
    });
    return ok;
  },
);
export const assistantRemove = action(p("assistants"), z.object({ userId: id }), async ({ userId }, user) => {
  const u = await assistant(userId);
  await db.transaction(async (tx) => {
    await tx.delete(staffPermissions).where(eq(staffPermissions.userId, userId));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await tx.update(users).set({ role: "student" }).where(eq(users.id, userId));
    await audit(user, "أزال مساعدًا", u.name ?? "", tx);
  });
  return ok;
});

/* ---------- إعدادات الموقع ---------- */
const opt = (n = 200) => z.string().trim().max(n);
const http = z.union([
  z.literal(""),
  z
    .url("اكتب رابطًا كاملًا يبدأ بـ https://")
    .refine((u) => /^https:\/\//.test(u), "الرابط لازم يبدأ بـ https://"),
]);
const cfg = p("settings");
const checkVideo = async (m: string | null) => {
  if (m && one(await db.select().from(mediaAssets).where(eq(mediaAssets.id, m))).kind !== "video")
    throw bad("اختر ملف فيديو");
};
export const siteSave = action(
  cfg,
  z.object({
    heroTitle: opt(80).default(""),
    heroText: opt(300).default(""),
    showPath: z.boolean().default(true),
    teacher: opt(80),
    bio: opt(5000),
    aboutShort: opt(500),
    introMediaId: id.nullable(),
    introAt: z.enum(["top", "own"]).default("top"),
    whatsapp: z.union([z.literal(""), phone]),
    askWhatsapp: z.union([z.literal(""), phone]).default(""),
    email: z.union([z.literal(""), email]),
    telegram: http,
    x: http,
  }),
  async (v, user) => {
    await checkVideo(v.introMediaId);
    await saveSetting("site", {
      ...v,
      whatsapp: v.whatsapp ? "966" + v.whatsapp.slice(1) : "",
      askWhatsapp: v.askWhatsapp ? "966" + v.askWhatsapp.slice(1) : "",
    });
    await audit(user, "عدّل بيانات الموقع");
    return ok;
  },
);
/* ---------- الصفحة الرئيسية ---------- */
const link = z
  .string()
  .trim()
  .max(300)
  .refine(okLink, "الرابط لازم يبدأ بـ https:// أو / إذا كان داخل الموقع");
const lines = z.array(z.object({ t: line("اكتب عنوان السطر", 60), d: opt(200) })).max(8);
const sec = z.enum(HOME_KEYS);
const homeZ = z.object({
  site: z.object({
    heroTitle: opt(80),
    heroText: opt(300),
    aboutShort: opt(500),
    introMediaId: id.nullable(),
    introAt: z.enum(["top", "own"]),
  }),
  home: z.object({
    bar: z.object({
      on: z.boolean(),
      text: opt(160),
      url: link,
      label: opt(30),
      until: z.union([z.literal(""), day]),
    }),
    hero: z.object({
      btn: opt(30),
      to: link,
      free: z.boolean(),
      line: opt(100),
      pic: z.union([z.literal(""), id]),
    }),
    order: z.array(sec).max(20),
    off: z.array(sec).max(20),
    titles: z.partialRecord(sec, opt(60)),
    steps: lines,
    path: lines.max(4),
    join: lines,
    last: z.object({ d: opt(160), btn: opt(30) }),
    courses: z.array(id).max(50),
    noCourse: z.array(id).max(50),
    foot: z.object({
      text: opt(300),
      social: z.boolean(),
      links: z
        .array(z.object({ t: line("اكتب اسم الرابط", 40), u: link.refine((u) => !!u, "اكتب الرابط") }))
        .max(6),
    }),
    seo: z.object({ title: opt(60), desc: opt(160) }),
  }),
});
const checkHome = async (v: z.infer<typeof homeZ>) => {
  await checkVideo(v.site.introMediaId);
  if (v.home.bar.on && !v.home.bar.text) throw bad("اكتب كلام الشريط، أو وقّفه.");
  if (v.home.hero.pic) one(await db.select({ id: pics.id }).from(pics).where(eq(pics.id, v.home.hero.pic)));
};
const setKey = (key: string, value: unknown) =>
  db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
/** يحفظ النسخة الحالية في «النسخ السابقة» ثم يركّب الجديدة */
const putHome = async (v: HomeEdit, by: string) => {
  const now = await readSettings(),
    { past } = await homeExtra(),
    old = homeEdit(now);
  if (JSON.stringify(old) !== JSON.stringify(v))
    await setKey("homePast", [{ ...old, at: new Date().toISOString(), by }, ...past].slice(0, PAST_N));
  await saveSetting("site", { ...now.site, ...v.site });
  await saveSetting("home", v.home);
  await db.delete(settings).where(eq(settings.key, "homeDraft"));
};
const DRAFT = "home-draft";
export const homeSave = action(cfg, homeZ, async (v, user) => {
  await checkHome(v);
  await putHome(v, who(user));
  (await cookies()).delete(DRAFT);
  await audit(user, "عدّل الصفحة الرئيسية");
  return ok;
});
/** معاينة قبل الحفظ: المسودة ما يشوفها إلا المدير اللي فتح المعاينة */
export const homePreview = action(cfg, homeZ, async (v) => {
  await checkHome(v);
  await setKey("homeDraft", v);
  (await cookies()).set(DRAFT, "1", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 3600 });
  return ok;
});
/** to: save = ينشر المسودة، edit = يرجع يعدلها، drop = يحذفها */
export const homeDraft = action(
  cfg,
  z.object({ to: z.enum(["save", "edit", "drop"]) }),
  async ({ to }, user) => {
    const { draft } = await homeExtra();
    if (to === "save") {
      if (!draft) throw bad("ما لقينا المسودة. ارجع للتعديل وعاينها مرة ثانية.");
      await checkHome(draft);
      await putHome(draft, who(user));
      await audit(user, "عدّل الصفحة الرئيسية");
    }
    if (to === "drop") await db.delete(settings).where(eq(settings.key, "homeDraft"));
    (await cookies()).delete(DRAFT);
    return ok;
  },
);
/** يرجّع نسخة سابقة. at فاضي = الشكل الأساسي للموقع */
export const homeRestore = action(cfg, z.object({ at: z.string().max(40) }), async ({ at }, user) => {
  const { past } = await homeExtra(),
    v = at
      ? one(
          past.filter((x) => x.at === at),
          "النسخة غير موجودة",
        )
      : homeEdit(DEFAULTS),
    safe = homeZ.parse({ site: v.site, home: v.home });
  // المقطع أو الصورة ممكن انحذفوا بعد هذي النسخة
  if (safe.site.introMediaId) {
    const [m] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, safe.site.introMediaId));
    if (!m) safe.site.introMediaId = null;
  }
  await putHome(safe, who(user));
  await audit(user, "رجّع نسخة سابقة من الصفحة الرئيسية", at ? fdate(new Date(at)) : "الشكل الأساسي");
  return ok;
});
/** تحميل المقاطع ومشاهدتها بدون نت: تشغيل وإيقاف لكل المواد */
export const offlineSet = action(cfg, z.object({ on: z.boolean() }), async ({ on }, user) => {
  await saveSetting("offline", { on });
  await audit(user, on ? "شغّل تحميل المقاطع" : "وقّف تحميل المقاطع");
  return ok;
});
const courseBits = {
  name: line("اكتب اسم المادة", 80),
  nameAr: z.string().trim().max(120),
  code: z.string().trim().max(20),
};
/** مادة جديدة: تبدأ مخفية عن الطلاب لين تجهّزها وتظهرها */
export const courseAdd = action(
  cfg,
  z.object({
    ...courseBits,
    price: z.number().min(0).max(10_000),
    chapters: z.array(z.string().trim().min(1).max(150)).max(40).default([]),
  }),
  async ({ price, chapters, ...v }, user) => {
    const tpl = (await getSettings()).folderTemplate,
      base =
        v.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "course";
    return db.transaction(async (tx) => {
      const all = await tx.select({ slug: courses.slug, position: courses.position }).from(courses),
        taken = new Set(all.map((c) => c.slug));
      let slug = base;
      for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
      const [c] = await tx
        .insert(courses)
        .values({
          ...v,
          slug,
          price: Math.round(price * 100),
          hidden: true,
          position: Math.max(-1, ...all.map((x) => x.position)) + 1,
        })
        .returning();
      let pos = 0;
      const sec = async (kind: "start" | "head" | "chapter" | "exams", title: string, number?: number) =>
        (
          await tx
            .insert(sections)
            .values({ courseId: c.id, kind, title, number, position: pos++ })
            .returning()
        )[0].id;
      await sec("start", "ابدأ هنا");
      await sec("head", "التشابترز");
      for (const [i, t] of chapters.entries()) {
        const s = await sec("chapter", `Chapter ${i + 1} | ${t}`, i + 1);
        if (tpl.length)
          await tx.insert(folders).values(tpl.map((name, position) => ({ sectionId: s, name, position })));
      }
      await sec("head", "الاختبارات");
      await sec("exams", "Midterm");
      await sec("exams", "Final");
      await audit(user, "أضاف مادة", v.name, tx);
      return { slug };
    });
  },
);
export const courseShow = action(cfg, z.object({ id, hidden: z.boolean() }), async ({ id, hidden }, user) => {
  const c = await theCourse(id);
  if (c.clonedFrom) throw bad("هذه نسخة الفصل القادم. اعتمدها من صفحة محتواها.");
  await db.update(courses).set({ hidden }).where(eq(courses.id, id));
  await audit(user, hidden ? "أخفى مادة عن الطلاب" : "أظهر مادة للطلاب", c.name);
  return ok;
});
export const courseDelete = action(cfg, z.object({ id }), async ({ id }, user) => {
  const c = await theCourse(id);
  if (!c.hidden) throw bad("أخفِ المادة عن الطلاب أول");
  if (
    (await db.select({ id: orders.id }).from(orders).where(eq(orders.courseId, id)).limit(1)).length ||
    (await db.select({ id: enrollments.id }).from(enrollments).where(eq(enrollments.courseId, id)).limit(1))
      .length ||
    (await db.select({ id: groups.id }).from(groups).where(eq(groups.courseId, id)).limit(1)).length
  )
    throw bad("المادة عليها مشتركين أو فواتير، وما تنحذف. خلّها مخفية.");
  await db.delete(courses).where(eq(courses.id, id));
  await audit(user, "حذف مادة", c.name);
  return ok;
});
export const courseSave = action(
  cfg,
  z.object({
    id,
    name: courseBits.name.optional(),
    nameAr: courseBits.nameAr.optional(),
    code: courseBits.code.optional(),
    description: opt(600),
    price: z.number().min(0).max(10_000),
    groupUrl: http,
    alertsUrl: http.optional(),
    introMediaId: id.nullable(),
    groupPrice: z.number().min(1, "أقل سعر ريال واحد").max(10_000).nullable().default(null),
    groupMin: z.number().int().min(2, "المجموعة من شخصين وأكثر").max(50).default(5),
    salePrice: z.number().min(1, "أقل سعر ريال واحد").max(10_000).nullable().default(null),
    saleUntil: z.iso.date("اختر تاريخًا صحيحًا").nullable().default(null),
  }),
  async ({ id, price, groupPrice, salePrice, saleUntil, ...v }, user) => {
    await checkVideo(v.introMediaId);
    const old = await theCourse(id),
      halalas = Math.round(price * 100);
    if (halalas > 0 && halalas < 100) throw bad("أقل سعر ريال واحد");
    const sale = salePrice === null ? null : Math.round(salePrice * 100);
    if (sale !== null && sale >= halalas) throw bad("السعر المخفض لازم يكون أقل من السعر الأساسي");
    await db
      .update(courses)
      .set({
        ...v,
        price: halalas,
        salePrice: sale,
        saleUntil: sale === null ? null : saleUntil,
        groupPrice: groupPrice === null ? null : Math.round(groupPrice * 100),
      })
      .where(eq(courses.id, id));
    await audit(
      user,
      old.price !== halalas
        ? `غيّر السعر من ${old.price / 100} إلى ${price} ريال`
        : old.salePrice !== sale
          ? sale === null
            ? "شال التخفيض"
            : `حط سعر مخفض ${salePrice} ريال`
          : "عدّل بيانات مادة",
      old.name,
    );
    return ok;
  },
);
export const faqSave = action(
  cfg,
  z.object({ faq: z.array(z.object({ q: line("اكتب السؤال", 300), a: line("اكتب الجواب", 2000) })).max(30) }),
  async ({ faq }, user) => {
    await saveSetting("faq", faq);
    await audit(user, "عدّل الأسئلة الشائعة");
    return ok;
  },
);
export const legalSave = action(
  cfg,
  z.object({ terms: opt(30_000), privacy: opt(30_000), refund: opt(30_000), approved: z.boolean() }),
  async (v, user) => {
    await saveSetting("legal", v);
    await audit(user, v.approved ? "اعتمد النصوص القانونية" : "عدّل النصوص القانونية");
    return ok;
  },
);
export const testimonialAdd = action(cfg, z.object({ text: line("اكتب الرأي", 600) }), async (v, user) => {
  await db.insert(testimonials).values(v);
  await audit(user, "أضاف رأي طالب", v.text.slice(0, 60));
  return ok;
});
export const testimonialDelete = action(cfg, z.object({ id }), async ({ id }, user) => {
  const t = one(await db.delete(testimonials).where(eq(testimonials.id, id)).returning());
  await audit(user, "حذف رأي طالب", t.text.slice(0, 60));
  return ok;
});

/* ---------- الرسائل والطلبات ---------- */
export const contactDone = action(
  p("inbox"),
  z.object({ id, done: z.boolean() }),
  async ({ id, done }, user) => {
    const m = one(
      await db
        .update(contactMessages)
        .set({ doneAt: done ? new Date() : null })
        .where(eq(contactMessages.id, id))
        .returning(),
    );
    await audit(user, done ? "أنهى رسالة من «تواصل»" : "رجّع رسالة لقائمة الانتظار", m.topic);
    return ok;
  },
);
export const contactDelete = action(p("inbox"), z.object({ id }), async ({ id }, user) => {
  const m = one(await db.delete(contactMessages).where(eq(contactMessages.id, id)).returning());
  await audit(user, "حذف رسالة من «تواصل»", m.topic);
  return ok;
});
export const waitlistRemove = action(p("inbox"), z.object({ id }), async ({ id }, user) => {
  const w = one(await db.delete(waitlist).where(eq(waitlist.id, id)).returning());
  await audit(user, "شال شخص من قائمة «نبّهني»", (await theCourse(w.courseId)).name);
  return ok;
});
