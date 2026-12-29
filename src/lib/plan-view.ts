import type { StepKind } from "@/db/schema";
import type { ItemKind } from "@/components/ui";
import type { planById, Section, Tree } from "./content";
import { chaptersOf } from "./pace";
import { autoKey, chapterIn, isHead, itemKey, planOf, stepKey } from "./plan";

export type PItem = { id: string; title: string; type: ItemKind; sec: number; done: boolean; open: boolean };
export type PStep = {
  key: string;
  title: string;
  text: string;
  kind?: StepKind;
  /** كم تاخذ تقريبًا بالدقايق */
  min: number;
  /** أسئلة من البنك حددها أحمد لهذي الخطوة */
  ask?: { href: string; ch: number; n: number };
  /** خطوة بدون دروس: علامتها لحالها. واللي فيها دروس تخلص إذا خلصت دروسها */
  done: boolean;
  items: PItem[];
};
export type PPhase = { title: string; steps: PStep[] };

/**
 * الخطة زي ما يشوفها الطالب. علامة الدرس في الخطة هي نفسها «تم» في صفحة الدرس: خلصه من أي مكان ينحسب هنا لحاله.
 * اللي ما نزل للحين أو الكويز علامته تنحفظ مع الخطة بس
 */
export async function planPhases(
  x: NonNullable<Awaited<ReturnType<typeof planById>>>,
  t: Tree,
  o: { slug: string; staff: boolean; done: Set<string>; ticks: Set<string> },
): Promise<{ intro: string; phases: PPhase[] }> {
  const { intro, steps } = planOf(x.p),
    byId = new Map(t.items.map((i) => [i.id, i])),
    phases: PPhase[] = [];
  const make = (s: Omit<PStep, "done" | "items" | "min"> & { min?: number }, ids: string[]): PStep => {
    const all = o.ticks.has(s.key),
      items = ids
        .flatMap((k) => byId.get(k) ?? [])
        .filter((k) => k.type !== "survey")
        .map((k) => ({
          id: k.id,
          title: k.title,
          type: k.type,
          sec: k.durationSec,
          done: all || o.done.has(k.id) || o.ticks.has(itemKey(k.id)),
          open: o.staff || k.live,
        }));
    return {
      ...s,
      items,
      min: s.min ?? Math.round(items.reduce((a, k) => a + k.sec, 0) / 60),
      done: items.length ? items.every((k) => k.done) : all,
    };
  };
  const chapter = (n: number | null) =>
    n === null ? undefined : t.sections.find((s) => s.kind === "chapter" && s.number === n);
  steps.forEach((s, i) => {
    if (isHead(s)) return void phases.push({ title: s.title, steps: [] });
    if (!phases.length) phases.push({ title: "", steps: [] });
    // «تشابتر كامل»، أو خطوة قديمة عنوانها تشابتر وما تحدد لها دروس
    const ch =
      s.kind === "chapter" || (!s.kind && !s.itemIds.length) ? chapter(chapterIn(s.title)) : undefined;
    phases.at(-1)!.steps.push(
      make(
        {
          key: stepKey(s, i),
          title: s.title || "دروس الخطة",
          text: s.text,
          kind: s.kind,
          min: s.min,
          ask: s.bank && {
            href: `/exams/${o.slug}/start?ch=${s.bank.ch}&n=${s.bank.n}${s.bank.from === "all" ? "" : `&from=${s.bank.from}`}`,
            ch: s.bank.ch,
            n: s.bank.n,
          },
        },
        s.itemIds.length ? s.itemIds : (ch?.items.map((k) => k.id) ?? []),
      ),
    );
  });
  // خطة مكتوبة كنص بدون خطوات: التشابترز الداخلة نعرفها من الاختبارات السابقة لنفس القسم
  if (!phases.some((p) => p.steps.some((s) => s.items.length || s.ask))) {
    const chs: Section[] = await chaptersOf(x.p.sectionId, t);
    if (chs.length)
      phases.push({
        title: "التشابترز الداخلة",
        steps: chs.map((s) =>
          make(
            { key: autoKey(s.number!), title: s.title, text: "", kind: "chapter" },
            s.items.map((k) => k.id),
          ),
        ),
      });
  }
  return { intro, phases: phases.filter((p) => p.steps.length) };
}
/** كل اللي ينعد في الخطة: كل درس لحاله، والخطوة اللي ما فيها دروس */
export const unitsOf = (l: PPhase[]) => {
  const seen = new Set<string>(),
    n = l.flatMap((p) =>
      p.steps.flatMap((s): { done: boolean; item?: PItem; step: string }[] =>
        s.items.length
          ? s.items
              // نفس الدرس في خطوتين ينعد مرة
              .filter((i) => !seen.has(i.id) && seen.add(i.id))
              .map((i) => ({ done: i.done, item: i, step: s.key }))
          : [{ done: s.done, step: s.key }],
      ),
    );
  return n;
};
