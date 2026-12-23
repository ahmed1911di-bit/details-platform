/** علامة يحطها المدرس على العنصر، بنفس كلامه في القناة */
export const BADGES = {
  must: { label: "مهم جدًا", cls: "pri" }, updated: { label: "محدّث", cls: "ok" }, optional: { label: "اختياري", cls: "" },
  rare: { label: "نادر يجي", cls: "warn" }, skip: { label: "تقدر تسكبه", cls: "" }, bridge: { label: "لطلاب التجسير", cls: "warn" },
} as const;
export type Badge = keyof typeof BADGES;
export const BADGE_KEYS = Object.keys(BADGES) as [Badge, ...Badge[]];
export const EXAM_KINDS = ["Quiz", "Lab Exam 1", "Midterm", "Lab Exam 2", "Makeup Lab", "Final"] as const;
export const EXAM_FOLDERS = ["التجميعات", "اختبارات سابقة", "اختبارات تجريبية"];
export const QTYPE = { mcq: "اختيار من متعدد", output: "توقّع المخرج", error: "صحّح الخطأ", complete: "أكمل الكود" } as const;
/** مكان الفراغ داخل كود سؤال «أكمل الكود» */
export const BLANK = "____";
export const blanksOf = (code: string) => code.split(BLANK).length - 1;
