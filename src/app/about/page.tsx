import type { Metadata } from "next";
import Link from "next/link";
import { Bd, Ic, Sections, shortName } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import { coursesFor } from "@/lib/content";
import { getSettings } from "@/lib/settings";
export const metadata: Metadata = { title: "من أنا", description: "تعريف بمدرّس مواد Java في ديتيلز.", alternates: { canonical: "/about" } };
export default async function About() {
  const [{ site }, courses] = await Promise.all([getSettings(), currentUser().then(coursesFor)]);
  return (
    <section className="band"><div className="wrap about">
      <div><h1>{site.teacher ? `أهلًا، أنا ${site.teacher}` : "من أنا"}</h1><Sections>{site.bio || "أشرح مواد Java لطلاب كلية الحاسب في جامعة الإمام."}</Sections></div>
      <aside><h2>{courses.length > 1 ? "المواد اللي أدرّسها" : "مادتك"}</h2>{courses.map((c) => <Link key={c.id} className="crow" href={`/courses/${c.slug}`}><span className="cico t-exam">{shortName(c.name)}</span><span><b><Bd>{c.name}</Bd></b><small>{c.nameAr}</small></span><Ic n="next" /></Link>)}
        <Link className="btn" href="/contact">تواصل معي</Link></aside></div></section>
  );
}
