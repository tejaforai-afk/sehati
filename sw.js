// Needed so Android can show reminder notifications and install Sehati on the home screen.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
// Always ask GitHub for the newest page/script, so updates show on the next open (no 10-min stale copy).
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method === 'GET' && u.origin === location.origin) e.respondWith(fetch(u.href, { cache: 'no-cache' }));
});
// Pop-up from the push sender (supabase/functions/push); works while Sehati is closed.
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (_) {}
  // dot on the home-screen icon until the app is opened (the app then sets the real count)
  try { self.navigator.setAppBadge && self.navigator.setAppBadge(); } catch (_) {}
  e.waitUntil(self.registration.showNotification(d.title || 'Sehati', {
    body: d.body || '', tag: d.tag, renotify: !!d.tag, requireInteraction: true,
    icon: 'icon-192.png', badge: 'icon-192.png', vibrate: [600, 250, 600, 250, 600]
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = cs.find(c => 'focus' in c);
    return c ? c.focus() : self.clients.openWindow('./');
  }));
});
