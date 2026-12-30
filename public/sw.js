const CACHE_NAME = 'a-year-of-us-shell-v3.5.0';
const SHELL = ['./', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png'];
const MAX_RUNTIME_ENTRIES = 180;

async function trimCache(cache, maxEntries = MAX_RUNTIME_ENTRIES) {
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  await Promise.all(keys.slice(0, keys.length - maxEntries).map(key => cache.delete(key)));
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('a-year-of-us-') && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Navigation is network-first so a new deployment is discovered; the cached
  // app shell remains available during an outage.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put('./', response.clone());
        return response;
      } catch {
        return (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }

  // Same-origin app assets are cache-first with background refresh and bounded
  // runtime entries. Cross-origin media/fonts are never cached by this worker.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    const refresh = fetch(request).then(async response => {
      if (response && response.ok && response.type === 'basic') {
        await cache.put(request, response.clone());
        await trimCache(cache);
      }
      return response;
    });
    if (cached) {
      event.waitUntil(refresh.catch(() => undefined));
      return cached;
    }
    try { return await refresh; }
    catch { return Response.error(); }
  })());
});

// Local reminders are initiated by the foreground application. This handler
// does not create a scheduler or a remote push sender.
self.addEventListener('message', event => {
  if (event.data?.type !== 'SHOW_LOCAL_NOTIFICATION') return;
  const { title, options } = event.data;
  event.waitUntil(self.registration.showNotification(title || 'A Year of Us', options || {}));
});

// Standards-based Web Push receive handler for countdown reminders & New Year arrival celebrations.
// Always notifies any open app window so the Celebration Inbox stays synchronized in real time.
self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; }
  catch { payload = { body: event.data?.text() || '' }; }

  const isArrival = payload.milestone === 'arrival' || Boolean(payload.celebrationId);
  const title = payload.title || (isArrival ? 'Your Celebration Has Arrived!' : 'A Year of Us');
  const options = {
    body: payload.body || 'You have a new moment to see.',
    icon: new URL('icon-192.png', self.registration.scope).toString(),
    badge: new URL('icon-192.png', self.registration.scope).toString(),
    data: {
      url: payload.url || './',
      eventId: payload.eventId || null,
      celebrationId: payload.celebrationId || null,
      milestone: payload.milestone || null,
    },
    tag: payload.tag || 'a-year-of-us-push',
    renotify: Boolean(isArrival),
    requireInteraction: Boolean(isArrival),
    actions: isArrival
      ? [{ action: 'open-inbox', title: 'Open Celebration' }]
      : [{ action: 'open-stage', title: 'View Countdown' }],
  };

  event.waitUntil((async () => {
    await self.registration.showNotification(title, options);
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      try {
        client.postMessage({ type: 'AYOU_PUSH_RECEIVED', payload });
      } catch {
        // ignore detached client
      }
    }
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const scopeUrl = new URL(self.registration.scope);
  let destination = scopeUrl.href;
  try {
    const requested = new URL(event.notification.data?.url || scopeUrl.href, scopeUrl);
    if (requested.origin === scopeUrl.origin && requested.pathname.startsWith(scopeUrl.pathname)) {
      destination = requested.href;
    }
  } catch {
    destination = scopeUrl.href;
  }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) {
        await client.focus();
        try {
          client.postMessage({
            type: 'AYOU_NOTIFICATION_CLICKED',
            data: event.notification.data || {},
          });
        } catch {
          // ignore
        }
        if ('navigate' in client && event.notification.data?.url) {
          await client.navigate(destination).catch(() => undefined);
        }
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(destination);
  })());
});
