import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { CourseCard } from "@/components/course";
import { Player } from "@/components/player";
import { TryIt } from "@/components/try-it";
import { Bd, TypeIcon, type ItemKind } from "@/components/ui";
import { db, mediaAssets, testimonials } from "@/db";
import { currentUser } from "@/lib/auth";
import { coursesFor, publicTree, viewer } from "@/lib/content";
import { isProd } from "@/lib/env";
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
const SAMPLE = [1, 2, 3].map((n) => ({ id: `s${n}`, name: "اسم الطالب", text: "هنا يطلع رأي الطالب. هذا نص مؤقت عشان تشوف شكل البطاقة، ويختفي أول ما تضيف رأي حقيقي." }));

export default async function Home() {
  const user = await currentUser();
  const [courses, { site, faq }, says] = await Promise.all([coursesFor(user), getSettings(), db.select().from(testimonials).orderBy(desc(testimonials.createdAt)).limit(9)]);
  const cards = await Promise.all(courses.map(async (c) => ({ c, t: await publicTree(c), v: await viewer(c.id) })));
  const [intro] = site.introMediaId ? await db.select().from(mediaAssets).where(eq(mediaAssets.id, site.introMediaId)) : [];
  const video = intro?.status === "ready" ? intro : null, member = cards.some((x) => x.v.student);
  const free = cards.flatMap((x) => x.t.items).find((i) => i.live && i.isFree && i.type === "video") ?? cards.flatMap((x) => x.t.items).find((i) => i.live && i.isFree);
  const sample = !says.length && !isProd(), list = sample ? SAMPLE : says;
  return (
    <>
      <section className="band hero2"><div className="wrap">
        <div><h1>تفهم Java خطوة بخطوة، من أول محاضرة إلى الفاينل</h1>
          <p className="lead">شروحات لطلاب كلية الحاسب في جامعة الإمام. كل تشابتر معه شرحه ولاباته وتدريباته وأسئلة اختباراته السابقة.</p>
          <div className="row">{member ? <Link className="btn pri big" href="/my">أكمل مذاكرتك</Link> : <a className="btn pri big" href="#courses">اختر مادتك</a>}{free && !member && <Link className="btn big" href={`/lesson/${free.id}`}>شاهد درس مجاني</Link>}</div></div>
        {video ? <div className="hvid"><Player source={{ introId: video.id }} title="مقطع تعريفي" duration={video.durationSec} /></div> : <TryIt />}
      </div></section>

      {list.length > 0 && <section className="says"><div className="wrap"><div className="row"><h2>آراء الطلاب</h2>{sample && <span className="chip warn">نموذج</span>}</div>
        <div className="sayl" tabIndex={0} role="region" aria-label="آراء الطلاب">{list.map((s) => <figure key={s.id} className={sample ? "smp" : ""}><blockquote><Bd>{s.text}</Bd></blockquote><figcaption><Bd>{s.name}</Bd></figcaption></figure>)}</div></div></section>}

      <section className="band" id="courses"><div className="wrap"><h2>{member ? "مادتك" : "المواد"}</h2><div className="grid g3">{cards.map((x) => <CourseCard key={x.c.id} {...x} />)}</div></div></section>

      <section className="band path"><div className="wrap"><h2>كل تشابتر تمشي فيه بهالترتيب</h2>
        <ol>{PATH.map(([t, h, d]) => <li key={h}><TypeIcon t={t} /><div><h3>{h}</h3><p>{d}</p></div></li>)}</ol>
        <p className="also">وبعد كل تشابتر اختبار قصير يتصحح على طول، وقبل كل اختبار خطة مذاكرة. وإذا وقفت عند نقطة، سؤالك يوصل المدرّس مع الدقيقة.</p></div></section>

      {video && <section className="band"><div className="wrap tryw"><div><h2>جرّب سؤال من أسئلتنا</h2><p className="mut">هذا نوع «أكمل الكود». في الموقع تكتب الجواب بنفسك ويتصحح على طول.</p></div><TryIt /></div></section>}

      {site.aboutShort && <section className="band"><div className="wrap meet"><h2>{site.teacher ? `مدرّسك ${site.teacher}` : "تعرّف على مدرّسك"}</h2><p><Bd>{site.aboutShort}</Bd></p><Link className="btn" href="/about">اقرأ أكثر</Link></div></section>}

      <section className="band"><div className="wrap joinf">
        {!member && <div><h2>كيف تشترك</h2><ol className="join">{JOIN.map(([t, d]) => <li key={t}><b>{t}</b> <Bd>{d}</Bd></li>)}</ol></div>}
        {faq.length > 0 && <div><h2>أسئلة شائعة</h2>{faq.map((f) => <details className="faq" key={f.q}><summary><span><Bd>{f.q}</Bd></span></summary><p><Bd>{f.a}</Bd></p></details>)}</div>}
      </div></section>
    </>
  );
}
