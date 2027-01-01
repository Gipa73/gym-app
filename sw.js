/* Service worker GymApp: rende l'app installabile e utilizzabile offline.
   La versione si cambia in js/version.js. */
importScripts('js/version.js');
const CACHE_VERSION = 'gymapp-v' + self.APP_VERSION;
const APP_SHELL = [
    './',
    'css/app.css',
    'fonts/playfair-display-latin-700-italic.woff2',
    'fonts/urbanist-latin-400-normal.woff2',
    'fonts/urbanist-latin-600-normal.woff2',
    'fonts/urbanist-latin-800-normal.woff2',
    'icons/apple-touch-icon.png',
    'icons/favicon-32.png',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/maskable-512.png',
    'index.html',
    'js/app.js',
    'js/repair.js',
    'js/exercise-data.js',
    'js/exercise-library.js',
    'js/generator.js',
    'js/food-data.js',
    'js/supplements.js',
    'js/menu.js',
    'js/version.js',
    'manifest.webmanifest',
    'vendor/fontawesome/css/fontawesome.min.css',
    'vendor/fontawesome/css/solid.min.css',
    'vendor/fontawesome/webfonts/fa-solid-900.woff2',
    'vendor/pdfjs/pdf.min.js',
    'vendor/qrcode/qrcode.js',
    'vendor/pdfjs/pdf.worker.min.js',
];

self.addEventListener('install', event => {
    event.waitUntil(caches.open(CACHE_VERSION).then(cache => cache.addAll(APP_SHELL)));
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
    if (event.data && event.data.type === 'GET_VERSION' && event.ports[0]) {
        const entry = (self.APP_CHANGELOG || []).find(c => c.v === self.APP_VERSION);
        event.ports[0].postMessage({ version: self.APP_VERSION, news: entry ? entry.items : [] });
    }
});

self.addEventListener('fetch', event => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return; // YouTube ecc. passano direttamente dalla rete

    // Tutti i file (pagina compresa) arrivano dalla STESSA versione in cache: niente mix tra versioni.
    // Una nuova versione viene scaricata per intero in background e attivata con "Aggiorna".
    event.respondWith((async () => {
        const cache = await caches.open(CACHE_VERSION);
        if (req.mode === 'navigate') {
            const page = await cache.match('./index.html') || await cache.match('./');
            if (page) return page;
            try { return await fetch(req); } catch (e) { return new Response('Offline', { status: 503 }); }
        }
        const cached = await cache.match(req, { ignoreSearch: true });
        if (cached) return cached;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());   // es. immagini degli esercizi
        return res;
    })());
});
