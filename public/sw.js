/* عامل الخدمة: صفحة بدون اتصال + إشعارات. ما نخزّن أي صفحة أو محتوى مدفوع. */
const C = "details-v1", OFF = ["/offline.html", "/icons/icon.svg"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(OFF)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate") e.respondWith(fetch(e.request).catch(() => caches.match("/offline.html")));
  else if (new URL(e.request.url).pathname === "/icons/icon.svg") e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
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
