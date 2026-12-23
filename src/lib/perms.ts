/** صفحات لوحة التحكم. adminOnly = للمدير فقط وما تنعطى للمساعد */
export const ADMIN_PAGES = [
  { key: "home", label: "الرئيسية", icon: "home" },
  { key: "content", label: "المحتوى", icon: "layers" },
  { key: "media", label: "مكتبة الوسائط", icon: "media" },
  { key: "bulk", label: "رفع جماعي", icon: "upload" },
  { key: "quizzes", label: "الاختبارات القصيرة", icon: "quiz" },
  { key: "announcements", label: "الإعلانات", icon: "mega" },
  { key: "plans", label: "خطط المذاكرة", icon: "list" },
  { key: "answers", label: "إجابات للمراجعة", icon: "check" },
  { key: "questions", label: "أسئلة الطلاب", icon: "note" },
  { key: "surveys", label: "الاستبيانات", icon: "survey" },
  { key: "replays", label: "أكثر المقاطع إعادة", icon: "repeat" },
  { key: "students", label: "الطلاب", icon: "users" },
  { key: "terms", label: "الفصول الدراسية", icon: "cal" },
  { key: "groups", label: "المجموعات", icon: "users", adminOnly: true },
  { key: "coupons", label: "الكوبونات", icon: "tag", adminOnly: true },
  { key: "sales", label: "المبيعات والتقارير", icon: "chart", adminOnly: true },
  { key: "refunds", label: "الاستردادات", icon: "undo", adminOnly: true },
  { key: "assistants", label: "المساعدون", icon: "shield", adminOnly: true },
  { key: "log", label: "سجل العمليات", icon: "clock" },
  { key: "settings", label: "إعدادات الموقع", icon: "edit", adminOnly: true },
] as const;
export type Perm = (typeof ADMIN_PAGES)[number]["key"];
export const ASSIGNABLE = ADMIN_PAGES.filter((p) => !("adminOnly" in p) && p.key !== "home");
export const DEFAULT_PERMS: Perm[] = ["content", "media", "bulk", "quizzes", "announcements", "plans", "answers", "questions", "surveys", "replays", "students"];

export function can(u: { role: string; perms: string[] } | null, perm: Perm) {
  if (!u) return false;
  if (u.role === "admin") return true;
  if (u.role !== "assistant") return false;
  if (perm === "home") return true;
  return ASSIGNABLE.some((p) => p.key === perm) && u.perms.includes(perm);
}
