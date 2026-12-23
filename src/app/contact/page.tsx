import { PageTop } from "@/components/pagetop";
import type { Metadata } from "next";
import { Empty, Ic } from "@/components/ui";
import type { IconName } from "@/components/icons";
import { getSettings } from "@/lib/settings";
export const metadata: Metadata = { title: "تواصل", description: "تواصل مع ديتيلز للاستفسار عن الاشتراك أو الدفع أو المحتوى.", alternates: { canonical: "/contact" } };
export default async function Contact() {
  const { site: s } = await getSettings();
  const show = (u: string) => u.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "");
  const rows = ([["wa", "واتساب", s.whatsapp && `+${s.whatsapp}`, `https://wa.me/${s.whatsapp}`], ["mail", "البريد", s.email, `mailto:${s.email}`], ["users", "تيليجرام", show(s.telegram), s.telegram], ["mega", "إكس", show(s.x), s.x]] as [IconName, string, string, string][]).filter((r) => r[2]);
  return (
    <><PageTop tone={2} art="chat" title="تواصل" sub="للاستفسار عن الاشتراك، أو مشكلة في الدفع أو المحتوى." /><section className="band"><div className="wrap stackg" style={{ maxWidth: 760 }}>
      {rows.map(([i, l, v, h]) => <a key={l} className="card row" href={h} target="_blank" rel="noopener" style={{ color: "var(--ink)" }}><span className="tic t-text"><Ic n={i} /></span><div style={{ flex: 1 }}><b>{l}</b><div className="sm mut"><bdi dir="ltr">{v}</bdi></div></div><Ic n="next" /></a>)}
      {!rows.length && <Empty>بيانات التواصل تنضاف قريبًا.</Empty>}</div></section></>
  );
}
