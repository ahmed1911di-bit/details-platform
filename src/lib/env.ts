/** إعدادات البيئة. المزوّدات التجريبية (mock/console) ممنوعة في الإنتاج. */
const v = (k: string, d = "") => process.env[k]?.trim() || d;

export const appEnv = () =>
  v("APP_ENV", process.env.NODE_ENV === "production" ? "production" : "development") as
    "production" | "staging" | "development";
export const isProd = () => appEnv() === "production";
export const siteUrl = () => v("SITE_URL", "http://localhost:3000").replace(/\/$/, "");

/** أرقام التجربة 0500000XXX: ما توصلها رسائل، فرمزها يطلع على الشاشة. توقف تلقائيًا مع الرسائل الحقيقية أو في الإنتاج */
export const isDemoPhone = (phone: string) =>
  !isProd() && env.sms() === "console" && /^0500000\d{3}$/.test(phone);

export function need(k: string): string {
  const x = v(k);
  if (!x) throw new Error(`متغير البيئة ${k} غير معرّف`);
  return x;
}

function pick<T extends string>(key: string, allowed: readonly T[], devOnly: T, dev: T): T {
  const x = v(key, isProd() ? "" : dev) as T;
  if (!allowed.includes(x)) throw new Error(`متغير البيئة ${key} لازم يكون واحدًا من: ${allowed.join("، ")}`);
  if (isProd() && x === devOnly) throw new Error(`${key}=${x} للتجربة فقط وما يشتغل في الإنتاج`);
  return x;
}

export const env = {
  secret: () => {
    const s = need("SESSION_SECRET");
    if (s.length < 32) throw new Error("SESSION_SECRET لازم يكون 32 حرفًا على الأقل");
    return s;
  },
  payment: () => pick("PAYMENT_PROVIDER", ["stream", "moyasar", "mock"] as const, "mock", "mock"),
  sms: () => pick("SMS_PROVIDER", ["taqnyat", "console"] as const, "console", "console"),
  email: () => pick("EMAIL_PROVIDER", ["resend", "console"] as const, "console", "console"),
  // التخزين المحلي مسموح في الإنتاج على سيرفر بقرص دائم (مو Vercel)
  video: () => v("VIDEO_PROVIDER", "local") as "bunny" | "local",
  storage: () => v("STORAGE_PROVIDER", "local") as "s3" | "local",
  storageDir: () => v("STORAGE_DIR", "./storage"),
  get: v,
};
