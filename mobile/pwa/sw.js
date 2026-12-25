self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith('fitgen-') && key !== CACHE).map((key) => caches.delete(key)),
  )));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname === '/api' || url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin')) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.open(CACHE)).match('/')));
  } else if (SHELL.includes(url.pathname) || ASSETS.includes(url.pathname)) {
    // Photos, fonts and icons are kept the first time they are used, not all at install.
    event.respondWith(caches.open(CACHE).then(async (cache) => {
      const saved = await cache.match(url.pathname);
      if (saved) return saved;
      const response = await fetch(request);
      if (response.ok) event.waitUntil(cache.put(url.pathname, response.clone()));
      return response;
    }));
  }
});
