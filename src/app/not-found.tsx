import type { Metadata } from "next";
import Link from "next/link";
import { CourseIcon } from "@/components/cover";
import { Bd, Ic, Lock } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import { coursesFor } from "@/lib/content";
export const metadata: Metadata = { title: "الصفحة غير موجودة", robots: { index: false } };
export default async function NotFound() {
  const list = await coursesFor(await currentUser()).catch(() => []);
  return (
    <Lock icon="search" title="ما لقينا هذه الصفحة">
      <p className="mut">ممكن الرابط قديم أو انحذف المحتوى.</p>
      {list.length > 0 && (
        <div className="fpick lost">
          {list.map((c) => (
            <Link key={c.id} href={`/courses/${c.slug}`}>
              <CourseIcon c={c} />
              <span>
                <b>
                  <Bd>{c.name}</Bd>
                </b>
                <span className="sm mut">{c.nameAr}</span>
              </span>
              <Ic n="next" />
            </Link>
          ))}
        </div>
      )}
      <div className="row" style={{ justifyContent: "center", marginTop: 16 }}>
        <Link className="btn pri" href="/">
          الرئيسية
        </Link>
        <Link className="btn" href="/contact">
          تواصل
        </Link>
      </div>
    </Lock>
  );
}
