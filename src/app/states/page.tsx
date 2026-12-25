import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { LoginForm } from "@/components/login";
import { QuestionCard } from "@/components/my-question";
import { PageTop } from "@/components/pagetop";
import { PayState, PayWait } from "@/components/pay-state";
import { NotifRow } from "@/components/shell";
import { Empty } from "@/components/ui";
import { VideoState } from "@/components/video-state";
import { NotifyMe, OutcomeNote } from "@/components/waitlist";
import { isProd } from "@/lib/env";
import {
  MOCK_COURSE as C,
  MOCK_LOGIN,
  MOCK_NOTIFS,
  MOCK_OUTCOMES,
  MOCK_PAY,
  MOCK_QUESTIONS,
  MOCK_VIDEO,
} from "@/mock/states";
export const metadata: Metadata = { title: "معرض الحالات", robots: { index: false, follow: false } };

const Group = ({ t, d, children }: { t: string; d: string; children: ReactNode }) => (
  <section className="stackg stg">
    <div>
      <h2>{t}</h2>
      <p className="mut" style={{ margin: 0 }}>
        {d}
      </p>
    </div>
    <div className="grid g2">{children}</div>
  </section>
);
/** inert: عرض فقط، ما ينضغط ولا يرسل شيء */
const One = ({ l, w, live, children }: { l: string; w: string; live?: boolean; children: ReactNode }) => (
  <figure className="st1">
    <figcaption>
      <b>{l}</b>
      <span className="xs mut">{w}</span>
    </figcaption>
    <div inert={!live}>{children}</div>
  </figure>
);
/** لمبرمج الباك إند: كل حالة في الواجهة تعتمد على رد الخادم، ببيانات وهمية من src/mock */
export default function States() {
  if (isProd()) notFound();
  return (
    <>
      <PageTop
        art="code"
        title="معرض الحالات"
        sub="لمبرمج الباك إند. كل الشاشات هنا ببيانات وهمية، وما ترسل شيئًا."
      />
      <div className="band">
        <div className="wrap stackg" style={{ gap: 44 }}>
          <Group t="رمز التحقق" d="نفس نموذج الدخول، واقف على كل خطوة.">
            {MOCK_LOGIN.map((x) => (
              <One key={x.label} l={x.label} w={x.when}>
                <LoginForm next="" start="up" sample={x.sample} trial={false} />
              </One>
            ))}
          </Group>
          <Group t="الدفع" d="صفحة /checkout/result حسب حالة الطلب.">
            <One l="ينتظر تأكيد البوابة" w="order.status = pending">
              <PayWait slow={false} slug={C.slug} />
            </One>
            <One l="طوّل الانتظار" w="بعد 8 محاولات orderStatus">
              <PayWait slow slug={C.slug} />
            </One>
            {MOCK_PAY.map((x) => (
              <One key={x.kind} l={x.label} w={x.when}>
                <PayState kind={x.kind} course={C.name} slug={C.slug} until={C.until} />
              </One>
            ))}
          </Group>
          <Group t="مشغّل الفيديو" d="رد عملية video. الحماية نفسها في الخادم، والواجهة تعرض الحالة بس.">
            {MOCK_VIDEO.map((x) => (
              <One key={x.status} l={`status ${x.status}`} w={x.when}>
                <div className="player" dir="ltr">
                  <VideoState status={x.status} message={x.message} />
                </div>
              </One>
            ))}
          </Group>
          <Group t="الإشعارات" d="نوع لكل إشعار، والجديد عليه لون.">
            <One l="القائمة" w="جدول notifications">
              <div className="card" style={{ padding: 0, overflow: "hidden" }}>
                {MOCK_NOTIFS.map((n) => (
                  <NotifRow key={n.id} n={n} />
                ))}
              </div>
            </One>
            <One l="فاضية" w="ما فيه صفوف">
              <Empty>ما عندك إشعارات للحين.</Empty>
            </One>
          </Group>
          <Group t="أسئلة الطالب" d="صفحة /questions.">
            {MOCK_QUESTIONS.map((q) => (
              <One key={q.id} l={`status: ${q.status}`} w={q.answer ? "ومعه جواب" : "بدون جواب"}>
                <QuestionCard q={q} />
              </One>
            ))}
          </Group>
          <Group t="نماذج ما لها خادم للحين" d="ردود الدوال في src/integrations.">
            {MOCK_OUTCOMES.map((x) => (
              <One key={x.label} l={x.label} w={`state: ${x.r.state}`}>
                <OutcomeNote r={x.r} />
              </One>
            ))}
            <One l="جرّبه" w="joinWaitlist" live>
              <NotifyMe courseId="mock" course={C.name} />
            </One>
          </Group>
          <Group t="تحميل وخطأ" d="هيكل التحميل، وصفحة فاضية.">
            <One l="تحميل" w="loading.tsx">
              <div className="stackg">
                <div className="sk" style={{ height: 38, width: 200 }} />
                <div className="sk" style={{ height: 120 }} />
              </div>
            </One>
            <One l="انقطع النت" w="تنبيه أعلى الصفحة">
              <div className="alert bad">ما فيه اتصال بالإنترنت. بنرجع نحدّث الصفحة لما يرجع.</div>
            </One>
          </Group>
        </div>
      </div>
    </>
  );
}
