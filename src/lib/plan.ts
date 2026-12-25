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
/** رقم التشابتر المذكور في عنوان الخطوة: يوديه للتشابتر نفسه */
export const chapterIn = (title: string) => {
  const m = /(?:chapter|تشابتر|شابتر|ch)\s*([0-9٠-٩]+)/i.exec(title);
  return m ? +m[1].replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))) : null;
};
/** مفتاح ثابت للخطوة حتى لو تغيّر ترتيبها */
export const stepKey = (s: PlanStep, i: number) => (s.title.trim() || `#${i}`).slice(0, 120);
