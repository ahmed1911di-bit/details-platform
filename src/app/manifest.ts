import type { MetadataRoute } from "next";
export default (): MetadataRoute.Manifest => ({
  name: "ديتيلز — شروحات Java",
  short_name: "ديتيلز",
  description: "شروحات مواد Java الجامعية",
  start_url: "/my",
  scope: "/",
  display: "standalone",
  lang: "ar",
  dir: "rtl",
  background_color: "#0b1020",
  theme_color: "#0b1020",
  icons: [
    { src: "/icons/app-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icons/app-512.png", sizes: "512x512", type: "image/png" },
    { src: "/icons/app-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
});
