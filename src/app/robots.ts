import type { MetadataRoute } from "next";
import { isProd, siteUrl } from "@/lib/env";
export const dynamic = "force-dynamic";
export default (): MetadataRoute.Robots =>
  isProd()
    ? {
        rules: {
          userAgent: "*",
          allow: "/",
          disallow: [
            "/admin",
            "/api",
            "/my",
            "/account",
            "/checkout",
            "/invoice",
            "/quiz",
            "/notes",
            "/mistakes",
            "/notifications",
            "/login",
          ],
        },
        sitemap: `${siteUrl()}/sitemap.xml`,
      }
    : { rules: { userAgent: "*", disallow: "/" } };
