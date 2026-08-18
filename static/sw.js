/* SplitFlow Pro — минимальный offline-first service worker (zero-backend PWA) */
const CACHE = 'splitflow-v1';
const PRECACHE = ['/', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE)
			.then((cache) => cache.addAll(PRECACHE))
			.then(() => self.skipWaiting())
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
			.then(() => self.clients.claim())
	);
});

self.addEventListener('fetch', (event) => {
	const req = event.request;
	if (req.method !== 'GET') return;
	const url = new URL(req.url);
	if (url.origin !== location.origin) return;

	// Сборки приложения кешируем навсегда (cache-first)
	if (url.pathname.startsWith('/_app/')) {
		event.respondWith(
			caches.match(req).then(
				(cached) =>
					cached ||
					fetch(req).then((res) => {
						const copy = res.clone();
						caches.open(CACHE).then((cache) => cache.put(req, copy));
						return res;
					})
			)
		);
		return;
	}

	// Страницы и прочее: network-first с офлайн-фолбэком
	event.respondWith(
		fetch(req)
			.then((res) => {
				const copy = res.clone();
				caches.open(CACHE).then((cache) => cache.put(req, copy));
				return res;
			})
			.catch(() => caches.match(req).then((cached) => cached || caches.match('/')))
	);
});