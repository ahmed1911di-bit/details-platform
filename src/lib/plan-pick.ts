import type { PickSec } from "@/components/admin/plan-pick";
import { bankList } from "./bank";
import type { Tree } from "./content";

/** المادة مرتبة لنافذة «أضف للخطة»: كل تبويب وداخله مجلداته، بدون الاستبيان */
export const pickSecs = (t: Tree): PickSec[] =>
  t.sections
    .map((s) => ({
      id: s.id,
      title: s.title,
      number: s.kind === "chapter" ? s.number : null,
      groups: [{ title: "", items: s.loose }, ...s.folders.map((f) => ({ title: f.path, items: f.items }))]
        .map((g) => ({
          title: g.title,
          items: g.items
            .filter((i) => i.type !== "survey")
            .map((i) => ({
              id: i.id,
              title: i.title,
              type: i.type,
              sec: i.durationSec,
              soon: !i.live,
              drill: i.drill,
            })),
        }))
        .filter((g) => g.items.length),
    }))
    .filter((s) => s.groups.length || s.number !== null);
/** كم سؤال في البنك لكل تشابتر */
export async function bankCounts(courseId: string) {
  const m = new Map<number, number>();
  for (const q of await bankList(courseId)) if (q.chapter) m.set(q.chapter, (m.get(q.chapter) ?? 0) + 1);
  return [...m].map(([ch, n]) => ({ ch, n })).sort((a, b) => a.ch - b.ch);
}
