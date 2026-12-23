import { Fragment } from "react";
import type { SecPlan, Tree } from "@/lib/content";
import { percent } from "@/lib/content";
import { SectionBody, type View } from "./course";
import { PlanBox } from "./plan";
import { Bd, Empty, Ic } from "./ui";

const GROUP: Record<string, string> = { chapter: "التشابترز", exams: "الاختبارات", tutorials: "إضافي" };
export function SectionList({ t, v, q, plans = [] }: { t: Tree; v: View; q: string; plans?: SecPlan[] }) {
  const title = new Map(t.items.map((i) => [i.id, i.title]));
  const k = q.toLowerCase();
  const secs = !k ? t.sections : t.sections.map((s) => {
    const hit = (i: { title: string; tags: string[] }) => `${i.title} ${i.tags.join(" ")}`.toLowerCase().includes(k);
    return { ...s, loose: s.loose.filter(hit), folders: s.folders.map((f) => ({ ...f, items: f.items.filter(hit) })), items: s.items.filter(hit) };
  }).filter((s) => s.items.length);
  if (!secs.length) return <Empty>ما لقينا «{q}» في المادة. جرّب كلمة ثانية.</Empty>;
  return (
    <div id="secs">{secs.map((s, n) => {
      const p = percent(s.items, v.done), free = s.items.filter((i) => i.isFree && i.live).length;
      const sub = v.own || !free ? "" : free === s.items.length ? "مجاني للجميع" : "فيه دروس مجانية";
      const plan = k ? undefined : plans.find((x) => x.sectionId === s.id), head = !k && GROUP[s.kind] && secs[n - 1]?.kind !== s.kind ? GROUP[s.kind] : "";
      return (<Fragment key={s.id}>{head && <h2 className="sgroup">{head}</h2>}
        <details id={`s-${s.id}`} className="sec" open={!!k}>
          <summary className="sech">{s.kind === "chapter" ? <span className={`secn n${((s.number ?? 1) - 1) % 4}`} aria-hidden="true">{s.number}</span> : <span className={`secn ${s.kind === "exams" ? "n1" : s.kind === "tutorials" ? "n3" : "n0"}`} aria-hidden="true"><Ic n={s.kind === "exams" ? "exam" : s.kind === "start" ? "play" : s.kind === "end" ? "check" : "layers"} /></span>}<span style={{ flex: 1 }}><b><Bd>{s.title}</Bd></b>{sub && <span className="xs mut" style={{ display: "block" }}>{sub}</span>}</span>{v.student && (s.kind === "chapter" || s.kind === "exams") && s.items.length > 0 && <span className="xs mut">{p}%</span>}{v.student && p === 100 && <Ic n="check" c="donec" />}<span className="chev"><Ic n="chev" /></span></summary>
          <div className="secb">{plan && <PlanBox plan={plan} own={v.own} done={v.done} items={plan.itemIds.filter((i) => title.has(i)).map((id) => ({ id, title: title.get(id)! }))} />}<SectionBody s={s} v={v} forceOpen={!!k} /></div>
        </details></Fragment>
      );
    })}</div>
  );
}
