import { cache } from "react";
import { examCards, planById, type Section, type Tree } from "./content";
import { daysUntil } from "./fmt";
import { chapterIn, isHead, planOf } from "./plan";

/**
 * التشابترز الداخلة في خطة قسم، من الاختبارات السابقة لنفس القسم: اللي جاء في نص الاختبارات أو أكثر.
 * وإذا ما تحدد لأي اختبار (الفاينل) فكلها داخلة.
 */
export async function chaptersOf(sectionId: string | null, t: Tree): Promise<Section[]> {
  const sec = t.sections.find((s) => s.id === sectionId);
  if (!sec) return [];
  const cards = (await examCards(t.course.id)).filter((e) => sec.items.some((i) => i.id === e.itemId)),
    count = new Map<number, number>();
  cards.forEach((e) => e.chapters.forEach((n) => count.set(n, (count.get(n) ?? 0) + 1)));
  const known = cards.filter((e) => e.chapters.length).length,
    l = t.sections.filter(
      (s) =>
        s.kind === "chapter" &&
        s.number !== null &&
        s.items.length > 0 &&
        (known ? (count.get(s.number) ?? 0) * 2 >= known : true),
    );
  return l.length > 2 ? l : [];
}
/** soon: دروس داخلة في الخطة وما نزلت للحين */
export type Pace = { left: number; soon: number; perDay: number };
/** كم درس باقي من خطة الاختبار، وكم يحتاج باليوم عشان يخلصها قبله. بدون خطة مربوطة ما نقدر نعرف وش الداخل، فما نقول شي */
export const paceOf = cache(
  async (planId: string | null, day: string, t: Tree, done: Set<string>): Promise<Pace | null> => {
    const x = planId ? await planById(planId) : null;
    if (!x) return null;
    const { steps } = planOf(x.p),
      ids = new Set([...x.p.itemIds, ...steps.flatMap((s) => s.itemIds)]),
      add = (s?: Section) => s?.items.forEach((i) => ids.add(i.id)),
      // العنوان بس يجمع اللي تحته، والخطوة اللي حدد أحمد دروسها ما نزيد عليها
      named = steps
        .filter((s) => !isHead(s) && !s.itemIds.length)
        .map((s) => chapterIn(s.title))
        .filter((n) => n !== null);
    named.forEach((n) => add(t.sections.find((s) => s.kind === "chapter" && s.number === n)));
    if (!ids.size) (await chaptersOf(x.p.sectionId, t)).forEach(add);
    const all = t.items.filter((i) => ids.has(i.id) && i.type !== "survey"),
      l = all.filter((i) => i.live),
      left = l.filter((i) => !done.has(i.id)).length;
    return l.length
      ? { left, soon: all.length - l.length, perDay: Math.ceil(left / Math.max(1, daysUntil(day))) }
      : null;
  },
);
