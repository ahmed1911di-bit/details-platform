import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { CourseCard } from "@/components/course";
import { Player } from "@/components/player";
import { Bd, Ic } from "@/components/ui";
import { db, mediaAssets, testimonials } from "@/db";
import { allCourses, publicTree, viewer } from "@/lib/content";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { alternates: { canonical: "/" } };
const STEPS = [["سجّل", "برقم جوالك أو بريدك، ويوصلك رمز تحقق خلال ثوانٍ. بدون كلمة مرور."], ["ادفع", "بمدى أو Apple Pay أو البطاقة، عبر بوابة دفع سعودية."], ["ابدأ فورًا", "تنفتح المادة كاملة، وتكمل من جوالك أو جهازك من نفس الدقيقة."]];

export default async function Home() {
  const [courses, { site, faq }, says] = await Promise.all([allCourses(), getSettings(), db.select().from(testimonials).orderBy(desc(testimonials.createdAt)).limit(6)]);
  const cards = await Promise.all(courses.map(async (c) => ({ c, t: await publicTree(c), v: await viewer(c.id) })));
  const [intro] = site.introMediaId ? await db.select().from(mediaAssets).where(eq(mediaAssets.id, site.introMediaId)) : [];
  const free = cards.flatMap((x) => x.t.items).find((i) => i.live && i.isFree);
  return (
    <>
      <section className="band"><div className="wrap hero">
        <div><span className="chip pri" style={{ marginBottom: 14, whiteSpace: "normal" }}>لطلاب علوم الحاسب في جامعة الإمام</span>
          <h1>شروحات Java الجامعية، مرتبة في مكان واحد</h1>
          <p className="lead">اشترك في المادة وتنفتح لك دروسها ولاباتها وحلول اختباراتها السابقة حتى نهاية الفصل. تابع تقدّمك، وارجع لآخر دقيقة وقفت عندها.</p>
          <div className="row"><a className="btn pri big" href="#courses">تصفّح المواد</a>{free && <Link className="btn big" href={`/lesson/${free.id}`}>شاهد المحتوى المجاني</Link>}</div></div>
        <div className="hpic" aria-hidden="true">
          {[[6, 4, 14], [22, 0, 10], [48, 2, 12], [70, 6, 9], [88, 1, 8], [2, 30, 8], [92, 40, 10]].map(([t, l, s]) => <i key={`${t}${l}`} className="pix" style={{ top: `${t}%`, left: `${l}%`, width: s, height: s }} />)}
          <div className="phone"><div className="mini"><div className="scr" style={{ height: 132 }}>&lt;T extends Comparable&lt;T&gt;&gt;<br />T max(T a, T b) {"{"}<br />&nbsp;&nbsp;return a.compareTo(b) &gt;= 0<br />&nbsp;&nbsp;&nbsp;&nbsp;? a : b;<br />{"}"}</div></div>
            {["فيديوهات الشرح بالأجزاء", "اللابات مع ملفات الحل", "اختبارات قصيرة بمؤقت", "بنك الاختبارات السابقة"].map((x) => <div key={x} className="row sm"><Ic n="check" c="donec" /> {x}</div>)}</div></div>
      </div></section>
      <section className="band" id="courses" style={{ paddingTop: 0 }}><div className="wrap"><h2>المواد</h2><div className="grid g3">{cards.map((x) => <CourseCard key={x.c.id} {...x} />)}</div></div></section>
      <section className="band" style={{ background: "var(--card)", borderBlock: "1px solid var(--line)" }}><div className="wrap"><h2>كيف يعمل الموقع</h2><div className="grid g3 steps">{STEPS.map(([t, d], i) => <div className="step" key={t}><b className="n">{i + 1}</b><div><h3>{t}</h3><p className="mut">{d}</p></div></div>)}</div></div></section>
      {(intro?.status === "ready" || site.aboutShort) && <section className="band"><div className={`wrap grid ${intro?.status === "ready" ? "g2" : ""}`} style={{ alignItems: "center" }}><div><h2>تعرّف على مدرّسك</h2><p className="mut"><Bd>{site.aboutShort}</Bd></p><Link className="btn" href="/about">اقرأ أكثر</Link></div>{intro?.status === "ready" && <Player source={{ introId: intro.id }} title="مقطع تعريفي" duration={intro.durationSec} />}</div></section>}
      {says.length > 0 && <section className="band" style={{ paddingTop: 0 }}><div className="wrap"><h2>آراء الطلاب</h2><div className="grid g3">{says.map((s) => <figure className="card quote" key={s.id} style={{ margin: 0 }}><blockquote style={{ margin: 0 }}><Bd>{s.text}</Bd></blockquote><figcaption className="who"><span className="av" aria-hidden="true">{s.name[0]}</span><span className="sm mut">{s.name}</span></figcaption></figure>)}</div></div></section>}
      {faq.length > 0 && <section className="band"><div className="wrap" style={{ maxWidth: 820 }}><h2>أسئلة شائعة</h2>{faq.map((f) => <details className="faq" key={f.q}><summary><span><Bd>{f.q}</Bd></span></summary><p><Bd>{f.a}</Bd></p></details>)}</div></section>}
    </>
  );
}
