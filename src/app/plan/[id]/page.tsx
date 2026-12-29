import type { Metadata } from "next";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Countdown } from "@/components/course";
import { coverOf } from "@/components/cover";
import { BackLink } from "@/components/nav";
import { PlanView } from "@/components/plan";
import { Prose } from "@/components/prose";
import { Bd, Ic } from "@/components/ui";
import { db, planTicks } from "@/db";
import { courseById, coursePlans, planById, publicTree, viewer } from "@/lib/content";
import { planPhases } from "@/lib/plan-view";

type P = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const x = await planById((await params).id);
  return x ? { title: x.p.title, robots: { index: false } } : {};
}
/** صفحة خطة المذاكرة: مقدمة، ثم مراحل، وكل مرحلة خطوات تنفتح وتنقفل عشان الخطة الكبيرة ما تصير طويلة */
export default async function PlanPage({ params }: P) {
  const x = await planById((await params).id);
  if (!x) notFound();
  const c = (await courseById(x.p.courseId))!,
    v = await viewer(c.id);
  if ((c.hidden && !v.own) || (x.p.off && !v.staff && !v.user?.preview)) notFound();
  const [t, all, ticks] = await Promise.all([
    publicTree(c),
    coursePlans(c.id),
    v.student
      ? db
          .select()
          .from(planTicks)
          .where(and(eq(planTicks.userId, v.user!.id), eq(planTicks.planId, x.p.id)))
      : [],
  ]);
  const others = all.filter((p) => p.id !== x.p.id),
    { intro, phases: list } = await planPhases(x, t, {
      slug: c.slug,
      staff: v.staff,
      done: v.done,
      ticks: new Set(ticks.map((k) => k.step)),
    });
  const back = `/courses/${c.slug}`;
  return (
    <div className={`cc${coverOf(c)}`}>
      <section className="ptop crs planp">
        <div className="wrap">
          <div className="pt-t">
            <BackLink cls="btn pback" href={back}>
              <Ic n="prev" /> رجوع لمادة <Bd>{c.name}</Bd>
            </BackLink>
            <h1>
              <Bd>{x.p.title}</Bd>
            </h1>
          </div>
        </div>
      </section>
      <section className="wrap stackg planw">
        {x.exam && <Countdown e={{ ...x.exam, planId: null }} course={c.name} />}
        {!v.own ? (
          <div className="card lockpage">
            <span className="tic">
              <Ic n="lock" />
            </span>
            <h2>
              الخطة للمشتركين في <Bd>{c.name}</Bd>
            </h2>
            <p className="mut">فيها وش تذاكر وبأي ترتيب، والاستثناءات، وروابط الدروس.</p>
            <div className="row" style={{ justifyContent: "center" }}>
              {!v.staff && (
                <Link className="btn pri big" href={`/checkout/${c.slug}`}>
                  اشترك الآن
                </Link>
              )}
              <Link className="btn big" href={back}>
                صفحة المادة
              </Link>
            </div>
          </div>
        ) : list.length ? (
          <PlanView
            planId={x.p.id}
            ordered={x.p.ordered}
            intro={intro ? <Prose>{intro}</Prose> : null}
            phases={list.map((p) => ({
              title: p.title,
              steps: p.steps.map(({ text, ...k }) => ({ ...k, body: text ? <Prose>{text}</Prose> : null })),
            }))}
            canTick={v.student}
          />
        ) : intro ? (
          <div className="card">
            <Prose>{intro}</Prose>
          </div>
        ) : (
          <div className="card empty">الخطة ما انكتبت للحين.</div>
        )}
        {others.length > 0 && (
          <details className="card fold1">
            <summary>
              <Ic n="list" />
              <b>
                خطط ثانية في <Bd>{c.name}</Bd>
              </b>
              <span className="chip">{others.length}</span>
              <span className="chev">
                <Ic n="chev" />
              </span>
            </summary>
            <div className="plinks">
              {others.map((p) => (
                <Link key={p.id} href={`/plan/${p.id}`}>
                  <span>
                    <Bd>{p.title}</Bd>
                  </span>
                  <Ic n="next" />
                </Link>
              ))}
            </div>
          </details>
        )}
      </section>
    </div>
  );
}
