/* Service worker GymAI: rende l'app installabile e utilizzabile offline.
   La versione si cambia in js/version.js. */
importScripts('js/version.js');
const CACHE_VERSION = 'gymai-v1.5.0' + self.APP_VERSION;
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
    'js/exercise-data.js',
    'js/exercise-library.js',
    'js/version.js',
    'manifest.webmanifest',
    'vendor/fontawesome/css/fontawesome.min.css',
    'vendor/fontawesome/css/solid.min.css',
    'vendor/fontawesome/webfonts/fa-solid-900.woff2',
    'vendor/pdfjs/pdf.min.js',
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
        event.ports[0].postMessage({ version: self.APP_VERSION });
    }
});

self.addEventListener('fetch', event => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return; // YouTube ecc. passano direttamente dalla rete

    // Pagina: prima la rete (per avere sempre l'ultima versione), poi la cache se offline
    if (req.mode === 'navigate') {
        event.respondWith(
            fetch(req)
                .then(res => {
                    const copy = res.clone();
                    caches.open(CACHE_VERSION).then(c => c.put('./index.html', copy));
                    return res;
                })
                .catch(() => caches.match('./index.html').then(r => r || caches.match('./')))
        );
        return;
    }

    // Risorse statiche: prima la cache, poi la rete (e salva in cache)
    event.respondWith(
        caches.match(req, { ignoreSearch: true }).then(cached => cached || fetch(req).then(res => {
            if (res.ok) {
                const copy = res.clone();
                caches.open(CACHE_VERSION).then(c => c.put(req, copy));
            }
            return res;
        }))
    );
});
