import { PageTop } from "@/components/pagetop";
import type { Metadata } from "next";
import Link from "next/link";
import { ContactForm } from "@/components/contact";
import { Ic } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import type { IconName } from "@/components/icons";
import { getSettings } from "@/lib/settings";
export const metadata: Metadata = {
  title: "تواصل",
  description: "تواصل مع ديتيلز للاستفسار عن الاشتراك أو الدفع أو المحتوى.",
  alternates: { canonical: "/contact" },
};
export default async function Contact() {
  const [{ site: s }, user] = await Promise.all([getSettings(), currentUser()]);
  const show = (u: string) => u.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "");
  const rows = (
    [
      ["wa", "واتساب", s.whatsapp && `+${s.whatsapp}`, `https://wa.me/${s.whatsapp}`],
      ["mail", "البريد", s.email, `mailto:${s.email}`],
      ["users", "تيليجرام", show(s.telegram), s.telegram],
      ["mega", "إكس", show(s.x), s.x],
    ] as [IconName, string, string, string][]
  ).filter((r) => r[2]);
  const help: [IconName, string, string, string][] = [
    ["note", "سؤال على درس", "اكتبه تحت الدرس نفسه، وتلقى جوابه في «أسئلتي».", "/questions"],
    ["lock", "ما تقدر تدخل حسابك", "غيّر كلمة المرور برمز يوصلك.", "/login"],
    ["undo", "تبي تسترجع مبلغك", "اقرأ الشروط أول، ثم أرسل لنا رقم الفاتورة.", "/legal/refund"],
    ["tag", "تدور فاتورتك", "كل فواتيرك في «حسابي».", "/account"],
  ];
  return (
    <>
      <PageTop art="chat" title="تواصل" sub="للاستفسار عن الاشتراك، أو مشكلة في الدفع أو المحتوى." />
      <section className="band">
        <div className="wrap stackg" style={{ maxWidth: 860 }}>
          {rows.length > 0 && (
            <div className="grid g2">
              {rows.map(([i, l, v, h]) => (
                <a
                  key={l}
                  className="card row"
                  href={h}
                  target="_blank"
                  rel="noopener"
                  style={{ color: "var(--ink)" }}
                >
                  <span className="tic t-text">
                    <Ic n={i} />
                  </span>
                  <div style={{ flex: 1 }}>
                    <b>{l}</b>
                    <div className="sm mut">
                      <bdi dir="ltr">{v}</bdi>
                    </div>
                  </div>
                  <Ic n="next" />
                </a>
              ))}
            </div>
          )}
          <ContactForm
            whatsapp={s.whatsapp}
            email={s.email}
            name={user?.name ?? ""}
            contact={user?.phone ?? user?.email ?? ""}
          />
          <div>
            <h2 style={{ fontSize: 20 }}>يمكن تلقى حلك هنا</h2>
            <div className="grid g2">
              {help.map(([i, t, d, h]) => (
                <Link key={t} className="card row" href={h} style={{ color: "var(--ink)" }}>
                  <span className="tic t-exam">
                    <Ic n={i} />
                  </span>
                  <div style={{ flex: 1 }}>
                    <b>{t}</b>
                    <div className="sm mut">{d}</div>
                  </div>
                  <Ic n="next" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
