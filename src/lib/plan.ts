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
/** علامة على درس لحاله داخل الخطة */
export const itemKey = (id: string) => `i:${id}`;
