/* Service worker (28 Nov 2026): Web Push only. No fetch handler and no cache, so every page and file still comes
   from the network (version.js keeps deciding about new versions). A message carries no student data: title, body,
   the page to open (a #/ route of this site) and a tag that replaces an older note of the same kind.
   2 Dec 2026 (user: the home-screen icon should show a red number like other apps): App Badge. The only thing kept in
   Cache Storage is that one number (no pages or files): +1 per notification, set to the bell's count when the app is open. */
const BADGE = 'sa-badge';
async function getBadge() { try { const r = await (await caches.open(BADGE)).match('/n'); return r ? Number(await r.text()) || 0 : 0; } catch (x) { return 0; } }
async function setBadge(n) {
  n = Math.max(0, Math.min(999, Number(n) || 0));
  try { await (await caches.open(BADGE)).put('/n', new Response(String(n))); } catch (x) { /* number only */ }
  try { if (self.navigator.setAppBadge) { if (n) await self.navigator.setAppBadge(n); else await self.navigator.clearAppBadge(); } } catch (x) { /* not supported */ }
}
self.addEventListener('message', (e) => { if (e.data && typeof e.data.badge === 'number') e.waitUntil(setBadge(e.data.badge)); });
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = {}; }
  const url = typeof d.url === 'string' && /^#\//.test(d.url) ? d.url : '#/';
  e.waitUntil(Promise.all([self.registration.showNotification(d.title || 'Student Life', {
    body: d.body || '', icon: 'img/icon-192.png?v=20261129b', lang: 'th',
    tag: d.tag || undefined, renotify: !!d.tag, data: { url },
  }), getBadge().then((n) => setBadge(n + 1))]));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const hash = (e.notification.data && e.notification.data.url) || '#/';
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = wins.find((c) => c.url.startsWith(self.registration.scope));
    if (open) { open.postMessage({ go: hash }); return open.focus(); }
    return self.clients.openWindow(self.registration.scope + hash);
  })());
});
