import { bankList } from "@/lib/bank";
import { publicTree, type Course } from "./content";
import { num } from "./fmt";

/** أرقام المحتوى المنشور فعلًا. الصفر ما يطلع */
export async function homeStats(l: Course[]): Promise<[string, string][]> {
  const [trees, banks] = await Promise.all([
      Promise.all(l.map(publicTree)),
      Promise.all(l.map((c) => bankList(c.id))),
    ]),
    live = trees.flatMap((t) => t.items.filter((i) => i.live)),
    vids = live.filter((i) => i.type === "video"),
    hours = Math.floor(vids.reduce((a, i) => a + i.durationSec, 0) / 3600);
  return (
    [
      [vids.length, "مقطع شرح وحل"],
      [hours, "ساعة شرح"],
      [live.filter((i) => i.type === "quiz").length, "اختبار قصير"],
      [banks.flat().length, "سؤال في بنوك الاختبارات"],
    ] as [number, string][]
  )
    .filter(([n]) => n)
    .map(([n, t]) => [num(n), t]);
}
