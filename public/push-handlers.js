/* global self, clients */
// Web Push handlers (Phase 2.5, N3; step 0 b3). Loaded into the generated
// Workbox service worker with importScripts (vite.config.ts), so caching is
// untouched. Payload from send-push: { title, body, route, tag }.

const ROUTES = ['/quests', '/log/workout'];

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const route = ROUTES.includes(data.route) ? data.route : '/';
  event.waitUntil(
    self.registration.showNotification(data.title || 'THE SYSTEM', {
      body: data.body || '',
      tag: data.tag,
      icon: '/pwa-192x192.png',
      badge: '/pwa-64x64.png',
      data: { route },
    }),
  );
});

// Tapping opens the app on the right screen: an open window navigates there,
// otherwise a new one opens.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const route = (event.notification.data && event.notification.data.route) || '/';
  const target = new URL(ROUTES.includes(route) ? route : '/', self.location.origin).href;
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
          return client.navigate(target).then((navigated) => (navigated || client).focus());
        }
      }
      return clients.openWindow(target);
    }),
  );
});

// The browser replaced the subscription (rotation or expiry). Subscribe again
// with the same options; the app registers the new endpoint on its next start
// (N4, syncThisDevice), and the old one is pruned by send-push on its 410.
self.addEventListener('pushsubscriptionchange', (event) => {
  const options = event.oldSubscription && event.oldSubscription.options;
  if (!options || !options.applicationServerKey) return;
  event.waitUntil(
    self.registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: options.applicationServerKey,
    }),
  );
});
