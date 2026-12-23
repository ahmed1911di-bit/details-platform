import type { Metadata } from "next";
import Link from "next/link";
import { Bd, Ic, shortName } from "@/components/ui";
import { allCourses } from "@/lib/content";
import { getSettings } from "@/lib/settings";
export const metadata: Metadata = { title: "من أنا", description: "تعريف بمدرّس مواد Java في ديتيلز.", alternates: { canonical: "/about" } };
export default async function About() {
  const [{ site }, courses] = await Promise.all([getSettings(), allCourses()]);
  return (
    <section className="band"><div className="wrap grid g2" style={{ alignItems: "start" }}><div><h1>{site.teacher || "من أنا"}</h1>
      {site.bio ? <div className="prose"><Bd>{site.bio}</Bd></div> : <p>أشرح مواد Java لطلاب كلية علوم الحاسب والمعلومات في جامعة الإمام محمد بن سعود الإسلامية: الفكرة ببساطة، ثم حل أسئلة بنفس نمط اللاب والاختبار، وكل Chapter مربوط باختباراته السابقة.</p>}</div>
      <div className="stackg"><h2 style={{ margin: 0 }}>المواد اللي أدرّسها</h2>{courses.map((c) => <Link key={c.id} className="card row" href={`/courses/${c.slug}`} style={{ color: "var(--ink)" }}><span className="cico t-exam" style={{ width: 44, height: 44 }}>{shortName(c.name)}</span><div style={{ flex: 1 }}><b><Bd>{c.name}</Bd></b><div className="xs mut"><bdi className="mono">{c.code}</bdi> · {c.nameAr}</div></div><Ic n="next" /></Link>)}</div></div></section>
  );
}
