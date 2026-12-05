const CACHE = "leads-v3"; // changing this clears everything saved by older versions

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add("/offline.html")));
  self.skipWaiting();
});

self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
);

const isAppPage = (path) => path === "/" || path.startsWith("/sol-ad-dash");
const isAsset = (path) => path.startsWith("/_next/static/") || path.startsWith("/icons/");

// Network first, so online users always get the latest build. The cache is only
// used when the network fails. API responses are never cached.
self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  const page = req.mode === "navigate";
  if (!page && !isAsset(url.pathname)) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        // Deleted on the server, so drop our saved copy too
        if (res.status === 404 || res.status === 410) {
          caches.open(CACHE).then((c) => c.delete(req));
        } else if (res.ok && (!page || isAppPage(url.pathname))) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(req, { ignoreSearch: page, ignoreVary: true });
        if (hit) return hit;
        return page ? caches.match("/offline.html") : Response.error();
      })
  );
});

// The first visit loads before this worker is in control, so the page sends its files
self.addEventListener("message", (event) => {
  if (event.data?.type !== "cache") return;
  event.waitUntil(
    caches.open(CACHE).then((c) => Promise.allSettled(event.data.urls.map((u) => c.add(u))))
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data.text() };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "New update", {
      body: data.body,
      icon: "/icons/icon-192-v4.png",
      tag: data.tag, // same tag replaces the older notification...
      renotify: !!data.tag, // ...but still alerts the user
      vibrate: [120, 60, 120],
      data: { url: data.url || "/sol-ad-dash" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/sol-ad-dash", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (list) => {
      const open = list.find((c) => new URL(c.url).pathname.startsWith("/sol-ad-dash"));
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      open.postMessage({ type: "open", url });
    })
  );
});
