"use client";
import { Lock } from "@/components/ui";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <Lock icon="x" title="صار خطأ عندنا">
      <p className="mut">ما قدرنا نفتح الصفحة. حاول مرة ثانية، وإذا تكرر تواصل معنا.</p>
      <button type="button" className="btn pri" onClick={reset}>
        إعادة المحاولة
      </button>
    </Lock>
  );
}
