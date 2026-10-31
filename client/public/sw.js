/* RM-OSX — service worker des notifications push de l'admin (v1.13). Aucun cache : le site reste en ligne. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "RM-OSX", body: event.data ? event.data.text() : "" };
  }
  const title = typeof data.title === "string" && data.title ? data.title : "RM-OSX Portfolio";
  const tag = data.tag || undefined;
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body: typeof data.body === "string" ? data.body : "",
        icon: data.icon || "/icons/apple-touch-icon.png",
        badge: "/icons/apple-touch-icon.png",
        tag,
        // Son et vibration à chaque fois, même quand la notification en remplace une autre du même type.
        renotify: Boolean(tag),
        silent: false,
        vibrate: [60, 40, 90],
        data: { url: typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/#/admin" },
      }),
      // Site ouvert : la page joue le carillon RM-OSX (le son système dépend de l'OS).
      self.clients
        .matchAll({ type: "window", includeUncontrolled: true })
        .then((list) => list.forEach((client) => client.postMessage({ type: "rmosx-push", title }))),
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/#/admin", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          client.navigate(url).catch(() => undefined);
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
