import { desc } from "drizzle-orm";
import { Do, SayForm } from "@/components/admin/forms";
import { Denied, guard, Title } from "@/components/admin/guard";
import { CourseForm, FaqForm, LegalForm, SiteForm } from "@/components/admin/settings";
import { db, testimonials } from "@/db";
import { allCourses } from "@/lib/content";
import { library } from "@/lib/library";
import { getSettings } from "@/lib/settings";
export const metadata = { title: "إعدادات الموقع" };
export default async function Page() {
  if (!(await guard("settings"))) return <Denied />;
  const [st, cs, lib, says] = await Promise.all([getSettings(), allCourses(), library(), db.select().from(testimonials).orderBy(desc(testimonials.createdAt))]), assets = lib.map(({ createdAt: _a, error: _e, ...a }) => a);
  return <><Title t="إعدادات الموقع" /><h2 style={{ margin: 0 }}>المواد والأسعار</h2>{cs.map((c) => <CourseForm key={c.id} assets={assets} c={{ id: c.id, name: c.name, description: c.description, price: c.price, groupUrl: c.groupUrl, introMediaId: c.introMediaId, groupPrice: c.groupPrice, groupMin: c.groupMin, salePrice: c.salePrice, saleUntil: c.saleUntil }} />)}
    <SiteForm site={st.site} assets={assets} />
    <div className="card stackg"><h2 style={{ fontSize: 18, margin: 0 }}>آراء الطلاب</h2><p className="mut sm" style={{ margin: 0 }}>أضف آراء حقيقية من طلابك وبموافقتهم. الأسماء ما تظهر. الرئيسية فيها الحين بطاقات مكتوب عليها «نموذج»، وتختفي أول ما تضيف رأي.</p>{says.map((s) => <div className="uline" key={s.id}><div style={{ flex: "1 1 200px" }}>{s.text}</div><Do name="testimonialDelete" input={{ id: s.id }} ok="انحذف الرأي" cls="btn danger">حذف</Do></div>)}<SayForm /></div>
    <FaqForm faq={st.faq} /><LegalForm legal={st.legal} /></>;
}
