import type { SecPlan, Tree } from "@/lib/content";
import { percent } from "@/lib/content";
import { SectionBody, type View } from "./course";
import { PlanBox } from "./plan";
import { Bd, Empty, Ic } from "./ui";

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
      if (s.kind === "head") return secs[n + 1] && secs[n + 1].kind !== "head" ? <h2 className="sgroup" id={`s-${s.id}`} key={s.id}><Bd>{s.title}</Bd></h2> : null;
      const p = percent(s.items, v.done), free = s.items.filter((i) => i.isFree && i.live).length;
      const sub = v.own || !free ? "" : free === s.items.length ? "مجاني للجميع" : "فيه دروس مجانية";
      const plan = k ? undefined : plans.find((x) => x.sectionId === s.id);
      return (
        <details key={s.id} id={`s-${s.id}`} className="sec" open={!!k}>
          <summary className="sech"><span className="secn" aria-hidden="true">{s.kind === "chapter" ? s.number : <Ic n={s.kind === "exams" ? "exam" : s.kind === "start" ? "play" : s.kind === "end" ? "check" : "layers"} />}</span><span style={{ flex: 1 }}><b><Bd>{s.title}</Bd></b>{sub && <span className="xs mut" style={{ display: "block" }}>{sub}</span>}</span>{v.student && (s.kind === "chapter" || s.kind === "exams") && s.items.length > 0 && <span className="xs mut">{p}%</span>}{v.student && p === 100 && <Ic n="check" c="donec" />}<span className="chev"><Ic n="chev" /></span></summary>
          <div className="secb">{plan && <PlanBox plan={plan} own={v.own} done={v.done} items={plan.itemIds.filter((i) => title.has(i)).map((id) => ({ id, title: title.get(id)! }))} />}<SectionBody s={s} v={v} forceOpen={!!k} /></div>
        </details>
      );
    })}</div>
  );
}
