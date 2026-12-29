import { inArray } from "drizzle-orm";
import { cache } from "react";
import { db, settings } from "@/db";
import { HOME, homeOrder, type Home } from "./home";

export type Site = {
  /** كلام أول الصفحة الرئيسية. فاضي = النص الأساسي */ heroTitle: string;
  heroText: string;
  /** قسم «وش تلقى في المواد» */ showPath: boolean;
  teacher: string;
  bio: string;
  aboutShort: string;
  introMediaId: string | null;
  /** مكان المقطع: بدل الصورة، أو قسم لحاله قبل المواد */ introAt: "top" | "own";
  whatsapp: string;
  /** رقم أسئلة الدروس: يوصل للطالب اللي الدرس مفتوح له فقط */ askWhatsapp: string;
  email: string;
  telegram: string;
  x: string;
};
export type Legal = { terms: string; privacy: string; refund: string; approved: boolean };
export type Faq = { q: string; a: string }[];
export type SettingsMap = {
  site: Site;
  /** أقسام الرئيسية والشريط والفوتر وقوقل. كلام أولها ومقطعها في site */ home: Home;
  legal: Legal;
  faq: Faq;
  folderTemplate: string[];
  /** تحميل المقاطع ومشاهدتها بدون نت */ offline: { on: boolean };
};

export const DEFAULTS: SettingsMap = {
  site: {
    heroTitle: "",
    heroText: "",
    showPath: true,
    teacher: "",
    bio: "",
    aboutShort: "",
    introMediaId: null,
    introAt: "top",
    whatsapp: "",
    askWhatsapp: "",
    email: "",
    telegram: "",
    x: "",
  },
  home: HOME,
  legal: { terms: "", privacy: "", refund: "", approved: false },
  faq: [],
  offline: { on: true },
  folderTemplate: ["شرح التشابتر", "اللابات", "التتوريال"],
};

/** الجزء اللي يتعدل من «الصفحة الرئيسية» في الإعدادات */
export const HOME_SITE = ["heroTitle", "heroText", "aboutShort", "introMediaId", "introAt"] as const;
export type HomeEdit = { site: Pick<Site, (typeof HOME_SITE)[number]>; home: Home };
/** نسخ الرئيسية: المسودة اللي يعاينها قبل الحفظ، وآخر النسخ المحفوظة */
export type HomePast = HomeEdit & { at: string; by: string };
export const PAST_N = 8;
export const homeEdit = (s: SettingsMap): HomeEdit => ({
  site: Object.fromEntries(HOME_SITE.map((k) => [k, s.site[k]])) as HomeEdit["site"],
  home: s.home,
});
export async function homeExtra() {
  const l = await db
    .select()
    .from(settings)
    .where(inArray(settings.key, ["homeDraft", "homePast"]));
  const v = (k: string) => l.find((x) => x.key === k)?.value;
  return { draft: (v("homeDraft") as HomeEdit | null) ?? null, past: (v("homePast") as HomePast[]) ?? [] };
}
const fullHome = (h?: Partial<Home>): Home => ({
  ...HOME,
  ...h,
  bar: { ...HOME.bar, ...h?.bar },
  hero: { ...HOME.hero, ...h?.hero },
  last: { ...HOME.last, ...h?.last },
  foot: { ...HOME.foot, ...h?.foot },
  seo: { ...HOME.seo, ...h?.seo },
  order: homeOrder(h?.order ?? HOME.order),
});

export async function readSettings(): Promise<SettingsMap> {
  const rows = await db.select().from(settings);
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value])) as Partial<SettingsMap>;
  return {
    site: { ...DEFAULTS.site, ...m.site },
    // قبل ما تصير الأقسام كلها اختيارية كان فيه زر واحد: «وش تلقى في المواد»
    home: fullHome(m.home ?? { off: m.site?.showPath === false ? ["stats", "path"] : ["stats"] }),
    legal: { ...DEFAULTS.legal, ...m.legal },
    faq: m.faq ?? DEFAULTS.faq,
    offline: { on: m.offline?.on ?? true },
    folderTemplate: m.folderTemplate ?? DEFAULTS.folderTemplate,
  };
}
export const getSettings = cache(readSettings);

export async function saveSetting<K extends keyof SettingsMap>(key: K, value: SettingsMap[K]) {
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } });
}
