import type { Metadata } from "next";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Countdown } from "@/components/course";
import { CourseArt, coverOf } from "@/components/cover";
import { PlanSteps } from "@/components/plan";
import { Prose } from "@/components/prose";
import { Bd, Ic } from "@/components/ui";
import { db, planTicks } from "@/db";
import { courseById, coursePlans, percent, planById, publicTree, viewer } from "@/lib/content";
import { count } from "@/lib/fmt";
import { chapterIn, planOf, stepKey } from "@/lib/plan";

type P = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const x = await planById((await params).id);
  return x ? { title: x.p.title, robots: { index: false } } : {};
}
/** صفحة خطة المذاكرة: مقدمة، وخطوات فيها شرح ودروس يأشر عليها الطالب */
export default async function PlanPage({ params }: P) {
  const x = await planById((await params).id);
  if (!x) notFound();
  const c = (await courseById(x.p.courseId))!, v = await viewer(c.id);
  if (c.hidden && !v.own) notFound();
  const { intro, steps } = planOf(x.p);
  const [t, all, ticks] = await Promise.all([publicTree(c), coursePlans(c.id), v.student ? db.select().from(planTicks).where(and(eq(planTicks.userId, v.user!.id), eq(planTicks.planId, x.p.id))) : []]);
  const byId = new Map(t.items.map((i) => [i.id, i])), others = all.filter((p) => p.id !== x.p.id), real = steps.filter((s) => s.text || s.itemIds.length || chapterIn(s.title));
  const list = steps.map((s, i) => {
    const n = chapterIn(s.title), ch = n === null ? undefined : t.sections.find((y) => y.kind === "chapter" && y.number === n);
    return { key: stepKey(s, i), title: s.title, body: s.text ? <Prose>{s.text}</Prose> : null, group: !s.text && !s.itemIds.length && !ch,
      chapter: ch?.items.length ? { href: `/courses/${c.slug}?open=${ch.id}`, title: ch.title.split("|")[0].trim(), p: percent(ch.items, v.done) } : null,
      items: s.itemIds.map((k) => byId.get(k)).filter((k) => !!k).map((k) => ({ id: k.id, title: k.title, done: v.done.has(k.id), open: v.staff || k.live })) };
  });
  return (
    <div className={`cc${coverOf(c)}`}><section className="ptop crs planp"><div className="wrap"><div className="pt-t"><nav className="crumbs" aria-label="مسار التنقل"><Link href={`/courses/${c.slug}`}><Bd>{c.name}</Bd></Link><span>›</span><span>خطط المذاكرة</span></nav><h1><Bd>{x.p.title}</Bd></h1>{real.length > 1 && <p>{count(real.length, "خطوة واحدة", "خطوتان", "خطوات", "خطوة")} بالترتيب. أشّر على كل خطوة تخلصها.</p>}</div><span className={`ctile cv${coverOf(c)}`}><CourseArt k={coverOf(c)} /></span></div></section>
      <section className="wrap stackg planw">
        {x.exam && <Countdown e={{ ...x.exam, planId: null }} course={c.name} />}
        {!v.own ? <div className="card lockpage"><span className="tic"><Ic n="lock" /></span><h2>الخطة للمشتركين في <Bd>{c.name}</Bd></h2><p className="mut">فيها وش تذاكر وبأي ترتيب، والاستثناءات، وروابط الدروس.</p><div className="row" style={{ justifyContent: "center" }}>{!v.staff && <Link className="btn pri big" href={`/checkout/${c.slug}`}>اشترك الآن</Link>}<Link className="btn big" href={`/courses/${c.slug}`}>صفحة المادة</Link></div></div>
          : <>{intro && <div className="card"><Prose>{intro}</Prose></div>}
            {list.length ? <PlanSteps planId={x.p.id} list={list} on={ticks.map((k) => k.step)} canTick={v.student} /> : !intro && <div className="card empty">الخطة ما انكتبت للحين.</div>}</>}
        {others.length > 0 && <div><h2 style={{ fontSize: 20 }}>خطط ثانية في <Bd>{c.name}</Bd></h2><div className="plinks">{others.map((p) => <Link key={p.id} className="btn" href={`/plan/${p.id}`}><Ic n="list" /> <Bd>{p.title}</Bd></Link>)}</div></div>}
      </section></div>
  );
}
