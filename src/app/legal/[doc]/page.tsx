import { TabLinks } from "@/components/tabs";
import { PageTop } from "@/components/pagetop";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Empty, Sections } from "@/components/ui";
import { currentUser, isStaff } from "@/lib/auth";
import { isProd } from "@/lib/env";
import { getSettings } from "@/lib/settings";
const DOCS = { terms: "الشروط والأحكام", privacy: "سياسة الخصوصية", refund: "سياسة الاسترجاع" } as const;
type P = { params: Promise<{ doc: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { doc } = await params;
  return doc in DOCS ? { title: DOCS[doc as "terms"], alternates: { canonical: `/legal/${doc}` } } : {};
}
export default async function Legal({ params }: P) {
  const { doc } = await params;
  if (!Object.hasOwn(DOCS, doc)) notFound();
  const k = doc as keyof typeof DOCS,
    [{ legal }, user] = await Promise.all([getSettings(), currentUser()]);
  const show = legal[k] && (legal.approved || !isProd() || isStaff(user));
  return (
    <>
      <PageTop art="doc" title={DOCS[k]} />
      <section className="band">
        <div className="wrap" style={{ maxWidth: 860 }}>
          <div style={{ marginBottom: 16 }}>
            <TabLinks
              list={Object.entries(DOCS).map(([x, l]) => ({ href: `/legal/${x}`, label: l, on: x === k }))}
            />
          </div>
          {show && !legal.approved && (
            <div className="alert warn" style={{ marginBottom: 14 }}>
              نسخة أولية قيد المراجعة، ممكن تتعدل قبل الافتتاح.
            </div>
          )}
          {show ? <Sections>{legal[k]}</Sections> : <Empty>النص قيد المراجعة وينزل قبل فتح التسجيل.</Empty>}
        </div>
      </section>
    </>
  );
}
