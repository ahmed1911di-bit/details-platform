import type { PlanStep } from "@/db/schema";
/** خطة المذاكرة: مقدمة ثم خطوات. الخطط القديمة نص واحد: السطر المنتهي بنقطتين يصير عنوان خطوة */
export function planOf(p: { body: string; steps: PlanStep[]; itemIds: string[] }): {
  intro: string;
  steps: PlanStep[];
} {
  if (p.steps.length) return { intro: p.body, steps: p.steps };
  const steps: PlanStep[] = [],
    intro: string[] = [];
  let out = intro;
  const flush = () => {
    if (steps.length) steps[steps.length - 1].text = out.join("\n").trim();
  };
  for (const l of p.body.split("\n")) {
    const s = l.trim();
    if (s.length < 70 && /:-?$/.test(s)) {
      flush();
      steps.push({ title: s.replace(/\s*:-?$/, ""), text: "", itemIds: [] });
      out = [];
    } else out.push(l);
  }
  flush();
  if (p.itemIds.length) steps.push({ title: steps.length ? "دروس الخطة" : "", text: "", itemIds: p.itemIds });
  return { intro: intro.join("\n").trim(), steps };
}
const NTH = [
  "الأول",
  "الثاني",
  "الثالث",
  "الرابع",
  "الخامس",
  "السادس",
  "السابع",
  "الثامن",
  "التاسع",
  "العاشر",
];
/** رقم التشابتر المذكور في عنوان الخطوة، رقمًا أو كتابة: يوديه للتشابتر نفسه */
export const chapterIn = (title: string) => {
  const m = /(?:chapter|تشابتر|شابتر|ch)\s*([0-9٠-٩]+)/i.exec(title);
  if (m) return +m[1].replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const w = /(?:تشابتر|شابتر)\s+([\u0600-\u06ff]+)/.exec(title),
    k = w ? NTH.findIndex((x) => x.replace("أ", "ا") === w[1].replace("أ", "ا")) : -1;
  return k < 0 ? null : k + 1;
};
/** خطوة تطلع من نفسها لتشابتر داخل في الاختبار، إذا الخطة مكتوبة كنص بدون خطوات */
export const autoKey = (n: number) => `~ch${n}`;
export const isAuto = (k: string) => /^~ch\d{1,2}$/.test(k);
/** عنوان يجمع اللي تحته، مو خطوة */
export const isHead = (s: PlanStep) =>
  s.kind ? s.kind === "head" : !s.text && !s.itemIds.length && !s.bank && chapterIn(s.title) === null;
/** مفتاح ثابت للخطوة حتى لو تغيّر ترتيبها */
export const stepKey = (s: PlanStep, i: number) =>
  s.k ? `=${s.k}` : (s.title.trim() || `#${i}`).slice(0, 120);

/* ---------- الخطة حسب الوقت اللي باقي ---------- */
export type Way = "all" | "w" | "d3" | "n";
export const WAYS: [Way, string][] = [
  ["all", "الخطة كاملة"],
  ["w", "أسبوع"],
  ["d3", "3 أيام"],
  ["n", "ليلة الاختبار"],
];
/** الأقرب للي باقي على الاختبار. ما فيه موعد = الخطة كاملة */
export const wayFor = (left: number | null): Way =>
  left === null || left > 10 ? "all" : left <= 1 ? "n" : left <= 3 ? "d3" : "w";
const span = (a: number, b: number) =>
  a === b ? `اليوم ${a}` : b === a + 1 ? `اليوم ${a} و${b}` : `الأيام ${a} إلى ${b}`;
/**
 * يوزع الخطوات على الأيام، وآخر يوم مراجعة. pri من أحمد: ليلة الاختبار الأساسي بس، و3 أيام بدون «إذا فيه وقت».
 * إذا ما حدد أولوية: ما نشيل شي، وليلة الاختبار تبدأ باللي عليه أسئلة أكثر.
 */
export function arrange<T extends { pri?: 1 | 2 | 3; weight: number }>(
  steps: T[],
  way: Exclude<Way, "all">,
  left: number | null,
): { groups: { title: string; steps: T[] }[]; review: string; skip: T[] } {
  const set = steps.some((s) => s.pri),
    max = way === "n" ? 1 : way === "d3" ? 2 : 3;
  let keep = set ? steps.filter((s) => (s.pri ?? 2) <= max) : steps;
  if (!keep.length) keep = steps;
  const skip = steps.filter((s) => !keep.includes(s));
  if (way === "n")
    return {
      groups: [{ title: "الليلة", steps: set ? keep : [...keep].sort((a, b) => b.weight - a.weight) }],
      review: "قبل ما تنام",
      skip,
    };
  const days = way === "d3" ? 3 : left !== null && left >= 4 && left <= 7 ? left : 7,
    study = days - 1,
    n = Math.min(study, keep.length),
    cut = (k: number, of: number) => Math.round((k * of) / n);
  return {
    groups: Array.from({ length: n }, (_, k) => ({
      title: span(cut(k, study) + 1, cut(k + 1, study)),
      steps: keep.slice(cut(k, keep.length), cut(k + 1, keep.length)),
    })),
    review: `اليوم ${days}: المراجعة`,
    skip,
  };
}

/** آخر فترة اختارها في هذي الخطة: كوكي، عشان تنفتح الصفحة عليها من أول لحظة وما تتبدل قدامه */
export const WAY = "plan-way";
