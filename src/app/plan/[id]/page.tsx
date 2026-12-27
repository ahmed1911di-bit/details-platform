import type { Metadata } from "next";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Countdown } from "@/components/course";
import { coverOf } from "@/components/cover";
import { BackLink } from "@/components/nav";
import { PlanView, type PPhase } from "@/components/plan";
import { Prose } from "@/components/prose";
import { Bd, Ic } from "@/components/ui";
import { db, planTicks } from "@/db";
import { courseById, coursePlans, examCards, percent, planById, publicTree, viewer } from "@/lib/content";
import { bankList, examsOf } from "@/lib/bank";
import { daysUntil } from "@/lib/fmt";
import { autoKey, chapterIn, planOf, stepKey } from "@/lib/plan";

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
  if (c.hidden && !v.own) notFound();
  const { intro, steps } = planOf(x.p);
  const [t, all, ticks, bank, exams] = await Promise.all([
    publicTree(c),
    coursePlans(c.id),
    v.student
      ? db
          .select()
          .from(planTicks)
          .where(and(eq(planTicks.userId, v.user!.id), eq(planTicks.planId, x.p.id)))
      : [],
    bankList(c.id),
    examsOf(c.id),
  ]);
  const byId = new Map(t.items.map((i) => [i.id, i])),
    others = all.filter((p) => p.id !== x.p.id),
    phases: PPhase[] = [];
  steps.forEach((s, i) => {
    const n = chapterIn(s.title),
      ch = n === null ? undefined : t.sections.find((y) => y.kind === "chapter" && y.number === n);
    if (!s.text && !s.itemIds.length && !ch) {
      phases.push({ title: s.title, steps: [] });
      return;
    }
    if (!phases.length) phases.push({ title: "", steps: [] });
    const qs = n === null ? [] : bank.filter((q) => q.chapter === n),
      top = qs.filter((q) => q.level === "top").length,
      fin = qs.filter((q) => q.fin).length;
    phases.at(-1)!.steps.push({
      pri: s.pri,
      ch: n ?? undefined,
      bank: qs.length ? { href: `/exams/${c.slug}/start?ch=${n}`, ch: n!, all: qs.length, top, fin } : null,
      weight: top * 2 + fin,
      key: stepKey(s, i),
      title: s.title || "دروس الخطة",
      body: s.text ? <Prose>{s.text}</Prose> : null,
      chapter: ch?.items.length
        ? {
            href: `/courses/${c.slug}?open=${ch.id}`,
            title: ch.title.split("|")[0].trim(),
            p: percent(ch.items, v.done),
          }
        : null,
      items: s.itemIds
        .map((k) => byId.get(k))
        .filter((k) => !!k)
        .map((k) => ({
          id: k.id,
          title: k.title,
          type: k.type,
          done: v.done.has(k.id),
          open: v.staff || k.live,
        })),
    });
  });
  // خطة مكتوبة كنص: التشابترز الداخلة نعرفها من الاختبارات السابقة لنفس القسم، وتصير خطوات تتوزع حسب الوقت
  const sec = t.sections.find((s) => s.id === x.p.sectionId);
  if (sec && phases.flatMap((p) => p.steps).filter((s) => s.chapter).length < 2) {
    const cards = (await examCards(c.id)).filter((e) => sec.items.some((i) => i.id === e.itemId)),
      count = new Map<number, number>();
    cards.forEach((e) => e.chapters.forEach((n) => count.set(n, (count.get(n) ?? 0) + 1)));
    const known = cards.filter((e) => e.chapters.length).length,
      chs = t.sections.filter(
        (s) =>
          s.kind === "chapter" &&
          s.number !== null &&
          s.items.length > 0 &&
          // جاء في نص الاختبارات أو أكثر. وإذا ما تحدد لأي اختبار (الفاينل) فكلها داخلة
          (known ? (count.get(s.number) ?? 0) * 2 >= known : true),
      );
    if (chs.length > 2) {
      // خطوة كتبها أحمد عن تشابتر معين تبقى بنصها في مكان تشابترها
      const own = new Map(phases.flatMap((p) => p.steps.flatMap((s) => (s.ch ? [[s.ch, s] as const] : []))));
      phases.forEach((p) => {
        p.steps = p.steps.filter((s) => !s.ch || !chs.some((c) => c.number === s.ch));
      });
      phases.push({
        title: "التشابترز الداخلة",
        steps: chs.map((s) => {
          const n = s.number!,
            was = own.get(n),
            qs = bank.filter((q) => q.chapter === n),
            top = qs.filter((q) => q.level === "top").length,
            fin = qs.filter((q) => q.fin).length;
          return {
            key: was?.key ?? autoKey(n),
            title: s.title,
            body: was?.body ?? null,
            pri: was?.pri,
            ch: n,
            bank: qs.length
              ? { href: `/exams/${c.slug}/start?ch=${n}`, ch: n, all: qs.length, top, fin }
              : null,
            weight: top * 2 + fin,
            chapter: {
              href: `/courses/${c.slug}?open=${s.id}`,
              title: s.title.split("|")[0].trim(),
              p: percent(s.items, v.done),
            },
            items: was?.items ?? [],
          };
        }),
      });
    }
  }
  const list = phases.filter((p) => p.steps.length),
    back = `/courses/${c.slug}`;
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
            intro={intro ? <Prose>{intro}</Prose> : null}
            phases={list}
            on={ticks.map((k) => k.step)}
            canTick={v.student}
            left={x.exam ? daysUntil(x.exam.day) : null}
            links={[
              ...(bank.length
                ? [
                    {
                      href: `/exams/${c.slug}?t=bad`,
                      icon: "repeat" as const,
                      t: "حل الأسئلة اللي غلطت فيها أو حفظتها",
                    },
                  ]
                : []),
              ...(exams.some((e) => e.kind === "mock")
                ? [
                    {
                      href: `/exams/${c.slug}?t=mock`,
                      icon: "timer" as const,
                      t: "حل اختبار تجريبي بمؤقت",
                    },
                  ]
                : []),
              { href: `/exams/${c.slug}?t=past`, icon: "exam" as const, t: "شوف الاختبارات السابقة وحلولها" },
            ]}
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
