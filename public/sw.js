/* عامل الخدمة: صفحة بدون اتصال + إشعارات + نسخة من صفحة المقاطع المحمّلة. المقاطع نفسها مشفّرة في مكان ثاني. */
const C = "details-v2", KEEP = "details-offline", PAGE = "/downloads", OFF = ["/offline.html", "/icons/icon.svg"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(OFF)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== C && x !== KEEP).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
/* بدون نت: عنده مقاطع محمّلة؟ نوديه لصفحتها. ما عنده؟ صفحة «ما فيه اتصال» */
const offline = async (path) => {
  const page = await caches.match(PAGE, { cacheName: KEEP });
  if (page) return path === PAGE ? page : Response.redirect(PAGE, 302);
  return caches.match("/offline.html");
};
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.mode === "navigate") e.respondWith(fetch(e.request).catch(() => offline(u.pathname)));
  else if (u.origin !== self.location.origin) return;
  else if (u.pathname === "/icons/icon.svg") e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
  else if (u.pathname.startsWith("/_next/static/")) e.respondWith(fetch(e.request).catch(async (x) => { const r = await caches.match(u.pathname, { cacheName: KEEP }); if (r) return r; throw x; }));
});
self.addEventListener("push", (e) => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(d.title || "ديتيلز", { body: d.body || "", icon: "/icons/app-192.png", badge: "/icons/app-192.png", dir: "rtl", lang: "ar", data: { url: d.url || "/" } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const u = new URL(e.notification.data.url, self.location.origin);
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((l) => { const w = l.find((c) => c.url.startsWith(self.location.origin)); return w ? w.focus().then((x) => x.navigate(u.href)) : self.clients.openWindow(u.href); }));
});
