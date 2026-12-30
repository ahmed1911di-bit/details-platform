import { createHash } from "node:crypto";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { Spot } from "@/components/reload-spot";
import { Suspense, type ReactNode } from "react";
import { Toaster } from "@/components/client";
import { Motion } from "@/components/motion";
import { Folds } from "@/components/folds";
import { SavedMarks } from "@/components/offline";
import { NavProgress } from "@/components/nav";
import { Header } from "@/components/shell";
import { Reveal } from "@/components/reveal";
import { Bd, Ic, Logo } from "@/components/ui";
import { today } from "@/lib/fmt";
import { adminNav } from "@/lib/admin-nav";
import { currentUser, previewMode } from "@/lib/auth";
import { coverOf } from "@/components/cover";
import { PreviewBar } from "@/components/preview";
import { menuCourses } from "@/lib/content";
import { notifsOf, unreadOf } from "@/lib/notifs";
import { siteUrl } from "@/lib/env";
import { siteNow } from "@/lib/home-now";
import { HOME_TEXT } from "@/lib/home";
import { DraftBar } from "@/components/home-bits";
import { TopBar } from "@/components/topbar";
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

const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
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
export async function generateMetadata(): Promise<Metadata> {
  const { seo } = (await siteNow()).home;
  return {
    ...metadata,
    title: { default: seo.title || HOME_TEXT.seo.title, template: "%s — ديتيلز" },
    description: seo.desc || HOME_TEXT.seo.desc,
  };
}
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
    [{ courses, mine }, { site, home, draft }, jar, admin, mode] = await Promise.all([
      menuCourses(user),
      siteNow(),
      cookies(),
      adminNav(),
      previewMode(),
    ]);
  const nonce = (await headers()).get("x-nonce") ?? undefined,
    theme = jar.get("theme")?.value,
    // إذا تغير كلام الشريط يرجع يطلع حتى للي قفله
    barKey = createHash("sha1")
      .update(home.bar.text + home.bar.url)
      .digest("hex")
      .slice(0, 10);
  const [list, n] = user ? await Promise.all([notifsOf(user.id, 6), unreadOf(user.id)]) : [[], 0];
  return (
    <html
      lang="ar"
      dir="rtl"
      data-theme={theme === "dark" || theme === "light" ? theme : undefined}
      className={`${latin.variable} ${arabic.variable} ${mono.variable} ${riyal.variable}`}
      data-top=""
      suppressHydrationWarning
    >
      <body>
        <Spot nonce={nonce} />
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
          mine={mine}
          notifs={list.map((x) => ({
            id: x.id,
            type: x.type,
            text: x.text,
            link: x.link,
            read: !!x.readAt,
            at: x.createdAt.toISOString(),
          }))}
        />
        {home.bar.on &&
          home.bar.text &&
          (!home.bar.until || home.bar.until >= today()) &&
          jar.get("bar-off")?.value !== barKey && (
            <TopBar text={home.bar.text} url={home.bar.url} label={home.bar.label} k={barKey} />
          )}
        <main id="main">{children}</main>
        {mode && <PreviewBar mode={mode} />}
        {draft && !mode && <DraftBar />}
        <footer className="foot">
          <div className="wrap">
            <div className="row" style={{ alignItems: "flex-start" }}>
              <div style={{ maxWidth: 420 }}>
                <Logo sm />
                <p style={{ marginTop: 10 }}>
                  <Bd>{home.foot.text || HOME_TEXT.foot}</Bd>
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
                {[
                  ...home.foot.links.map((x) => [x.u, x.t]),
                  ...(home.foot.social
                    ? [
                        [site.telegram, "تيليجرام"],
                        [site.x, "حساب إكس"],
                        [site.email && `mailto:${site.email}`, "البريد"],
                      ]
                    : []),
                ]
                  .filter(([u]) => u)
                  .map(([u, l]) => (
                    <a
                      key={u + l}
                      href={u}
                      {...(u.startsWith("https:") ? { target: "_blank", rel: "noopener" } : {})}
                      style={{ minHeight: 44, display: "inline-flex", alignItems: "center" }}
                    >
                      {l}
                    </a>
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
        <Spot nonce={nonce} end />
      </body>
    </html>
  );
}
