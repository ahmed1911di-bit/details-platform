import { Price } from "@/components/price";
import { CourseArt, coverOf } from "@/components/cover";
import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Countdown, GroupOffer, GroupWait, ItemRow } from "@/components/course";
import { CourseSearch, Jump, OpenAll } from "@/components/course-client";
import { SectionList } from "@/components/sections";
import { PlanText } from "@/components/plan";
import { Player } from "@/components/player";
import { Bar, Bd, CourseTabs, Ic, LessonName, Ring } from "@/components/ui";
import { announcements, db, mediaAssets, progress } from "@/db";
import { courseBySlug, coursesFor, currentPlan, itemsByIds, nextExam, percent, publicTree, sectionPlans, viewer } from "@/lib/content";
import { fdate, sar } from "@/lib/fmt";
import { pendingGroups } from "@/lib/groups";

type P = { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string; free?: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const c = await courseBySlug((await params).slug);
  return c ? { title: `${c.name} (${c.code}) ${c.nameAr}`, description: c.description, alternates: { canonical: `/courses/${c.slug}` }, robots: c.hidden ? { index: false } : undefined } : {};
}

export default async function CoursePage({ params, searchParams }: P) {
  const c = await courseBySlug(decodeURIComponent((await params).slug));
  if (!c) notFound();
  const sp = await searchParams, q = (sp.q ?? "").trim().slice(0, 60);
  const v = await viewer(c.id), waiting = v.user && !v.own && !v.staff ? (await pendingGroups(v.user.id)).find((g) => g.courseId === c.id) : undefined;
  if (c.hidden && !v.own) notFound();
  const [t, tabs, exam, plan, pins, intro, plans] = await Promise.all([
    publicTree(c), coursesFor(v.user), nextExam(c.id), currentPlan(c.id),
    db.select().from(announcements).where(and(eq(announcements.courseId, c.id), eq(announcements.pinned, true))).orderBy(desc(announcements.createdAt)).limit(1),
    c.introMediaId ? db.select().from(mediaAssets).where(eq(mediaAssets.id, c.introMediaId)) : [],
    sectionPlans(c.id),
  ]);
  const jump = t.sections.filter((x) => x.kind === "head").map((x) => ({ id: x.id, label: x.title }));
  const p = percent(t.items, v.done), pin = pins[0];
  const planItems = plan ? await itemsByIds(plan.itemIds) : [];
  const ordered = plan ? plan.itemIds.map((id) => planItems.find((i) => i.id === id)).filter((x) => !!x) : [];
  const ids = new Set(t.items.map((i) => i.id));
  const last = v.student ? (await db.select().from(progress).where(eq(progress.userId, v.user!.id)).orderBy(desc(progress.openedAt)).limit(40)).find((r) => ids.has(r.itemId)) : null;
  const free = sp.free && !v.own && !q ? t.items.filter((i) => i.isFree && i.live) : null; // جاي من «جرّب درس مجاني»
  const hasIntro = intro[0]?.status === "ready";
  return (
    <>
      <section className={`ptop crs cc${coverOf(c)}`}><div className="wrap"><div className="pt-t">
        {tabs.some((x) => x.slug !== c.slug) && <div style={{ marginBottom: 22 }}><CourseTabs list={tabs} cur={c.slug} base="/courses" /></div>}
                  <div className="row" style={{ marginBottom: 6 }}><bdi className="chip mono">{c.code}</bdi>{v.student && <span className="chip ok">مشترك</span>}{c.hidden && <span className="chip warn">غير ظاهرة للطلاب</span>}</div>
          <h1><Bd>{c.name}</Bd><small>{c.nameAr}</small></h1><p><Bd>{c.description}</Bd></p>
          {waiting ? null : v.own ? <div className="row" style={{ marginTop: 14 }}>{v.student ? <span className="sm">صلاحية الاشتراك حتى <b>{fdate(v.expiry!)}</b></span> : <span className="chip pri">عرض الإدارة: كل المحتوى مفتوح</span>}{c.groupUrl && <a className="btn soft" href={c.groupUrl} target="_blank" rel="noopener"><Ic n="users" /> قروب المادة</a>}</div>
            : !v.staff && <div className="row" style={{ marginTop: 14 }}><span className="price"><Price c={c} until /></span><span className="sm mut">صلاحية حتى نهاية الفصل الدراسي</span><Link className="btn pri hide-m" href={`/checkout/${c.slug}`}>اشترك الآن</Link></div>}
          {!v.own && !v.staff && (waiting ? <GroupWait g={waiting} /> : <GroupOffer c={c} />)}
        </div>{hasIntro ? <div className="pt-v"><Player source={{ introId: intro[0].id }} title={`تعريف بمادة ${c.name}`} duration={intro[0].durationSec} /></div> : <span className={`ctile cv${coverOf(c)}`}><CourseArt k={coverOf(c)} /></span>}
      </div></section>
      <section className={`wrap stackg cc${coverOf(c)}`} style={{ paddingTop: 28 }}>
        {free && <div className="card freebox" id="free"><h2>{free.length ? <>دروس <Bd>{c.name}</Bd> المجانية</> : "ما نزل درس مجاني لهذه المادة للحين"}</h2>{free.length ? free.map((i) => <ItemRow key={i.id} i={i} v={v} full />) : <p className="mut" style={{ margin: 0 }}>تقدر تتصفح محتوى المادة تحت.</p>}</div>}
        {exam && <Countdown e={exam} course={c.name} href="#plan" />}
        {plan ? <div className="plan" id="plan"><div className="row"><b style={{ fontSize: 17 }}><Ic n="pin" /> <Bd>{plan.title}</Bd></b><span className="sp" /><span className="chip">{fdate(plan.day)}</span></div>
          {plan.body && (v.own ? <PlanText text={plan.body} /> : <p className="sm mut" style={{ margin: "6px 0 0" }}>تفاصيل الخطة للمشتركين في المادة.</p>)}
          <ol>{ordered.map((i) => <li key={i.id}><Link href={`/lesson/${i.id}`} style={{ display: "inline-flex", minHeight: 36, alignItems: "center" }}><span><LessonName>{i.title}</LessonName></span></Link> {v.done.has(i.id) && <Ic n="check" c="donec" />}</li>)}</ol></div>
          : pin && <div className="plan"><b><Ic n="pin" /> <Bd>{pin.title}</Bd></b>{!pin.membersOnly || v.own ? <p className="sm" style={{ margin: "6px 0 0", whiteSpace: "pre-wrap" }}><Bd>{pin.body}</Bd></p> : <p className="sm mut" style={{ margin: "6px 0 0" }}>التفاصيل للمشتركين في المادة.</p>}</div>}
        {v.student ? <div className="card"><div className="row"><Ring p={p} /><div><b>نسبة الإنجاز</b><div className="sm mut">{p === 100 ? "خلصت المادة كاملة" : "كمّل من وين ما وقفت"}</div></div><span className="sp" />{last && <Link className="btn pri" href={`/lesson/${last.itemId}`}><Ic n="play" /> أكمل من حيث وقفت</Link>}</div>
          <div className="grid g4" style={{ marginTop: 14 }}>{t.sections.filter((x) => x.kind === "chapter").map((x) => { const y = percent(x.items, v.done); return <div key={x.id}><div className="row xs"><Bd>{`Chapter ${x.number}`}</Bd><span className="sp" /><b>{y}%</b></div><Bar p={y} /></div>; })}</div></div>
          : !v.own && <div className="alert info"><Ic n="lock" /> المحتوى المجاني مفتوح للجميع. اشترك وتنفتح لك كل الدروس وتتابع تقدّمك.</div>}
        <div className="row"><CourseSearch q={q} /><Link className="btn" href={`/exams/${c.slug}`}><Ic n="exam" /> بنك الاختبارات</Link><OpenAll /></div>
        {!q && jump.length > 1 && <Jump list={jump} />}
        <SectionList t={t} v={v} q={q} plans={plans} />
      </section>
      {!v.own && !v.staff && !waiting && <><div className="buybar" style={{ zIndex: 60 }}><div><b className="price" style={{ fontSize: 18 }}><Price c={c} /></b><div className="xs mut">حتى نهاية الفصل</div></div><span className="sp" /><Link className="btn pri big" href={`/checkout/${c.slug}`}>اشترك الآن</Link></div><BuyBarOn /></>}
    </>
  );
}
/** يرفع زر الواتساب فوق شريط الشراء في الجوال */
const BuyBarOn = () => <style>{"@media(max-width:860px){.buybar{display:flex}.fab{bottom:96px}.foot{padding-bottom:180px}}"}</style>;
