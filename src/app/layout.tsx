import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Toaster } from "@/components/client";
import { Motion } from "@/components/motion";
import { Folds } from "@/components/folds";
import { SavedMarks } from "@/components/offline";
import { NavProgress } from "@/components/nav";
import { Header } from "@/components/shell";
import { Reveal } from "@/components/reveal";
import { Ic, Logo } from "@/components/ui";
import { adminNav } from "@/lib/admin-nav";
import { currentUser, previewMode } from "@/lib/auth";
import { coverOf } from "@/components/cover";
import { PreviewBar } from "@/components/preview";
import { coursesFor } from "@/lib/content";
import { notifsOf, unreadOf } from "@/lib/notifs";
import { siteUrl } from "@/lib/env";
import { getSettings } from "@/lib/settings";
import "./globals.css";
import "./bank.css";

const latin = localFont({
  variable: "--f-la",
  display: "swap",
  adjustFontFallback: false,
  src: [
    {
      path: "../../node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-latin-400-normal.woff2",
      weight: "400",
    },
    {
      path: "../../node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-latin-700-normal.woff2",
      weight: "700",
    },
  ],
});
const arabic = localFont({
  variable: "--f-ar",
  display: "swap",
  adjustFontFallback: false,
  src: [
    {
      path: "../../node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff2",
      weight: "400",
    },
    {
      path: "../../node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-700-normal.woff2",
      weight: "700",
    },
  ],
});
const mono = localFont({
  variable: "--f-mono",
  display: "swap",
  adjustFontFallback: false,
  preload: false,
  src: [
    {
      path: "../../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2",
      weight: "400",
    },
    {
      path: "../../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-600-normal.woff2",
      weight: "600",
    },
  ],
});

const riyal = localFont({
  variable: "--f-sar",
  display: "block",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+20C1" }],
  src: [
    { path: "./fonts/riyal-regular.woff2", weight: "400" },
    { path: "./fonts/riyal-bold.woff2", weight: "700" },
  ],
});

/** قصير، لأنه يطلع تحت الرابط في الواتساب وفي نتائج البحث */
const DESC = "شروحات Java لطلاب جامعة الإمام";
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "ديتيلز", template: "%s — ديتيلز" },
  description: DESC,
  applicationName: "ديتيلز",
  openGraph: {
    siteName: "ديتيلز",
    locale: "ar_SA",
    type: "website",
    images: [{ url: "/icons/share.png", width: 1200, height: 630, alt: "ديتيلز" }],
  },
  twitter: { card: "summary_large_image" },
  // أيقونة الآيفون لازم تنكتب هنا صراحة، وإلا Next يشيلها
  icons: { icon: "/icons/icon.svg", apple: "/apple-touch-icon.png" },
  appleWebApp: { title: "ديتيلز", capable: true },
  // Next يكتب الاسم الجديد بس، وسفاري يقرأ القديم
  other: { "apple-mobile-web-app-capable": "yes" },
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#131a30" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function Root({ children }: { children: ReactNode }) {
  const user = await currentUser(),
    [courses, { site }, jar, admin, mode] = await Promise.all([
      coursesFor(user),
      getSettings(),
      cookies(),
      adminNav(),
      previewMode(),
    ]);
  const theme = jar.get("theme")?.value;
  const [list, n] = user ? await Promise.all([notifsOf(user.id, 6), unreadOf(user.id)]) : [[], 0];
  return (
    <html
      lang="ar"
      dir="rtl"
      data-theme={theme === "dark" || theme === "light" ? theme : undefined}
      className={`${latin.variable} ${arabic.variable} ${mono.variable} ${riyal.variable}`}
      suppressHydrationWarning
    >
      <body>
        <a className="skip" href="#main">
          انتقل للمحتوى
        </a>
        <Header
          admin={mode ? null : admin}
          me={
            user ? { role: user.role, name: user.name ?? "", contact: user.phone ?? user.email ?? "" } : null
          }
          unread={n}
          courses={courses.map((c) => ({ slug: c.slug, name: c.name, tone: coverOf(c) }))}
          notifs={list.map((x) => ({
            id: x.id,
            type: x.type,
            text: x.text,
            link: x.link,
            read: !!x.readAt,
            at: x.createdAt.toISOString(),
          }))}
        />
        <main id="main">{children}</main>
        {mode && <PreviewBar mode={mode} />}
        <footer className="foot">
          <div className="wrap">
            <div className="row" style={{ alignItems: "flex-start" }}>
              <div style={{ maxWidth: 420 }}>
                <Logo sm />
                <p style={{ marginTop: 10 }}>
                  شروحات مواد Java لطلاب كلية الحاسب في جامعة الإمام محمد بن سعود الإسلامية.
                </p>
              </div>
              <span className="sp" />
              <nav className="row" aria-label="روابط الموقع">
                {[
                  ["/about", "من أنا"],
                  ["/contact", "تواصل"],
                  ["/legal/terms", "الشروط والأحكام"],
                  ["/legal/privacy", "سياسة الخصوصية"],
                  ["/legal/refund", "سياسة الاسترجاع"],
                ].map(([h, l]) => (
                  <Link
                    key={h}
                    href={h}
                    style={{ minHeight: 44, display: "inline-flex", alignItems: "center" }}
                  >
                    {l}
                  </Link>
                ))}
              </nav>
            </div>
          </div>
        </footer>
        {site.whatsapp && (
          <a
            className="fab"
            href={`https://wa.me/${site.whatsapp}`}
            target="_blank"
            rel="noopener"
            aria-label="تواصل واتساب"
          >
            <Ic n="wa" />
          </a>
        )}
        <Reveal />
        <Folds />
        {user && <SavedMarks />}
        <Motion />
        <Suspense>
          <NavProgress />
        </Suspense>
        <Toaster />
      </body>
    </html>
  );
}
