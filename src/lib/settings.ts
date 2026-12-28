import { cache } from "react";
import { db, settings } from "@/db";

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
  legal: Legal;
  faq: Faq;
  folderTemplate: string[];
  /** الدروس اللي ينفع تحميلها داخل الموقع */ offline: { items: string[] };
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
  legal: { terms: "", privacy: "", refund: "", approved: false },
  faq: [],
  offline: { items: [] },
  folderTemplate: ["شرح التشابتر", "اللابات", "التتوريال"],
};

export async function readSettings(): Promise<SettingsMap> {
  const rows = await db.select().from(settings);
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value])) as Partial<SettingsMap>;
  return {
    site: { ...DEFAULTS.site, ...m.site },
    legal: { ...DEFAULTS.legal, ...m.legal },
    faq: m.faq ?? DEFAULTS.faq,
    offline: m.offline ?? DEFAULTS.offline,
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
