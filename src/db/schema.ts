import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigserial,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Badge, Diff, Level } from "../lib/labels";
import type { QExtra, Marks } from "../lib/bank-types";

const id = () => uuid("id").primaryKey().defaultRandom();
const at = (name: string) => timestamp(name, { withTimezone: true });
const created = () => at("created_at").notNull().defaultNow();
const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export const roleEnum = pgEnum("role", ["student", "assistant", "admin"]);
export const sectionKind = pgEnum("section_kind", ["start", "chapter", "tutorials", "exams", "end", "head"]);
export const itemType = pgEnum("item_type", [
  "video",
  "pdf",
  "text",
  "code",
  "quiz",
  "exam",
  "survey",
  "html",
]);
export const itemStatus = pgEnum("item_status", ["draft", "published", "scheduled", "soon"]);
export const orderStatus = pgEnum("order_status", ["pending", "paid", "failed", "refunded"]);
export const questionType = pgEnum("question_type", [
  "mcq",
  "output",
  "error",
  "complete",
  "code",
  "essay",
  "multi",
]);

/* ---------- المستخدمون والأجهزة ---------- */
export const users = pgTable("users", {
  id: id(),
  name: text("name"),
  phone: text("phone").unique(),
  email: text("email").unique(),
  /** ينكتب بعد إثبات ملكية البريد برمز. البريد المكتوب عند التسجيل يبقى غير مؤكد */
  emailVerifiedAt: at("email_verified_at"),
  major: text("major"),
  role: roleEnum("role").notNull().default("student"),
  suspendedAt: at("suspended_at"),
  flagReason: text("flag_reason"),
  notifyContent: boolean("notify_content").notNull().default(true),
  notifyAnn: boolean("notify_ann").notNull().default(true),
  notifyExpiry: boolean("notify_expiry").notNull().default(true),
  lastSeenAt: at("last_seen_at"),
  deletedAt: at("deleted_at"),
  createdAt: created(),
});

export const staffPermissions = pgTable(
  "staff_permissions",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    perm: text("perm").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.perm] })],
);

/** في جدول منفصل عشان ما تنقرأ بالغلط مع بيانات المستخدم. القيمة مشفّرة باتجاه واحد */
export const passwords = pgTable("passwords", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  hash: text("hash").notNull(),
  updatedAt: at("updated_at").notNull().defaultNow(),
});

export const devices = pgTable(
  "devices",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    keyHash: text("key_hash").notNull(),
    name: text("name").notNull(),
    /** وش يعرّف المتصفح نفسه، عشان نطلع نوع الجهاز والنظام والمتصفح */
    ua: text("ua"),
    city: text("city"),
    createdAt: created(),
    lastSeenAt: at("last_seen_at").notNull().defaultNow(),
    revokedAt: at("revoked_at"),
  },
  (t) => [uniqueIndex("devices_user_key").on(t.userId, t.keyHash)],
);

export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    expiresAt: at("expires_at").notNull(),
    createdAt: created(),
  },
  (t) => [index("sessions_user").on(t.userId), index("sessions_device").on(t.deviceId)],
);

export const loginEvents = pgTable(
  "login_events",
  {
    id: serial("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    deviceId: uuid("device_id"),
    ip: text("ip"),
    city: text("city"),
    createdAt: created(),
  },
  (t) => [index("login_events_user").on(t.userId, t.createdAt)],
);

export const otpCodes = pgTable(
  "otp_codes",
  {
    id: id(),
    target: text("target").notNull(),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: at("expires_at").notNull(),
    consumedAt: at("consumed_at"),
    createdAt: created(),
  },
  (t) => [index("otp_target").on(t.target, t.createdAt)],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: at("reset_at").notNull(),
});

/* ---------- المحتوى ---------- */
/** مجلدات مكتبة الوسائط، مستويين. ترتيب للمدرس بس، ومكان الملف فيها ما يأثر على الدروس */
export const mediaFolders = pgTable("media_folders", {
  id: id(),
  name: text("name").notNull(),
  parentId: uuid("parent_id").references((): AnyPgColumn => mediaFolders.id, { onDelete: "set null" }),
  createdAt: created(),
});
export const mediaAssets = pgTable("media_assets", {
  id: id(),
  kind: text("kind").$type<"video" | "pdf" | "html">().notNull(),
  name: text("name").notNull(),
  size: real("size").notNull().default(0),
  status: text("status")
    .$type<"uploading" | "processing" | "ready" | "failed">()
    .notNull()
    .default("uploading"),
  provider: text("provider").notNull(),
  ref: text("ref").notNull(),
  durationSec: integer("duration_sec").notNull().default(0),
  /** المواد اللي حطه المدير لها في المكتبة */
  courseIds: jsonb("course_ids").$type<string[]>().notNull().default([]),
  /** مجلده في المكتبة. فاضي = برا المجلدات */
  folderId: uuid("folder_id").references(() => mediaFolders.id, { onDelete: "set null" }),
  error: text("error"),
  createdAt: created(),
});

export const courses = pgTable("courses", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  nameAr: text("name_ar").notNull(),
  code: text("code").notNull(),
  description: text("description").notNull().default(""),
  price: integer("price").notNull(), // بالهللات
  /** سعر مخفض مؤقت: السعر الأساسي ينشطب. saleUntil آخر يوم، فاضي = لين يشيله المدرس */
  salePrice: integer("sale_price"),
  saleUntil: date("sale_until"),
  /** سعر الشخص ضمن مجموعة (بالهللات)، وأقل عدد للمجموعة. فاضي = ما فيه عرض */
  groupPrice: integer("group_price"),
  groupMin: integer("group_min").notNull().default(5),
  /** قروب المناقشة وقروب التنبيهات: للمشتركين فقط */
  groupUrl: text("group_url").notNull().default(""),
  alertsUrl: text("alerts_url").notNull().default(""),
  introMediaId: uuid("intro_media_id").references(() => mediaAssets.id, { onDelete: "set null" }),
  position: integer("position").notNull().default(0),
  hidden: boolean("hidden").notNull().default(false), // نسخة الفصل القادم قبل اعتمادها، أو نسخة سابقة
  clonedFrom: uuid("cloned_from"),
  /** تشابترات بنك الأسئلة المفتوحة لغير المشتركين */
  bankFree: integer("bank_free")
    .array()
    .notNull()
    .default(sql`'{}'::integer[]`),
  /** تحكم أحمد بصفحة البنك عند الطالب */
  bankCtl: jsonb("bank_ctl").$type<BankCtl>().notNull().default({}),
});
/** hide: تشابترات مخفية، order: ترتيبها، names: اسمها عند الطالب، off: أقسام مقفلة من الصفحة، note: كلام فوق الصفحة */
export type BankCtl = {
  hide?: number[];
  order?: number[];
  names?: Record<string, string>;
  off?: ("mix" | "past" | "mock" | "scn")[];
  note?: string;
};

export const terms = pgTable("terms", {
  id: id(),
  name: text("name").notNull(),
  startsOn: date("starts_on").notNull(),
  endsOn: date("ends_on").notNull(),
  createdAt: created(),
});

export const sections = pgTable(
  "sections",
  {
    id: id(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    kind: sectionKind("kind").notNull(),
    number: integer("number"),
    title: text("title").notNull(),
    position: integer("position").notNull().default(0),
    /** مخفي عن الطلاب مع كل اللي داخله. إخفاء التبويب (head) يخفي الأقسام اللي تحته */
    hidden: boolean("hidden").notNull().default(false),
  },
  (t) => [index("sections_course").on(t.courseId, t.position)],
);

export const folders = pgTable("folders", {
  id: id(),
  sectionId: uuid("section_id")
    .notNull()
    .references(() => sections.id, { onDelete: "cascade" }),
  /** المجلد اللي هو داخله. حذف الرئيسي يطلّع اللي داخله وما يحذفها */
  parentId: uuid("parent_id").references((): AnyPgColumn => folders.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  position: integer("position").notNull().default(0),
  /** مخفي عن الطلاب مع كل اللي داخله */
  hidden: boolean("hidden").notNull().default(false),
});

/** عنوان يفصل بين الدروس («السلايدات»، «ADT»). مكانه من نفس ترتيب الدروس: يطلع قبل أول درس رقمه مثله أو بعده */
export const dividers = pgTable(
  "dividers",
  {
    id: id(),
    sectionId: uuid("section_id")
      .notNull()
      .references(() => sections.id, { onDelete: "cascade" }),
    folderId: uuid("folder_id").references(() => folders.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("dividers_section").on(t.sectionId, t.position)],
);

export const items = pgTable(
  "items",
  {
    id: id(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    sectionId: uuid("section_id")
      .notNull()
      .references(() => sections.id, { onDelete: "cascade" }),
    folderId: uuid("folder_id").references(() => folders.id, { onDelete: "set null" }),
    type: itemType("type").notNull(),
    title: text("title").notNull(),
    status: itemStatus("status").notNull().default("draft"),
    /** مخفي عن الطلاب من لوحة التحكم، بدون ما تتغير حالته */
    hidden: boolean("hidden").notNull().default(false),
    publishOn: date("publish_on"),
    isFree: boolean("is_free").notNull().default(false),
    position: integer("position").notNull().default(0),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    mediaId: uuid("media_id").references(() => mediaAssets.id, { onDelete: "set null" }),
    body: text("body").notNull().default(""),
    code: text("code").notNull().default(""),
    allowDownload: boolean("allow_download").notNull().default(false),
    solutionItemId: uuid("solution_item_id"),
    /** ملفات الحل: مكتوبة = كل اكسرسايز لحاله بهذا الترتيب، فاضية = كلها جنب بعض */
    codeGroups: jsonb("code_groups").$type<string[]>(),
    /** علامة قصيرة (مهم، نادر يجي…) وملاحظة تظهر للطالب مع العنصر */
    badge: text("badge").$type<Badge>(),
    note: text("note").notNull().default(""),
    notifiedAt: at("notified_at"),
    createdAt: created(),
  },
  (t) => [index("items_course").on(t.courseId), index("items_section").on(t.sectionId, t.position)],
);

export const itemFiles = pgTable(
  "item_files",
  {
    id: id(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("item_files_item").on(t.itemId)],
);

export const timestamps = pgTable(
  "timestamps",
  {
    id: id(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    sec: integer("sec").notNull(),
    label: text("label").notNull(),
  },
  (t) => [index("timestamps_item").on(t.itemId, t.sec)],
);

export const javaFiles = pgTable(
  "java_files",
  {
    id: id(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** الاكسرسايزات اللي يطلع فيها. فاضي = مشترك بينها كلها */
    exercises: text("exercises")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    code: text("code").notNull(),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("java_files_item").on(t.itemId, t.position)],
);

export const pastExams = pgTable("past_exams", {
  itemId: uuid("item_id")
    .primaryKey()
    .references(() => items.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  termLabel: text("term_label").notNull().default(""),
  doctor: text("doctor").notNull().default(""),
  /** مكتوبة = اختبار تجريبي بمؤقت، وحله مخفي لين يخلص الطالب */
  minutes: integer("minutes"),
  chapters: integer("chapters")
    .array()
    .notNull()
    .default(sql`'{}'::integer[]`),
  questionsMediaId: uuid("questions_media_id").references(() => mediaAssets.id, { onDelete: "set null" }),
  answersMediaId: uuid("answers_media_id").references(() => mediaAssets.id, { onDelete: "set null" }),
  /** الحل التفاعلي لنفس الاختبار، من البنك */
  bankExamId: uuid("bank_exam_id").references((): AnyPgColumn => bankExams.id, { onDelete: "set null" }),
});

export const examVideos = pgTable("exam_videos", {
  id: id(),
  itemId: uuid("item_id")
    .notNull()
    .references(() => items.id, { onDelete: "cascade" }),
  mediaId: uuid("media_id")
    .notNull()
    .references(() => mediaAssets.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  position: integer("position").notNull().default(0),
});

/* ---------- الاختبارات القصيرة ---------- */
export const quizzes = pgTable("quizzes", {
  itemId: uuid("item_id")
    .primaryKey()
    .references(() => items.id, { onDelete: "cascade" }),
  minutes: integer("minutes").notNull().default(10),
  /** غير مستخدم: ما عاد فيه نجاح ورسوب */
  passPercent: integer("pass_percent").notNull().default(60),
  /** true = سؤال سؤال، false = كل الأسئلة تحت بعض */
  oneByOne: boolean("one_by_one").notNull().default(false),
  /** بمؤقت أو بدون، للاختبار وللتدريب */
  timed: boolean("timed").notNull().default(true),
  /** تدريب تفاعلي: بدون وقت ولا درجة، والجواب ينشاف على طول */
  interactive: boolean("interactive").notNull().default(false),
});

export const questions = pgTable(
  "questions",
  {
    id: id(),
    /** سؤال داخل كويز. فاضي = سؤال في البنك */
    itemId: uuid("item_id").references(() => items.id, { onDelete: "cascade" }),
    /** سؤال في بنك المادة */
    courseId: uuid("course_id").references(() => courses.id, { onDelete: "cascade" }),
    /** نسخة سؤال البنك داخل الكويز: تعديل الأصل يعدّلها */
    bankId: uuid("bank_id").references((): AnyPgColumn => questions.id, { onDelete: "set null" }),
    type: questionType("type").notNull(),
    prompt: text("prompt").notNull(),
    code: text("code").notNull().default(""),
    options: jsonb("options").$type<string[]>().notNull().default([]),
    correctIndex: integer("correct_index").notNull().default(0),
    errorLine: integer("error_line").notNull().default(0),
    accepted: jsonb("accepted").$type<string[]>().notNull().default([]),
    caseSensitive: boolean("case_sensitive").notNull().default(true),
    explanation: text("explanation").notNull().default(""),
    /** يطلع لما يغلط في التدريب التفاعلي */
    hint: text("hint").notNull().default(""),
    points: integer("points").notNull().default(1),
    /** سؤال الكود: الطالب يكتب، أو يرفع ملفات .java، أو الاثنين. المدرس يصححه بنفسه */
    answerMode: text("answer_mode").$type<"text" | "file" | "both">().notNull().default("both"),
    /** ورقة السؤال PDF بدل كتابته */
    fileMediaId: uuid("file_media_id").references(() => mediaAssets.id, { onDelete: "set null" }),
    /** غير مستخدم: صار السؤال يربط بأكثر من درس */
    lessonItemId: uuid("lesson_item_id").references(() => items.id, { onDelete: "set null" }),
    /** الدروس اللي تشرح الفكرة */
    lessonIds: jsonb("lesson_ids").$type<string[]>().notNull().default([]),
    position: integer("position").notNull().default(0),
    /** tf: صح أو خطأ، scn: سيناريو، فاضي: شكل النوع نفسه */
    look: text("look").$type<"" | "tf" | "scn">().notNull().default(""),
    /** الصور، وأكثر من خطأ أو إجابة، وتجربة الكود على Java */
    x: jsonb("x").$type<QExtra>().notNull().default({}),
    /* للبنك بس */
    chapter: integer("chapter"),
    level: text("level").$type<Level>().notNull().default("mid"),
    /** صعوبته على الطالب، غير أهميته */
    diff: text("diff").$type<Diff>().notNull().default("mid"),
    /** من وين السؤال: Final Exam 2021 */
    sources: jsonb("sources").$type<string[]>().notNull().default([]),
    inFinal: boolean("in_final").notNull().default(false),
    /** ظاهر للطلاب */
    live: boolean("live").notNull().default(true),
    /** رقم السؤال في الملف اللي انرفع منه، عشان ما يتكرر */
    ref: text("ref"),
    createdAt: created(),
    deletedAt: at("deleted_at"),
  },
  (t) => [
    index("questions_item").on(t.itemId, t.position),
    index("questions_bank").on(t.courseId, t.chapter),
    index("questions_copy").on(t.bankId),
    uniqueIndex("questions_ref").on(t.courseId, t.ref),
  ],
);

/** صور الأسئلة. المتصفح يصغرها قبل الرفع */
export const pics = pgTable("pics", {
  id: id(),
  mime: text("mime").notNull(),
  bytes: bytea("bytes").notNull(),
  createdAt: created(),
});

/* ---------- بنك الأسئلة ---------- */
/** اختبار كامل من البنك: فاينل سابق أو تجريبي. qs = [السؤال، درجته] */
export type BankSec = { t: string; qs: [string, number][] };
export const bankExams = pgTable(
  "bank_exams",
  {
    id: id(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    kind: text("kind").$type<"mock" | "past">().notNull().default("mock"),
    /** Quiz أو Midterm أو Final...، للخانة اللي يطلع فيها إذا ما ارتبط بحزمة */
    examKind: text("exam_kind").notNull().default("Final"),
    minutes: integer("minutes").notNull().default(120),
    secs: jsonb("secs").$type<BankSec[]>().notNull().default([]),
    live: boolean("live").notNull().default(false),
    isFree: boolean("is_free").notNull().default(false),
    position: integer("position").notNull().default(0),
    ref: text("ref"),
    createdAt: created(),
  },
  (t) => [index("bank_exams_course").on(t.courseId, t.position)],
);
/** محاولة الطالب. qs = [السؤال، درجته، القسم]، والإجابات والتصحيح بنفس ترتيبها */
export const bankRuns = pgTable(
  "bank_runs",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    /** ch:3 أو exam:<id> أو mix أو scn أو bad */
    key: text("key").notNull(),
    title: text("title").notNull(),
    secs: jsonb("secs").$type<string[]>().notNull().default([]),
    qs: jsonb("qs").$type<[string, number, number][]>().notNull(),
    ans: jsonb("ans").$type<Record<string, AnswerValue>>().notNull().default({}),
    marks: jsonb("marks").$type<Record<string, Marks>>().notNull().default({}),
    at: integer("at").notNull().default(0),
    /** بالثواني، فاضي = بدون وقت */
    limitSec: integer("limit_sec"),
    score: real("score").notNull().default(0),
    total: real("total").notNull().default(0),
    startedAt: at("started_at").notNull().defaultNow(),
    doneAt: at("done_at"),
  },
  (t) => [index("bank_runs_user").on(t.userId, t.courseId, t.startedAt)],
);
/** آخر حالة لكل سؤال عند كل طالب: للأخطاء، ولتقديم اللي ما مرّ عليه */
export const bankStats = pgTable(
  "bank_stats",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    seen: integer("seen").notNull().default(0),
    /** مجموع نتائجه من 0 إلى 1، لنسبة الصح */
    sum: real("sum").notNull().default(0),
    ok: boolean("ok").notNull().default(false),
    lastAt: at("last_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.questionId] }), index("bank_stats_question").on(t.questionId)],
);

/** أسئلة حفظها الطالب عشان يرجع لها */
export const bankSaves = pgTable(
  "bank_saves",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.questionId] })],
);

/** n: كم مرة غلط، d: كيف انتهى السؤال (حله، شاف الحل، قارن حله) */
export type DrillState = Record<string, { n: number; d?: "ok" | "shown" | "self" }>;
export const drills = pgTable(
  "drills",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    state: jsonb("state").$type<DrillState>().notNull().default({}),
    finishedAt: at("finished_at"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId] })],
);

export type CodeAnswer = { src: string; files: { name: string; code: string }[] };
export type AnswerValue =
  | number
  | string
  | { line: number; fix: string }
  | { blanks: string[] }
  | { picks: number[] }
  | { lines: number[]; fixes: Record<string, string> }
  | CodeAnswer
  | null;

export const attempts = pgTable(
  "attempts",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    questionIds: jsonb("question_ids").$type<string[]>().notNull(),
    draft: jsonb("draft").$type<Record<string, AnswerValue>>().notNull().default({}),
    startedAt: at("started_at").notNull().defaultNow(),
    endsAt: at("ends_at").notNull(),
    submittedAt: at("submitted_at"),
    auto: boolean("auto").notNull().default(false),
    score: integer("score").notNull().default(0),
    total: integer("total").notNull().default(0),
    /** كم سؤال ينتظر تصحيح المدرس */
    pending: integer("pending").notNull().default(0),
    /** غير مستخدم */
    passed: boolean("passed").notNull().default(false),
  },
  (t) => [
    index("attempts_user_item").on(t.userId, t.itemId),
    uniqueIndex("attempts_one_open")
      .on(t.userId, t.itemId)
      .where(sql`submitted_at is null`),
  ],
);

export const answers = pgTable(
  "answers",
  {
    attemptId: uuid("attempt_id")
      .notNull()
      .references(() => attempts.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    value: jsonb("value").$type<AnswerValue>(),
    correct: boolean("correct").notNull(),
    points: integer("points").notNull().default(0),
    /** ينتظر تصحيح المدرس */
    pending: boolean("pending").notNull().default(false),
    /** تصحيح Java التلقائي، والمدرس يقدر يعدله */
    auto: jsonb("auto").$type<Marks>(),
    feedback: text("feedback").notNull().default(""),
  },
  (t) => [primaryKey({ columns: [t.attemptId, t.questionId] })],
);

export const pendingReviews = pgTable(
  "pending_reviews",
  {
    id: id(),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    attemptId: uuid("attempt_id").references(() => attempts.id, { onDelete: "cascade" }), // فاضي إذا الإجابة من صفحة أخطائي
    value: jsonb("value").$type<AnswerValue>().notNull(),
    status: text("status").$type<"pending" | "accepted" | "rejected">().notNull().default("pending"),
    createdAt: created(),
    reviewedAt: at("reviewed_at"),
    seenAt: at("seen_at"),
  },
  (t) => [index("pending_status").on(t.status)],
);

export const mistakes = pgTable(
  "mistakes",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    count: integer("count").notNull().default(1),
    lastAt: at("last_at").notNull().defaultNow(),
    resolvedAt: at("resolved_at"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.questionId] })],
);

/* ---------- الشراء ---------- */
/** المسوّقون: كل كوبون ممكن ينربط بمسوّق، وتنحسب مبيعاته وعمولته */
export const marketers = pgTable("marketers", {
  id: id(),
  name: text("name").notNull(),
  contact: text("contact").notNull().default(""),
  /** نسبة العمولة من المدفوع، 0 = بدون */
  rate: integer("rate").notNull().default(0),
  note: text("note").notNull().default(""),
  active: boolean("active").notNull().default(true),
  createdAt: created(),
});

export const coupons = pgTable("coupons", {
  id: id(),
  code: text("code").notNull().unique(),
  type: text("type").$type<"pct" | "amt">().notNull(),
  value: integer("value").notNull(), // نسبة مئوية أو هللات
  expiresOn: date("expires_on").notNull(),
  maxUses: integer("max_uses").notNull(),
  /** المواد اللي ينطبق عليها. فاضي = كل المواد */
  courseIds: jsonb("course_ids").$type<string[]>().notNull().default([]),
  /** غير مستخدم: صار المسوّق من جدول المسوّقين */
  marketer: text("marketer").notNull().default(""),
  marketerId: uuid("marketer_id").references((): AnyPgColumn => marketers.id, { onDelete: "set null" }),
  active: boolean("active").notNull().default(true),
  createdAt: created(),
});

/** اشتراك مجموعة: كل واحد يدفع السعر المخفض لنفسه، والمادة تنفتح للكل لما يكتمل عدد اللي دفعوا أو يفعّلها المدير */
export const groups = pgTable(
  "groups",
  {
    id: id(),
    code: text("code").notNull().unique(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id),
    termId: uuid("term_id")
      .notNull()
      .references(() => terms.id),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id),
    price: integer("price").notNull(),
    min: integer("min").notNull(),
    activatedAt: at("activated_at"),
    /** بعد هذا الوقت ما ينضم أحد جديد */
    closedAt: at("closed_at"),
    /** اسم وملاحظة يكتبها أحمد عشان يميز الرابط. الطالب ما يشوفها */
    title: text("title").notNull().default(""),
    note: text("note").notNull().default(""),
    createdAt: created(),
    updatedAt: at("updated_at"),
  },
  (t) => [index("groups_owner").on(t.ownerId)],
);

export const orders = pgTable(
  "orders",
  {
    id: id(),
    number: serial("number").notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id),
    termId: uuid("term_id")
      .notNull()
      .references(() => terms.id),
    couponId: uuid("coupon_id").references(() => coupons.id),
    groupId: uuid("group_id").references(() => groups.id),
    price: integer("price").notNull(),
    discount: integer("discount").notNull().default(0),
    total: integer("total").notNull(),
    status: orderStatus("status").notNull().default("pending"),
    provider: text("provider").notNull(),
    providerRef: text("provider_ref"),
    paymentRef: text("payment_ref"),
    method: text("method").notNull().default(""),
    createdAt: created(),
    paidAt: at("paid_at"),
  },
  (t) => [
    index("orders_user").on(t.userId),
    index("orders_status").on(t.status, t.paidAt),
    index("orders_group").on(t.groupId),
    index("orders_course").on(t.courseId),
    index("orders_coupon").on(t.couponId),
    index("orders_provider_ref").on(t.providerRef),
    index("orders_payment_ref").on(t.paymentRef),
  ],
);

export const paymentEvents = pgTable(
  "payment_events",
  {
    id: serial("id").primaryKey(),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    type: text("type").notNull(),
    orderId: uuid("order_id"),
    createdAt: created(),
  },
  (t) => [uniqueIndex("payment_events_unique").on(t.provider, t.eventId)],
);

export const refunds = pgTable("refunds", {
  id: id(),
  orderId: uuid("order_id")
    .notNull()
    .unique()
    .references(() => orders.id),
  amount: integer("amount").notNull(),
  reason: text("reason").notNull(),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: created(),
});

export const enrollments = pgTable(
  "enrollments",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    source: text("source").$type<"order" | "grant">().notNull(),
    orderId: uuid("order_id").references(() => orders.id),
    expiresOn: date("expires_on").notNull(), // آخر يوم شامل
    revokedAt: at("revoked_at"),
    remindedAt: at("reminded_at"),
    createdAt: created(),
  },
  (t) => [
    uniqueIndex("enrollments_user_course").on(t.userId, t.courseId),
    index("enrollments_course").on(t.courseId),
    index("enrollments_order").on(t.orderId),
  ],
);

/* ---------- نشاط الطالب ---------- */
export const progress = pgTable(
  "progress",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    positionSec: integer("position_sec").notNull().default(0),
    completedAt: at("completed_at"),
    openedAt: at("opened_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.itemId] }),
    index("progress_recent").on(t.userId, t.openedAt),
    index("progress_item").on(t.itemId),
  ],
);

export const favorites = pgTable(
  "favorites",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId] })],
);

/** تقدم الطالب داخل الصفحات التفاعلية (HTML): محتوى localStorage للملف، نص JSON */
export const htmlStates = pgTable(
  "html_states",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    data: text("data").notNull(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId] })],
);

export const notes = pgTable(
  "notes",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    sec: integer("sec").notNull(),
    text: text("text").notNull(),
    createdAt: created(),
  },
  (t) => [index("notes_user").on(t.userId, t.itemId)],
);

/** مشاهدات مجمّعة: صف لكل (طالب، درس، يوم) */
export const watchDays = pgTable(
  "watch_days",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    seconds: integer("seconds").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId, t.day] }), index("watch_days_day").on(t.day)],
);

/** إعادات مجهولة الهوية: عدّاد لكل مقطع 10 ثوانٍ بدون أي ربط بالطالب */
export const replayEvents = pgTable(
  "replay_events",
  {
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    bucket: integer("bucket").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.bucket] })],
);

/* ---------- الاستبيان والإعلانات والخطط ---------- */
export const surveyQuestions = pgTable("survey_questions", {
  id: id(),
  courseId: uuid("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  type: text("type").$type<"rating" | "choice" | "text">().notNull(),
  prompt: text("prompt").notNull(),
  options: jsonb("options").$type<string[]>().notNull().default([]),
  position: integer("position").notNull().default(0),
  deletedAt: at("deleted_at"),
});

export const surveyResponses = pgTable(
  "survey_responses",
  {
    id: id(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    answers: jsonb("answers").$type<Record<string, string>>().notNull(),
    createdAt: created(),
  },
  (t) => [uniqueIndex("survey_once").on(t.courseId, t.userId)],
);

export const announcements = pgTable("announcements", {
  id: id(),
  courseId: uuid("course_id").references(() => courses.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: text("body").notNull(),
  pinned: boolean("pinned").notNull().default(false),
  membersOnly: boolean("members_only").notNull().default(false),
  createdAt: created(),
});

/** أسئلة الطلاب على الدروس: ما يظهر منها للطلاب إلا اللي ينشره المدرس، وبدون اسم السائل */
export const lessonQuestions = pgTable(
  "lesson_questions",
  {
    id: id(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    sec: integer("sec"),
    body: text("body").notNull(),
    answer: text("answer").notNull().default(""),
    status: text("status").$type<"new" | "published" | "archived">().notNull().default("new"),
    seenAt: at("seen_at"),
    createdAt: created(),
  },
  (t) => [
    index("lesson_questions_item").on(t.itemId, t.status),
    index("lesson_questions_status").on(t.status, t.createdAt),
  ],
);

/** pri: 1 أساسي حتى ليلة الاختبار، 2 مهم، 3 إذا فيه وقت. فاضي = ما تحدد */
export type PlanStep = {
  title: string;
  text: string;
  itemIds: string[];
  pri?: 1 | 2 | 3;
  /** نوعها (STEP_KINDS). الخطوات القديمة بدونه */
  kind?: StepKind;
  /** مفتاحها الثابت. القديمة مفتاحها عنوانها */
  k?: string;
  /** كم تاخذ بالدقايق، إذا كتبها أحمد */
  min?: number;
  /** أسئلة من البنك: التشابتر، وكم سؤال، ومن وين */
  bank?: { ch: number; n: number; from: "all" | "top" | "final" };
};
export type StepKind = "chapter" | "lessons" | "lab" | "quiz" | "bank" | "review" | "task" | "head";
export const studyPlans = pgTable("study_plans", {
  id: id(),
  courseId: uuid("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  /** خطة ثابتة لقسم اختبار (Midterm مثلًا) تظهر أعلى القسم */
  sectionId: uuid("section_id")
    .unique()
    .references(() => sections.id, { onDelete: "cascade" }),
  body: text("body").notNull().default(""),
  itemIds: jsonb("item_ids").$type<string[]>().notNull().default([]),
  /** خطوات الخطة: كل خطوة لها عنوان وشرح ودروس */
  steps: jsonb("steps").$type<PlanStep[]>().notNull().default([]),
  createdAt: created(),
  /** مخفية عن الطلاب */
  hidden: boolean("hidden").notNull().default(false),
  /** بالترتيب: كل خطوة تنفتح بعد ما يأشر على اللي قبلها */
  ordered: boolean("ordered").notNull().default(false),
});

/** خطوات الخطة اللي أشّر عليها الطالب */
export const planTicks = pgTable(
  "plan_ticks",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => studyPlans.id, { onDelete: "cascade" }),
    step: text("step").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.planId, t.step] })],
);
export const examDates = pgTable("exam_dates", {
  id: id(),
  courseId: uuid("course_id")
    .notNull()
    .references(() => courses.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  day: date("day").notNull(),
  /** وقت البداية HH:MM. فاضي = طول اليوم */
  time: text("time"),
  planId: uuid("plan_id").references(() => studyPlans.id, { onDelete: "set null" }),
});

export const testimonials = pgTable("testimonials", {
  id: id(),
  name: text("name").notNull().default(""),
  text: text("text").notNull(),
  createdAt: created(),
});

/* ---------- الإشعارات والسجل والإعدادات ---------- */
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<"content" | "ann" | "expiry" | "reply" | "answer" | "refund">().notNull(),
    text: text("text").notNull(),
    link: text("link").notNull().default("/my"),
    readAt: at("read_at"),
    createdAt: created(),
  },
  (t) => [index("notifications_user").on(t.userId, t.createdAt)],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    endpoint: text("endpoint").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: created(),
  },
  (t) => [index("push_user").on(t.userId)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: serial("id").primaryKey(),
    actorId: uuid("actor_id"),
    actorName: text("actor_name").notNull(),
    action: text("action").notNull(),
    target: text("target").notNull().default(""),
    createdAt: created(),
  },
  (t) => [index("audit_created").on(t.createdAt)],
);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

/* ---------- التراجع: كل عملية في لوحة التحكم نحفظ معها الصفوف قبل التغيير وبعده (مشغّلات في 0008) ---------- */
export const undoOps = pgTable(
  "undo_ops",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    createdAt: created(),
    undoneAt: at("undone_at"),
  },
  (t) => [index("undo_ops_user").on(t.userId, t.createdAt)],
);
export const undoRows = pgTable(
  "undo_rows",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    op: uuid("op").notNull(),
    tbl: text("tbl").notNull(),
    kind: text("kind").notNull(),
    old: jsonb("old"),
    new: jsonb("new"),
    createdAt: created(),
  },
  (t) => [index("undo_rows_op").on(t.op)],
);

/** «نبّهني إذا نزلت»: جوال أو بريد ينتظر أول درس في المادة */
export const waitlist = pgTable(
  "waitlist",
  {
    id: id(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    via: text("via").$type<"phone" | "email">().notNull(),
    contact: text("contact").notNull(),
    createdAt: created(),
    /** وصله إشعار داخل الموقع (إذا كان مسجّل) */ toldAt: at("told_at"),
    /** انرسلت له رسالة أو بريد فعلًا */ sentAt: at("sent_at"),
    tries: integer("tries").notNull().default(0),
  },
  (t) => [uniqueIndex("waitlist_once").on(t.courseId, t.contact)],
);
/** رسائل صفحة «تواصل» */
export const contactMessages = pgTable(
  "contact_messages",
  {
    id: id(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    topic: text("topic").notNull(),
    name: text("name").notNull().default(""),
    reply: text("reply").notNull(),
    body: text("body").notNull(),
    createdAt: created(),
    doneAt: at("done_at"),
  },
  (t) => [index("contact_messages_open").on(t.doneAt, t.createdAt)],
);

/* ---------- الإخفاء ---------- */
/** مخفي فعليًا: هو نفسه، أو مجلده، أو قسمه، أو تبويبه. دوال في قاعدة البيانات (0023) عشان يكون الشرط واحد في كل مكان */
export const itemOff = (id: AnyPgColumn = items.id) => sql<boolean>`item_off(${id})`;
export const sectionOff = (id: AnyPgColumn = sections.id) => sql<boolean>`section_off(${id})`;
