import type { Metadata } from "next";
import { Downloads } from "@/components/offline";
import { PageTop } from "@/components/pagetop";
export const metadata: Metadata = { title: "المقاطع المحمّلة", robots: { index: false } };

/** تنحفظ نسخة منها في الجهاز، فما فيها أي شي يحتاج السيرفر */
export default function Page() {
  return (
    <>
      <PageTop art="play" title="المقاطع المحمّلة" sub="محفوظة داخل الموقع في هذا الجهاز، وتشتغل بدون نت." />
      <section className="band">
        <div className="wrap stackg">
          <Downloads />
        </div>
      </section>
    </>
  );
}
