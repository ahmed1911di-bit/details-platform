import type { MetadataRoute } from "next";
import { allCourses, publicTree } from "@/lib/content";
import { siteUrl } from "@/lib/env";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const u = siteUrl(),
    cs = await allCourses(),
    trees = await Promise.all(cs.map(publicTree));
  return [
    "",
    "/announcements",
    "/about",
    "/contact",
    "/legal/terms",
    "/legal/privacy",
    "/legal/refund",
    ...cs.flatMap((c) => [`/courses/${c.slug}`, `/exams/${c.slug}`]),
    ...trees.flatMap((t) => t.items.filter((i) => i.live && i.isFree).map((i) => `/lesson/${i.id}`)),
  ].map((p) => ({ url: u + p }));
}
