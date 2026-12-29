/** علامة يحطها المدرس على العنصر، بنفس كلامه في القناة */
export const BADGES = {
  must: { label: "مهم جدًا", cls: "pri" },
  updated: { label: "محدّث", cls: "ok" },
  optional: { label: "اختياري", cls: "" },
  rare: { label: "نادر يجي", cls: "warn" },
  skip: { label: "تقدر تسكبه", cls: "" },
  bridge: { label: "لطلاب التجسير", cls: "warn" },
} as const;
export type Badge = keyof typeof BADGES;
export const BADGE_KEYS = Object.keys(BADGES) as [Badge, ...Badge[]];
export const EXAM_KINDS = ["Quiz", "Lab Exam 1", "Midterm", "Lab Exam 2", "Makeup Lab", "Final"] as const;
export const EXAM_FOLDERS = ["التجميعات", "اختبارات سابقة", "اختبارات تجريبية"];
export const DRILL = "تدريب تفاعلي";
export const QTYPE = {
  mcq: "اختيار من متعدد",
  output: "توقّع المخرج",
  error: "صحّح الخطأ",
  complete: "أكمل الكود",
  code: "اكتب الكود",
  essay: "سؤال مقالي",
  multi: "أكثر من إجابة صحيحة",
} as const;
export type QType = keyof typeof QTYPE;
/** الشكل اللي يشوفه الطالب: النوع، ومعه صح أو خطأ والسيناريو (كلها اختيار من متعدد) */
export const QKIND = {
  mcq: QTYPE.mcq,
  multi: QTYPE.multi,
  tf: "صح أو خطأ",
  scn: "سيناريو",
  output: QTYPE.output,
  error: QTYPE.error,
  complete: QTYPE.complete,
  code: QTYPE.code,
  essay: QTYPE.essay,
} as const;
export type QKind = keyof typeof QKIND;
export const QKINDS = Object.keys(QKIND) as [QKind, ...QKind[]];
export const kindOf = (q: { type: QType; look?: "" | "tf" | "scn" }): QKind =>
  q.type === "mcq" && q.look ? q.look : q.type;
/** أهمية السؤال في البنك */
export const LEVELS = {
  top: { label: "مهم جدًا", cls: "pri" },
  mid: { label: "مهم", cls: "" },
  low: { label: "أقل أهمية", cls: "warn" },
} as const;
export type Level = keyof typeof LEVELS;
export const LEVEL_KEYS = Object.keys(LEVELS) as [Level, ...Level[]];
/** صعوبة السؤال على الطالب */
export const DIFFS = {
  easy: { label: "سهل", cls: "ok" },
  mid: { label: "متوسط", cls: "" },
  hard: { label: "صعب", cls: "bad" },
} as const;
export type Diff = keyof typeof DIFFS;
export const DIFF_KEYS = Object.keys(DIFFS) as [Diff, ...Diff[]];
/** وش ينحط في الخطة. icon من icons.ts */
export const STEP_KINDS = {
  chapter: { label: "تشابتر كامل", st: "", icon: "layers", d: "كل دروسه مع نسبة إنجاز الطالب" },
  lessons: { label: "مقاطع ودروس تختارها", st: "شرح", icon: "video", d: "مقطع واحد أو أكثر من أي تشابتر" },
  lab: { label: "لاب", st: "لاب", icon: "code", d: "أسئلة اللاب أو حله أو الاثنين" },
  quiz: { label: "كويز أو اختبار", st: "اختبار", icon: "quiz", d: "اختبار قصير أو اختبار سابق" },
  bank: { label: "أسئلة من البنك", st: "أسئلة", icon: "exam", d: "تحدد التشابتر وكم سؤال" },
  review: { label: "جلسة مراجعة", st: "مراجعة", icon: "repeat", d: "أخطاؤه وملاحظاته قبل ما يكمل" },
  task: { label: "مهمة تكتبها", st: "مهمة", icon: "check", d: "أي شي: لخّص، حل ورقة، ارتاح" },
  head: { label: "عنوان يجمع اللي تحته", st: "", icon: "cal", d: "مثل: اليوم الأول" },
} as const;
/** أولوية الخطوة في خطط الوقت القصير */
export const PRI = { 1: "أساسي", 2: "مهم", 3: "إذا فيه وقت" } as const;
/** مكان الفراغ داخل كود سؤال «أكمل الكود» */
export const BLANK = "____";
export const blanksOf = (code: string) => code.split(BLANK).length - 1;

/** لون الدرجة. ألوان بس، بدون ناجح أو راسب */
export const gradeTone = (score: number, total: number) => {
  const p = total ? (score / total) * 100 : 0;
  return p >= 90 ? "g1" : p >= 75 ? "g2" : p >= 60 ? "g3" : "g4";
};

export const ANSWER_MODE = {
  both: "يكتب الكود أو يرفع ملف",
  text: "يكتب الكود فقط",
  file: "يرفع ملف فقط",
} as const;
/** «Chapter 3 ( Part 2 ) | Loops» تطلع داخل التشابتر «2- Loops». العنوان المحفوظ ما يتغير */
const CH = /^\s*(chapter\s*\d+)\s*(?:\(\s*part\s*(\d+)\s*\)\s*)?\|\s*(\S.*)$/i;
export const shortTitle = (t: string) => {
  const m = CH.exec(t);
  return !m ? t : m[2] ? `${m[2]}- ${m[3]}` : m[3];
};
/** برا التشابتر: العنوان بدون رقم الجزء، والتشابتر لحاله */
export const splitTitle = (t: string) => {
  const m = CH.exec(t);
  return m ? { title: m[3], chapter: m[1] } : { title: t, chapter: "" };
};

export const HERO = {
  title: "تعلّم البرمجة\nخطوة بخطوة",
  text: "نفهم الفكرة على كود، وتتدرب عليها، ثم نحل اللابات وأسئلة الاختبارات السابقة.",
};
/** عنوان مقترح من اسم الملف: CH2_P1.mp4 تصير CH2 P1 */
export const fileTitle = (name: string) =>
  name
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim() || name;
