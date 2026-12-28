import { Price } from "@/components/price";
import { CourseArt, coverOf } from "@/components/cover";
import type { Metadata } from "next";
import { paceOf } from "@/lib/pace";
import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Countdown, CourseGroups, GroupOffer, GroupWait, ItemRow, Ready } from "@/components/course";
import { NotifyMe } from "@/components/waitlist";
import { CourseSearch, OpenAt } from "@/components/course-client";
import { bankList } from "@/lib/bank";
import { type BankAt, SectionList } from "@/components/sections";
import { Player } from "@/components/player";
import { Bd, CourseTabs, Ic, Ring } from "@/components/ui";
import { announcements, db, mediaAssets, progress } from "@/db";
import {
  courseBySlug,
  coursesFor,
  nextExam,
  percent,
  publicTree,
  readiness,
  sectionPlans,
  viewer,
  savable,
} from "@/lib/content";
import { getSettings } from "@/lib/settings";
import { fdate, freeN } from "@/lib/fmt";
import { pendingGroups } from "@/lib/groups";

type P = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string; free?: string; part?: string; open?: string }>;
};
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const c = await courseBySlug((await params).slug);
  return c
    ? {
        title: `${c.name} (${c.code}) ${c.nameAr}`,
        description: c.description,
        alternates: { canonical: `/courses/${c.slug}` },
        robots: c.hidden ? { index: false } : undefined,
      }
    : {};
}

export default async function CoursePage({ params, searchParams }: P) {
  const c = await courseBySlug(decodeURIComponent((await params).slug));
  if (!c) notFound();
  const sp = await searchParams,
    q = (sp.q ?? "").trim().slice(0, 60);
  const v = await viewer(c.id),
    waiting =
      v.user && !v.own && !v.staff
        ? (await pendingGroups(v.user.id)).find((g) => g.courseId === c.id)
        : undefined;
  if (c.hidden && !v.own) notFound();
  const [t, tabs, exam, pins, intro, plans, asks] = await Promise.all([
    publicTree(c),
    coursesFor(v.user),
    nextExam(c.id),
    db
      .select()
      .from(announcements)
      .where(and(eq(announcements.courseId, c.id), eq(announcements.pinned, true)))
      .orderBy(desc(announcements.createdAt))
      .limit(1),
    c.introMediaId ? db.select().from(mediaAssets).where(eq(mediaAssets.id, c.introMediaId)) : [],
    sectionPlans(c.id),
    bankList(c.id),
  ]);
  const bank: BankAt = {};
  for (const x of asks)
    if (x.chapter !== null) (bank[x.chapter] ??= { n: 0, open: v.own || c.bankFree.includes(x.chapter) }).n++;
  const p = percent(t.items, v.done),
    pin = pins[0];
  const open = t.sections.find((s) => s.id === sp.open)?.id;
  const ids = new Set(t.items.map((i) => i.id));
  const last = v.student
    ? (
        await db
          .select()
          .from(progress)
          .where(eq(progress.userId, v.user!.id))
          .orderBy(desc(progress.openedAt))
          .limit(40)
      ).find((r) => ids.has(r.itemId))
    : null;
  const free = sp.free && !v.own && !q ? t.items.filter((i) => i.isFree && i.live) : null; // جاي من «جرّب درس مجاني»
  const { soon } = readiness(t),
    nFree = t.items.filter((i) => i.isFree && i.live).length,
    buyer = !v.own && !v.staff && !waiting;
  const tell = (cls: string) => (
    <NotifyMe courseId={c.id} course={c.name} contact={v.user?.phone ?? v.user?.email ?? ""} cls={cls} />
  );
  const saves = v.own && v.user && (await getSettings()).offline.on ? await savable(t) : undefined;
  const hasIntro = intro[0]?.status === "ready";
  return (
    <>
      <section className={`ptop crs cc${coverOf(c)}`}>
        <div className="wrap">
          <div className="pt-t">
            {tabs.some((x) => x.slug !== c.slug) && (
              <div style={{ marginBottom: 22 }}>
                <CourseTabs list={tabs} cur={c.slug} base="/courses" />
              </div>
            )}
            <div className="row" style={{ marginBottom: 6 }}>
              <bdi className="chip mono">{c.code}</bdi>
              {v.student && <span className="chip ok">مشترك</span>}
              {c.hidden && <span className="chip warn">غير ظاهرة للطلاب</span>}
            </div>
            <h1>
              <Bd>{c.name}</Bd>
              <small>{c.nameAr}</small>
            </h1>
            <p>
              <Bd>{c.description}</Bd>
            </p>
            {waiting ? null : v.own ? (
              <div className="row" style={{ marginTop: 14 }}>
                {v.student ? (
                  <span className="sm">
                    صلاحية الاشتراك حتى <b>{fdate(v.expiry!)}</b>
                  </span>
                ) : (
                  <span className="chip pri">عرض الإدارة: كل المحتوى مفتوح</span>
                )}
              </div>
            ) : buyer && soon ? (
              <div className="row" style={{ marginTop: 14 }}>
                <span className="chip warn">
                  <Ic n="clock" /> قريبًا
                </span>
                <span className="hide-m">{tell("btn pri")}</span>
              </div>
            ) : (
              !v.staff && (
                <div className="row" style={{ marginTop: 14 }}>
                  <span className="price">
                    <Price c={c} until />
                  </span>
                  <span className="sm mut">صلاحية حتى نهاية الفصل الدراسي</span>
                  <Link className="btn pri hide-m" href={`/checkout/${c.slug}`}>
                    اشترك الآن
                  </Link>
                </div>
              )
            )}
            {!waiting && v.own && <CourseGroups c={c} />}
            {!v.own && !v.staff && (waiting ? <GroupWait g={waiting} /> : !soon && <GroupOffer c={c} />)}
          </div>
          {hasIntro ? (
            <div className="pt-v">
              <Player
                source={{ introId: intro[0].id }}
                title={`تعريف بمادة ${c.name}`}
                duration={intro[0].durationSec}
              />
            </div>
          ) : (
            <span className={`ctile cv${coverOf(c)}`}>
              <CourseArt k={coverOf(c)} />
            </span>
          )}
        </div>
      </section>
      <section className={`wrap stackg cc${coverOf(c)}`} style={{ paddingTop: 28 }}>
        {free && (
          <div className="card freebox" id="free">
            <h2>
              {free.length ? (
                <>
                  دروس <Bd>{c.name}</Bd> المجانية
                </>
              ) : (
                "ما نزل درس مجاني لهذه المادة للحين"
              )}
            </h2>
            {free.length ? (
              free.map((i) => <ItemRow key={i.id} i={i} v={v} full />)
            ) : (
              <p className="mut" style={{ margin: 0 }}>
                تقدر تتصفح محتوى المادة تحت.
              </p>
            )}
          </div>
        )}
        <div className="card cinfo">
          {v.student && (
            <div className="cin">
              <Ring p={p} />
              <div>
                <b>نسبة الإنجاز</b>
                <div className="xs mut">
                  {p === 100 ? "خلصت المادة كاملة" : p ? "كمّل من وين ما وقفت" : "ابدأ أول درس"}
                </div>
              </div>
              {last && (
                <Link className="btn pri" href={`/lesson/${last.itemId}`}>
                  <Ic n="play" /> أكمل من حيث وقفت
                </Link>
              )}
            </div>
          )}
          {buyer && <Ready t={t} />}
          {buyer && nFree > 0 && !free && (
            <div className="cin">
              <Ic n="play" />
              <div>
                <b>{freeN(nFree)}</b>
                <div className="xs mut">تشوفها بدون اشتراك.</div>
              </div>
              <Link className="btn" href={`/courses/${c.slug}?free=1#free`}>
                شوفها
              </Link>
            </div>
          )}
          {exam && (
            <Countdown
              e={exam}
              course={c.name}
              pace={v.student ? await paceOf(exam.planId, exam.day, t, v.done) : null}
            />
          )}
          {pin && (
            <div className="cin">
              <Ic n="pin" />
              <div>
                <b>
                  <Bd>{pin.title}</Bd>
                </b>
                <div className="sm mut" style={{ whiteSpace: "pre-wrap" }}>
                  {!pin.membersOnly || v.own ? <Bd>{pin.body}</Bd> : "التفاصيل للمشتركين في المادة."}
                </div>
              </div>
            </div>
          )}
        </div>
        <CourseSearch q={q} />
        <SectionList
          t={t}
          v={v}
          q={q}
          plans={plans}
          slug={c.slug}
          bank={bank}
          saves={saves}
          part={Number(sp.part) > 0 ? Math.floor(Number(sp.part)) - 1 : 0}
          open={open}
        />
        {open && <OpenAt id={open} />}
      </section>
      {buyer && (
        <>
          <div className="buybar" style={{ zIndex: 60 }}>
            <div>
              {soon ? (
                <b>المادة تتجهز</b>
              ) : (
                <>
                  <b className="price" style={{ fontSize: 18 }}>
                    <Price c={c} />
                  </b>
                  <div className="xs mut">حتى نهاية الفصل</div>
                </>
              )}
            </div>
            <span className="sp" />
            {soon ? (
              tell("btn pri big")
            ) : (
              <Link className="btn pri big" href={`/checkout/${c.slug}`}>
                اشترك الآن
              </Link>
            )}
          </div>
          <BuyBarOn />
        </>
      )}
    </>
  );
}
/** يرفع زر الواتساب فوق شريط الشراء في الجوال */
const BuyBarOn = () => (
  <style>
    {"@media(max-width:860px){.buybar{display:flex}.fab{bottom:96px}.foot{padding-bottom:180px}}"}
  </style>
);
