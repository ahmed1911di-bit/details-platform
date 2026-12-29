import { NextResponse, type NextRequest } from "next/server";

/** سياسة أمان المحتوى برمز متغيّر لكل طلب، وما يُسمح إلا بمصادر الفيديو والتخزين المعرّفة */
export function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  // الصفحات الخاصة بدون جلسة: تحويل مباشر للدخول. الفحص الحقيقي للصلاحية داخل كل صفحة.
  if (/^\/(admin|checkout)(\/|$)/.test(path) && !req.cookies.has("details_sid"))
    return NextResponse.redirect(
      new URL(`/login?next=${encodeURIComponent(path)}`, process.env.SITE_URL ?? req.url),
    );
  const nonce = btoa(crypto.randomUUID()),
    dev = process.env.NODE_ENV === "development";
  const host = (u?: string) => {
    try {
      return u ? new URL(u.includes("://") ? u : `https://${u}`).origin : "";
    } catch {
      return "";
    }
  };
  const cdn = host(process.env.BUNNY_CDN_HOST),
    s3 = host(process.env.S3_ENDPOINT),
    up = process.env.VIDEO_PROVIDER === "bunny" ? "https://video.bunnycdn.com" : "";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${cdn}`,
    "font-src 'self' data:",
    `connect-src 'self' ${cdn} ${s3} ${up}`,
    `media-src 'self' blob: ${cdn}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://checkout.moyasar.com https://streampay.sa https://*.streampay.sa",
    "frame-ancestors 'none'",
    ...(process.env.APP_ENV === "production" ? ["upgrade-insecure-requests"] : []),
  ]
    .join("; ")
    .replace(/ +/g, " ");
  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("content-security-policy", csp);
  if (process.env.APP_ENV === "production")
    res.headers.set("strict-transport-security", "max-age=63072000; includeSubDomains");
  if (/^\/(admin|my|account|checkout|invoice|quiz|notes|mistakes|notifications|login)/.test(path)) {
    res.headers.set("x-robots-tag", "noindex, nofollow");
    res.headers.set("cache-control", "private, no-store");
  }
  return res;
}
export const config = {
  matcher: [
    {
      source:
        "/((?!api|_next/static|_next/image|icons|favicon.ico|sw.js|offline.html|og.png|apple-touch-icon.png|pdf.worker.min.mjs|pdf/|manifest.webmanifest).*)",
      missing: [{ type: "header", key: "next-router-prefetch" }],
    },
  ],
};
