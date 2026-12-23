import type { Tree } from "@/lib/content";
import { percent } from "@/lib/content";
import { count, elements } from "@/lib/fmt";
import { SectionBody, type View } from "./course";
import { Bd, Empty, Ic } from "./ui";

export function SectionList({ t, v, q }: { t: Tree; v: View; q: string }) {
  const k = q.toLowerCase();
  const secs = !k ? t.sections : t.sections.map((s) => {
    const hit = (i: { title: string; tags: string[] }) => `${i.title} ${i.tags.join(" ")}`.toLowerCase().includes(k);
    return { ...s, loose: s.loose.filter(hit), folders: s.folders.map((f) => ({ ...f, items: f.items.filter(hit) })), items: s.items.filter(hit) };
  }).filter((s) => s.items.length);
  if (!secs.length) return <Empty>ما لقينا «{q}» في المادة. جرّب كلمة ثانية.</Empty>;
  return (
    <div id="secs">{secs.map((s, n) => {
      const p = percent(s.items, v.done), free = s.items.filter((i) => i.isFree && i.live).length, soon = s.items.filter((i) => i.soon).length;
      const sub = [s.folders.length ? count(s.folders.length, "مجلد واحد", "مجلدان", "مجلدات", "مجلدًا") : "", elements(s.items.length), s.kind === "start" ? "مجاني للجميع" : free && !v.own ? `${free} مجاني` : "", soon ? `${soon} قريبًا` : ""].filter(Boolean).join(" · ");
      return (
        <details key={s.id} className="sec" open={!!k || n < 2}>
          <summary className="sech"><span style={{ flex: 1 }}><b><Bd>{s.title}</Bd></b><span className="xs mut" style={{ display: "block" }}>{sub}</span></span>{v.student && s.kind === "chapter" && <span className="xs mut">{p}%</span>}{v.student && p === 100 && <Ic n="check" c="donec" />}<span className="chev"><Ic n="chev" /></span></summary>
          <div className="secb"><SectionBody s={s} v={v} openFirst forceOpen={!!k} /></div>
        </details>
      );
    })}</div>
  );
}
