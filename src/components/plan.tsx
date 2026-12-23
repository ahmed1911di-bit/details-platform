import Link from "next/link";
import type { SecPlan } from "@/lib/content";
import { Bd, Ic, LessonName } from "./ui";

/** نص الخطة كما يكتبه المدرس: السطر المنتهي بنقطتين عنوان، والباقي أسطر عادية */
export const PlanText = ({ text }: { text: string }) => (
  <div className="ptext">{text.split("\n").map((l, i) => { const s = l.trim(); return !s ? <div key={i} className="gap" /> : /:-?$/.test(s) ? <b key={i}><Bd>{s.replace(/:-?$/, "")}</Bd></b> : <p key={i}><Bd>{s}</Bd></p>; })}</div>
);
export type PlanItem = { id: string; title: string };
export function PlanBox({ plan, items, own, done }: { plan: SecPlan; items: PlanItem[]; own: boolean; done: Set<string> }) {
  if (!plan.body && !items.length) return null;
  if (!own) return <div className="planb"><div className="row"><Ic n="lock" /><b><Bd>{plan.title}</Bd></b><span className="sm mut">وش تذاكر، وبأي ترتيب. تنفتح للمشتركين.</span></div></div>;
  const n = items.filter((i) => done.has(i.id)).length;
  return (
    <details className="planb"><summary><Ic n="list" /><b><Bd>{plan.title}</Bd></b><span className="sp" />{items.length > 0 && <span className="xs mut">{n} من {items.length}</span>}<span className="chev"><Ic n="chev" /></span></summary>
      {plan.body && <PlanText text={plan.body} />}
      {items.length > 0 && <ol>{items.map((i) => <li key={i.id}><Link href={`/lesson/${i.id}`} prefetch={false}><LessonName>{i.title}</LessonName></Link> {done.has(i.id) && <Ic n="check" c="donec" />}</li>)}</ol>}
    </details>
  );
}
