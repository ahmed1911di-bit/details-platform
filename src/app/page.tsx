import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Fragment, type ReactNode } from "react";
import { CourseCard } from "@/components/course";
import { FreePick } from "@/components/free-pick";
import { Player } from "@/components/player";
import { Says } from "@/components/says";
import { Pixels } from "@/components/pagetop";
import { Scene } from "@/components/scene";
import { Bd, TypeIcon } from "@/components/ui";
import { db, mediaAssets, testimonials } from "@/db";
import { currentUser } from "@/lib/auth";
import { allCourses, coursesFor, publicTree, viewer } from "@/lib/content";
import { siteUrl } from "@/lib/env";
import { freeN } from "@/lib/fmt";
import { HERO } from "@/lib/labels";
import { siteNow } from "@/lib/home-now";
import { HOME_SECS, HOME_TEXT, homeCourses, PATH_ICONS, type HomeSec } from "@/lib/home";
import { homeStats } from "@/lib/home-stats";

export const metadata: Metadata = { alternates: { canonical: "/" } };
const SITE = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "ديتيلز",
  alternateName: "DETAILS",
  url: siteUrl(),
});
export default async function Home() {
  const user = await currentUser();
  const [own0, all0, { site, home, faq }, says] = await Promise.all([
    coursesFor(user),
    allCourses(),
    siteNow(),
    db.select().from(testimonials).orderBy(desc(testimonials.createdAt)).limit(20),
  ]);
  const card = async (c: (typeof all0)[number]) => ({ c, t: await publicTree(c), v: await viewer(c.id) });
  const own1 = await Promise.all(own0.map(card)),
    member = own1.some((x) => x.v.student);
  // المشترك يشوف مادته دائمًا، حتى لو ما هي ظاهرة للزوار في الرئيسية
  const ids = homeCourses(
      own1.map((x) => x.c),
      member ? { ...home, noCourse: [] } : home,
    ).map((c) => c.id),
    cards = ids.map((i) => own1.find((x) => x.c.id === i)!);
  const more = member
    ? await Promise.all(
        homeCourses(
          all0.filter((c) => !own0.some((o) => o.id === c.id)),
          home,
        ).map(card),
      )
    : [];
  const [intro] = site.introMediaId
    ? await db.select().from(mediaAssets).where(eq(mediaAssets.id, site.introMediaId))
    : [];
  const video = intro?.status === "ready" ? intro : null;
  const free = cards.map(({ c, t }) => ({ c, n: t.items.filter((i) => i.live && i.isFree).length }));
  const pick =
    home.hero.free && !member && free.some((x) => x.n)
      ? free.map(({ c, n }) => ({
          slug: c.slug,
          position: c.position,
          name: c.name,
          nameAr: c.nameAr,
          note: n ? freeN(n) : "ما نزل درس مجاني للحين",
          has: n > 0,
        }))
      : null;
  const contact = user?.phone ?? user?.email ?? "",
    hid = new Set(home.off),
    title = (k: HomeSec) => home.titles[k] || HOME_SECS[k].title,
    rows = (k: "steps" | "path" | "join") => (home[k].length ? home[k] : HOME_TEXT[k]);
  const stat = !hid.has("stats") ? await homeStats(all0) : [];
  /** كل قسم لحاله. فاضي = ما عنده شي يعرضه لهذا الزائر */
  const secs: Record<HomeSec, ReactNode> = {
    says: says.length > 0 && <Says title={title("says")} list={says.map((s) => s.text)} />,
    courses: cards.length > 0 && (
      <section className="hsec" id="courses">
        <div className="wrap">
          <h2>{member && !home.titles.courses ? "مادتك" : title("courses")}</h2>
          <div className="grid g3">
            {cards.map((x) => (
              <CourseCard key={x.c.id} {...x} contact={contact} />
            ))}
          </div>
        </div>
      </section>
    ),
    stats: stat.length > 0 && (
      <section className="hsec">
        <div className="wrap">
          <h2>{title("stats")}</h2>
          <dl className="hstat">
            {stat.map(([n, l]) => (
              <div key={l}>
                <dt>{l}</dt>
                <dd>{n}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    ),
    steps: (
      <section className="hsec steps">
        <div className="wrap">
          <h2>{title("steps")}</h2>
          <ol>
            {rows("steps").map(({ t, d }, k) => (
              <li key={k}>
                <span className="stn">{k + 1}</span>
                <h3>
                  <Bd>{t}</Bd>
                </h3>
                <p>
                  <Bd>{d}</Bd>
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    ),
    path: (
      <section className="hsec path">
        <div className="wrap">
          <h2>{title("path")}</h2>
          <ul>
            {rows("path").map(({ t, d }, k) => (
              <li key={k}>
                <TypeIcon t={PATH_ICONS[k]} />
                <div>
                  <h3>
                    <Bd>{t}</Bd>
                  </h3>
                  <p>
                    <Bd>{d}</Bd>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>
    ),
    about: site.aboutShort && (
      <section className="hsec abt">
        <div className="wrap meet">
          <h2>{home.titles.about || (site.teacher ? `مين ${site.teacher}؟` : "مين يشرح؟")}</h2>
          <p>
            <Bd>{site.aboutShort}</Bd>
          </p>
          <Link className="btn" href="/about">
            اقرأ أكثر
          </Link>
        </div>
      </section>
    ),
    join: !member && (
      <div>
        <h2>{title("join")}</h2>
        <ol className="join">
          {rows("join").map(({ t, d }, k) => (
            <li key={k}>
              <b>{t}</b> <Bd>{d}</Bd>
            </li>
          ))}
        </ol>
      </div>
    ),
    faq: faq.length > 0 && (
      <div>
        <h2>{title("faq")}</h2>
        {faq.map((f) => (
          <details className="faq" key={f.q}>
            <summary>
              <span>
                <Bd>{f.q}</Bd>
              </span>
            </summary>
            <p>
              <Bd>{f.a}</Bd>
            </p>
          </details>
        ))}
      </div>
    ),
    more: more.length > 0 && (
      <section className="hsec">
        <div className="wrap">
          <h2>{title("more")}</h2>
          <div className="grid g3">
            {more.map((x) => (
              <CourseCard key={x.c.id} {...x} contact={contact} />
            ))}
          </div>
        </div>
      </section>
    ),
    last: !member && (
      <section className="hsec last">
        <div className="wrap">
          <div className="fin">
            <h2>{title("last")}</h2>
            <p>
              <Bd>{home.last.d || HOME_TEXT.last}</Bd>
            </p>
            <a className="btn pri big" href={home.hero.to || "#courses"}>
              {home.last.btn || home.hero.btn || HOME_TEXT.btn}
            </a>
          </div>
        </div>
      </section>
    ),
  };
  const show = home.order.filter((k) => !hid.has(k) && secs[k]),
    half = (k?: HomeSec) => k === "join" || k === "faq";
  return (
    <>
      {/* اسم الموقع اللي يعرضه قوقل فوق النتيجة */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: SITE }} />
      <section className="hero3">
        <Pixels />
        <div className="wrap">
          <div>
            <h1>
              {(site.heroTitle || HERO.title)
                .split("\n")
                .filter(Boolean)
                .map((l, k) => (
                  <span key={k} className={k ? "hl" : ""}>
                    <Bd>{l}</Bd>
                  </span>
                ))}
            </h1>
            <p className="lead">
              <Bd>{site.heroText || HERO.text}</Bd>
            </p>
            <div className="row">
              {member ? (
                <Link className="btn pri big" href="/my">
                  أكمل مذاكرتك
                </Link>
              ) : (
                <a className="btn pri big" href={home.hero.to || "#courses"}>
                  {home.hero.btn || HOME_TEXT.btn}
                </a>
              )}
              {pick && <FreePick list={pick} />}
            </div>
            <p className="for">
              <Bd>{home.hero.line || HOME_TEXT.line}</Bd>
            </p>
          </div>
          {video && site.introAt !== "own" ? (
            <div className="hvid">
              <Player source={{ introId: video.id }} title="مقطع تعريفي" duration={video.durationSec} />
            </div>
          ) : home.hero.pic ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="hpic" src={`/api/pic/${home.hero.pic}`} alt="" />
          ) : (
            <Scene play={pick && <FreePick list={pick} play />} />
          )}
        </div>
      </section>

      {video && site.introAt === "own" && (
        <section className="hsec vid">
          <div className="wrap">
            <h2>تعرّف على ديتيلز</h2>
            <Player source={{ introId: video.id }} title="مقطع تعريفي" duration={video.durationSec} />
          </div>
        </section>
      )}

      {show.map((k, n) => {
        if (!half(k)) return <Fragment key={k}>{secs[k]}</Fragment>;
        // «كيف تشترك» والأسئلة جنب بعض إذا كانوا ورا بعض
        if (half(show[n - 1])) return null;
        return (
          <section className="hsec" key={k}>
            <div className="wrap joinf">
              {secs[k]}
              {half(show[n + 1]) && secs[show[n + 1]]}
            </div>
          </section>
        );
      })}
    </>
  );
}
