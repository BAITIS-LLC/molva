/* R-2 offline: cache-first service worker for saved lessons + shell.
 * Pages explicitly `caches.addAll()` lesson payloads; this SW just serves
 * anything already in the "saitory-*" caches, falling back to network.
 */
self.addEventListener("install", (e) => self.skipWaiting());
// Logout clears every saitory cache so nothing user-scoped survives.
self.addEventListener("message", (e) => {
  if (e.data === "saitory:logout") e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("saitory-")).map((k) => caches.delete(k)))));
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  // Vite modules must stay fresh even if a previous worker cached them.
  const path = new URL(e.request.url).pathname;
  if (/^\/(?:src\/|@vite\/|@fs\/|@id\/|node_modules\/|@react-refresh$)/.test(path)) return;
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      // Cache successful same-origin shell GETs for offline repeat visits.
      // REV-77#1: NEVER cache API responses — Cache Storage has no notion of
      // Authorization, so /api/me & friends would leak across logins/users.
      const url = new URL(e.request.url);
      if (res.ok && url.origin === self.location.origin && !url.pathname.startsWith("/api") && !url.pathname.startsWith("/auth") && !url.pathname.startsWith("/me") && !url.pathname.startsWith("/learners") && !url.pathname.startsWith("/certificates")) {
        const copy = res.clone();
        caches.open("saitory-shell").then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(() => hit)),
  );
});
