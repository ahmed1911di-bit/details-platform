import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false, reactStrictMode: true,
  experimental: { serverActions: { bodySizeLimit: "1mb" }, proxyClientMaxBodySize: "20mb" },
  headers: async () => [{ source: "/:path*", headers: [
    { key: "X-Content-Type-Options", value: "nosniff" }, { key: "X-Frame-Options", value: "DENY" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self)" }, { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ] }, { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] }],
};
export default config;
