// Keeps a copy of the app's own files so it opens quickly and without a connection.
// It never stores sign-ins or money data: requests to Firebase and Google always go straight to the network.
const CACHE = 'my-money-app-v1';
const LIBRARIES = ['https://cdn.jsdelivr.net', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

// Page scripts and styles have a new name in every build, so read their names from the page itself.
async function saveApp() {
  const cache = await caches.open(CACHE);
  const page = await fetch('/', { cache: 'no-cache' });
  if (!page.ok) throw new Error('Could not load the app page');
  const html = await page.clone().text();
  const files = [...html.matchAll(/(?:src|href)="(\/[^"]+|https:\/\/[^"]+\.js|https:\/\/fonts\.googleapis\.com\/[^"]+)"/g)]
    .map(m => m[1].replaceAll('&amp;', '&'));
  await cache.put('/', page);
  await Promise.all([...new Set(files)].map(async url => {
    const crossSite = url.startsWith('https:');
    const res = await fetch(url, { mode: crossSite ? 'no-cors' : 'same-origin' });
    if (res.ok || res.type === 'opaque') await cache.put(url, res);
  }));
}

self.addEventListener('install', e => e.waitUntil(saveApp().then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));

// Always try for the newest page first, and use the saved one only when that fails.
async function openPage(request) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request.url, { cache: 'no-cache' });
    if (res.ok) await cache.put('/', res.clone());
    return res;
  } catch (err) {
    const saved = await cache.match('/');
    if (saved) return saved;
    throw err;
  }
}

// These files never change under the same address, so the saved copy is always right.
async function savedFirst(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request.url);
  if (saved) return saved;
  const res = await fetch(request);
  if (res.ok || res.type === 'opaque') await cache.put(request.url, res.clone());
  return res;
}

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === location.origin) {
    if (url.pathname.startsWith('/__/')) return; // Firebase's sign-in pages
    if (request.mode === 'navigate') { if (url.pathname === '/') e.respondWith(openPage(request)); }
    else if (url.pathname.startsWith('/assets/')) e.respondWith(savedFirst(request));
  } else if (LIBRARIES.includes(url.origin)) e.respondWith(savedFirst(request));
});

// Payment reminders, sent by the daily job in reminders/. iPhone requires every push to show a notification.
self.addEventListener('push', e => {
  let note = {};
  try { note = e.data.json().notification || {}; } catch { /* shown with the default words below */ }
  e.waitUntil(self.registration.showNotification(note.title || 'A payment is coming up', {
    body: note.body || 'Open My money to see it.', tag: note.tag || 'payments', icon: '/icons/icon-192.png'
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (open) await open.focus(); else await self.clients.openWindow('/');
  })());
});
