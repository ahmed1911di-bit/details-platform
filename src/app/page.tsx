import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { CourseCard } from "@/components/course";
import { Player } from "@/components/player";
import { Says } from "@/components/says";
import { Scene } from "@/components/scene";
import { Bd, TypeIcon, type ItemKind } from "@/components/ui";
import { db, mediaAssets, testimonials } from "@/db";
import { currentUser } from "@/lib/auth";
import { allCourses, coursesFor, publicTree, viewer } from "@/lib/content";
import { isProd } from "@/lib/env";
import { HERO } from "@/lib/labels";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { alternates: { canonical: "/" } };
/** نفس ترتيب المجلدات داخل كل تشابتر */
const PATH: [ItemKind, string, string][] = [
  ["video", "شرح التشابتر", "مقسّم على أجزاء، وكل جزء يشرح فكرة وحدة على كود."],
  ["code", "اللابات", "ورقة اللاب، وبعدها فيديو الحل. حاول بنفسك قبل ما تشوفه."],
  ["pdf", "التدريبات", "أسئلة إضافية على الأفكار اللي ما تغطيها اللابات."],
  ["exam", "الاختبارات السابقة", "أسئلة التشابتر من الاختبارات السابقة، ومعها الحل."],
];
const JOIN = [["سجّل", "باسمك وجوالك وبريدك."], ["ادفع", "بمدى أو Apple Pay أو البطاقة، لوحدك أو مع مجموعة بسعر أقل."], ["ابدأ", "تنفتح لك المادة، وتكمل من أي جهاز من نفس الدقيقة."]];
/** نماذج واضحة أنها نماذج: تظهر في نسخة التجربة لين تنضاف أول آراء حقيقية */
const SAMPLE = ["هنا يطلع رأي الطالب. هذا نص مؤقت.", "الرأي القصير يطلع بهالشكل.", "والرأي الطويل يطلع كذا: سطرين أو ثلاثة عن الشرح أو اللابات أو الاختبارات. تختفي هالنماذج أول ما تنضاف آراء حقيقية."];

export default async function Home() {
  const user = await currentUser();
  const [own, all, { site, faq }, says] = await Promise.all([coursesFor(user), allCourses(), getSettings(), db.select().from(testimonials).orderBy(desc(testimonials.createdAt)).limit(20)]);
  const card = async (c: (typeof all)[number]) => ({ c, t: await publicTree(c), v: await viewer(c.id) });
  const cards = await Promise.all(own.map(card)), member = cards.some((x) => x.v.student);
  const more = member ? await Promise.all(all.filter((c) => !own.some((o) => o.id === c.id)).map(card)) : [];
  const [intro] = site.introMediaId ? await db.select().from(mediaAssets).where(eq(mediaAssets.id, site.introMediaId)) : [];
  const video = intro?.status === "ready" ? intro : null;
  const free = cards.flatMap((x) => x.t.items).find((i) => i.live && i.isFree && i.type === "video") ?? cards.flatMap((x) => x.t.items).find((i) => i.live && i.isFree);
  const sample = !says.length && !isProd(), list = sample ? SAMPLE : says.map((s) => s.text);
  return (
    <>
      <section className="hero3"><div className="wrap">
        <div><h1><Bd>{site.heroTitle || HERO.title}</Bd></h1><p className="lead"><Bd>{site.heroText || HERO.text}</Bd></p>
          <div className="row">{member ? <Link className="btn pri big" href="/my">أكمل مذاكرتك</Link> : <a className="btn pri big" href="#courses">شوف المواد</a>}{free && !member && <Link className="btn big ghost" href={`/lesson/${free.id}`}>جرّب درس مجاني</Link>}</div>
          <p className="for">لطلاب كلية الحاسب في جامعة الإمام</p></div>
        {video ? <div className="hvid"><Player source={{ introId: video.id }} title="مقطع تعريفي" duration={video.durationSec} /></div> : <Scene />}
      </div></section>

      {list.length > 0 && <Says list={list} sample={sample} />}

      <section className="band" id="courses"><div className="wrap"><h2>{member ? "مادتك" : "المواد"}</h2><div className="grid g3">{cards.map((x) => <CourseCard key={x.c.id} {...x} />)}</div></div></section>

      <section className="band path"><div className="wrap"><h2>وش تلقى في كل تشابتر</h2>
        <ol>{PATH.map(([t, h, d]) => <li key={h}><TypeIcon t={t} /><div><h3>{h}</h3><p>{d}</p></div></li>)}</ol>
        <p className="also">ومعها اختبار قصير يتصحح على طول، وخطة مذاكرة قبل كل اختبار، ومكان تسأل فيه تحت كل درس.</p></div></section>

      {site.aboutShort && <section className="band"><div className="wrap meet"><h2>{site.teacher ? `مين ${site.teacher}؟` : "مين يشرح؟"}</h2><p><Bd>{site.aboutShort}</Bd></p><Link className="btn" href="/about">اقرأ أكثر</Link></div></section>}

      <section className="band"><div className="wrap joinf">
        {!member && <div><h2>كيف تشترك</h2><ol className="join">{JOIN.map(([t, d]) => <li key={t}><b>{t}</b> <Bd>{d}</Bd></li>)}</ol></div>}
        {faq.length > 0 && <div><h2>أسئلة شائعة</h2>{faq.map((f) => <details className="faq" key={f.q}><summary><span><Bd>{f.q}</Bd></span></summary><p><Bd>{f.a}</Bd></p></details>)}</div>}
      </div></section>

      {more.length > 0 && <section className="band"><div className="wrap"><h2>مواد ثانية</h2><p className="mut">تقدر تشترك فيها من الحين إذا حاب تبدأ بدري.</p><div className="grid g3">{more.map((x) => <CourseCard key={x.c.id} {...x} />)}</div></div></section>}
    </>
  );
}
