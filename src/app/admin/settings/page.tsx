import Link from "next/link";
import { desc } from "drizzle-orm";
import { Do, Pop, SayForm } from "@/components/admin/forms";
import { Denied, guard, Title } from "@/components/admin/guard";
import { FaqForm, LegalForm, OfflineSwitch, SiteForm } from "@/components/admin/settings";
import { TabLinks } from "@/components/tabs";
import { Empty, Ic } from "@/components/ui";
import { db, testimonials } from "@/db";
import { library } from "@/lib/library";
import { getSettings, homeEdit, homeExtra } from "@/lib/settings";
import { coursesWithHidden } from "@/lib/content";
import { HomeForm } from "@/components/admin/home-form";
export const metadata = { title: "إعدادات الموقع" };
const TABS = [
  ["me", "بياناتي والتواصل"],
  ["home", "الصفحة الرئيسية"],
  ["says", "آراء الطلاب"],
  ["faq", "الأسئلة الشائعة"],
  ["legal", "الشروط والسياسات"],
] as const;
export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  if (!(await guard("settings"))) return <Denied />;
  const sp = await searchParams,
    t = TABS.find(([k]) => k === sp.t)?.[0] ?? "me",
    st = await getSettings();
  const [extra, cs, nSays] =
    t === "home"
      ? await Promise.all([homeExtra(), coursesWithHidden(), db.$count(testimonials)])
      : [{ draft: null, past: [] }, [], 0];
  const says = t === "says" ? await db.select().from(testimonials).orderBy(desc(testimonials.createdAt)) : [],
    assets = t === "home" ? (await library()).map(({ createdAt: _a, error: _e, ...a }) => a) : [];
  return (
    <>
      <Title t="إعدادات الموقع">
        <Link className="btn" href="/admin/content">
          <Ic n="layers" /> أسعار المواد وتفاصيلها
        </Link>
      </Title>
      <TabLinks list={TABS.map(([k, l]) => ({ href: `/admin/settings?t=${k}`, label: l, on: k === t }))} />
      {t === "me" && <SiteForm site={st.site} />}
      {t === "home" && (
        <HomeForm
          key={JSON.stringify(st.home).length + (extra.past[0]?.at ?? "")}
          now={homeEdit(st)}
          draft={extra.draft}
          past={extra.past.map(({ at, by }) => ({ at, by }))}
          assets={assets}
          courses={cs.filter((c) => !c.hidden).map(({ id, name }) => ({ id, name }))}
          counts={{ says: nSays, faq: st.faq.length }}
        />
      )}
      {t === "me" && <OfflineSwitch on={st.offline.on} />}
      {t === "says" && (
        <>
          <div className="row">
            <p className="mut sm" style={{ margin: 0, flex: "1 1 260px" }}>
              آراء حقيقية من طلابك وبموافقتهم، وبدون أسماء. أول ما تضيف رأي تختفي بطاقات «نموذج» من الرئيسية.
            </p>
            <Pop wide={false} label="رأي جديد" title="رأي جديد">
              <SayForm />
            </Pop>
          </div>
          {says.length ? (
            <div className="card">
              {says.map((s) => (
                <div className="uline" key={s.id}>
                  <div style={{ flex: "1 1 200px" }}>{s.text}</div>
                  <Do name="testimonialDelete" input={{ id: s.id }} ok="انحذف الرأي" cls="btn danger">
                    حذف
                  </Do>
                </div>
              ))}
            </div>
          ) : (
            <Empty>ما فيه آراء للحين.</Empty>
          )}
        </>
      )}
      {t === "faq" && <FaqForm faq={st.faq} />}
      {t === "legal" && <LegalForm legal={st.legal} />}
    </>
  );
}
