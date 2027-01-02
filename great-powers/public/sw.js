// Notifications, and a plain page when there is no connection. Orders are never kept here: what isn't sent isn't sent.
const CACHE = "gp-1", KEEP = ["/great-powers/terrain.webp", "/great-powers/table.webp", "/great-powers/icon-192.png"];
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(KEEP)).catch(() => {})); });
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith("gp-") && x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (KEEP.includes(u.pathname)) e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
  else if (e.request.mode === "navigate") e.respondWith(fetch(e.request).catch(() => new Response('<!doctype html><meta name=viewport content="width=device-width"><title>Offline</title><body style="background:#0f1c2e;color:#f4ead0;font:20px Georgia;display:grid;place-content:center;min-height:90vh;text-align:center"><p>No connection.<br>Nothing was sent. Your game is safe on the server.</p><p><a style="color:#e2c27c" href="">Try again</a></p>', { headers: { "Content-Type": "text/html" } })));
});
self.addEventListener("push", (e) => { let d = {}; try { d = e.data.json(); } catch { /* empty */ } e.waitUntil(self.registration.showNotification(d.title || "The Great Powers", { body: d.body || "", tag: d.tag, renotify: true, icon: "/great-powers/icon-192.png", badge: "/great-powers/badge.png", data: { url: d.url || "/great-powers" } })); });
self.addEventListener("notificationclick", (e) => { e.notification.close(); const url = new URL(e.notification.data.url, location.origin).href; e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((l) => { const w = l.find((c) => c.url.split("#")[0].startsWith(location.origin + "/great-powers")); return w ? w.focus().then(() => w.navigate(url)).catch(() => self.clients.openWindow(url)) : self.clients.openWindow(url); })); });
