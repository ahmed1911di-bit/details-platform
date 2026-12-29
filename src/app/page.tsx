import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { CourseCard } from "@/components/course";
import { FreePick } from "@/components/free-pick";
import { Player } from "@/components/player";
import { Says } from "@/components/says";
import { Pixels } from "@/components/pagetop";
import { Scene } from "@/components/scene";
import { Bd, TypeIcon, type ItemKind } from "@/components/ui";
import { db, mediaAssets, testimonials } from "@/db";
import { currentUser } from "@/lib/auth";
import { allCourses, coursesFor, publicTree, viewer } from "@/lib/content";
import { siteUrl } from "@/lib/env";
import { freeN } from "@/lib/fmt";
import { HERO } from "@/lib/labels";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { alternates: { canonical: "/" } };
const SITE = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "ديتيلز",
  alternateName: "DETAILS",
  url: siteUrl(),
});
const PATH: [ItemKind, string, string][] = [
  ["video", "شرح بالفيديو", "مقسّم على أجزاء، وكل جزء يشرح فكرة على كود."],
  ["code", "اللابات", "ورقة اللاب وفيديو حله. حاول بنفسك قبل ما تشوفه."],
  ["pdf", "تدريبات", "أسئلة على الأفكار اللي ما تغطيها اللابات."],
  ["exam", "اختبارات سابقة", "أسئلة من اختبارات سابقة ومعها حلها."],
];
/** كيف تذاكر معنا */
const STEPS = [
  ["شوف شرح الدرس", "مقاطع مقسّمة، وكل مقطع يشرح فكرة على كود."],
  ["تدرّب بالكويز", "أسئلة تكشف لك وش اللي ما ثبت."],
  ["حل اللاب بنفسك", "وبعدها شف فيديو الحل وقارن."],
  ["راجع أخطاءك", "كل سؤال غلطت فيه ينحفظ لك في «أخطائي»."],
];
const JOIN = [
  ["سجّل", "باسمك وجوالك وبريدك."],
  ["ادفع", "بمدى أو Apple Pay أو البطاقة، لوحدك أو مع مجموعة بسعر أقل."],
  ["ابدأ", "تنفتح لك المادة، وتكمل من أي جهاز من نفس الدقيقة."],
];

export default async function Home() {
  const user = await currentUser();
  const [own, all, { site, faq }, says] = await Promise.all([
    coursesFor(user),
    allCourses(),
    getSettings(),
    db.select().from(testimonials).orderBy(desc(testimonials.createdAt)).limit(20),
  ]);
  const card = async (c: (typeof all)[number]) => ({ c, t: await publicTree(c), v: await viewer(c.id) });
  const cards = await Promise.all(own.map(card)),
    member = cards.some((x) => x.v.student);
  const more = member ? await Promise.all(all.filter((c) => !own.some((o) => o.id === c.id)).map(card)) : [];
  const [intro] = site.introMediaId
    ? await db.select().from(mediaAssets).where(eq(mediaAssets.id, site.introMediaId))
    : [];
  const video = intro?.status === "ready" ? intro : null;
  const free = cards.map(({ c, t }) => ({ c, n: t.items.filter((i) => i.live && i.isFree).length }));
  const pick =
    !member && free.some((x) => x.n)
      ? free.map(({ c, n }) => ({
          slug: c.slug,
          position: c.position,
          name: c.name,
          nameAr: c.nameAr,
          note: n ? freeN(n) : "ما نزل درس مجاني للحين",
          has: n > 0,
        }))
      : null;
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
                <a className="btn pri big" href="#courses">
                  شوف المواد
                </a>
              )}
              {pick && <FreePick list={pick} />}
            </div>
            <p className="for">لطلاب كلية الحاسب في جامعة الإمام</p>
          </div>
          {video && site.introAt !== "own" ? (
            <div className="hvid">
              <Player source={{ introId: video.id }} title="مقطع تعريفي" duration={video.durationSec} />
            </div>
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

      {says.length > 0 && <Says list={says.map((s) => s.text)} />}

      <section className="hsec" id="courses">
        <div className="wrap">
          <h2>{member ? "مادتك" : "المواد"}</h2>
          <div className="grid g3">
            {cards.map((x) => (
              <CourseCard key={x.c.id} {...x} contact={user?.phone ?? user?.email ?? ""} />
            ))}
          </div>
        </div>
      </section>

      <section className="hsec steps">
        <div className="wrap">
          <h2>كيف تذاكر معنا</h2>
          <ol>
            {STEPS.map(([t, d], k) => (
              <li key={t}>
                <span className="stn">{k + 1}</span>
                <h3>{t}</h3>
                <p>{d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {site.showPath && (
        <section className="hsec path">
          <div className="wrap">
            <h2>وش تلقى في المواد</h2>
            <ul>
              {PATH.map(([t, h, d]) => (
                <li key={h}>
                  <TypeIcon t={t} />
                  <div>
                    <h3>{h}</h3>
                    <p>{d}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {site.aboutShort && (
        <section className="hsec abt">
          <div className="wrap meet">
            <h2>{site.teacher ? `مين ${site.teacher}؟` : "مين يشرح؟"}</h2>
            <p>
              <Bd>{site.aboutShort}</Bd>
            </p>
            <Link className="btn" href="/about">
              اقرأ أكثر
            </Link>
          </div>
        </section>
      )}

      <section className="hsec">
        <div className="wrap joinf">
          {!member && (
            <div>
              <h2>كيف تشترك</h2>
              <ol className="join">
                {JOIN.map(([t, d]) => (
                  <li key={t}>
                    <b>{t}</b> <Bd>{d}</Bd>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {faq.length > 0 && (
            <div>
              <h2>أسئلة شائعة</h2>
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
          )}
        </div>
      </section>

      {more.length > 0 && (
        <section className="hsec">
          <div className="wrap">
            <h2>مواد ثانية</h2>
            <div className="grid g3">
              {more.map((x) => (
                <CourseCard key={x.c.id} {...x} contact={user?.phone ?? user?.email ?? ""} />
              ))}
            </div>
          </div>
        </section>
      )}

      {!member && (
        <section className="hsec last">
          <div className="wrap">
            <div className="fin">
              <h2>جاهز تبدأ؟</h2>
              <p>اختر مادتك، وابدأ من أول درس.</p>
              <a className="btn big" href="#courses">
                شوف المواد
              </a>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
