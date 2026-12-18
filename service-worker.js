/**
 * Service Worker for DeltaDev Link PWA
 * Cache-first for same-origin static assets, network-first for HTML.
 * Version: 3.6.1
 */

const CACHE_NAME = 'deltadev-link-v3.6.1';
const RUNTIME_CACHE = 'deltadev-runtime-v3.6.1';
const MAX_RUNTIME_ENTRIES = 100;

async function cacheRuntimeResponse(request, response) {
  const cache = await caches.open(RUNTIME_CACHE);
  await cache.put(request, response);
  const keys = await cache.keys();
  const excess = keys.length - MAX_RUNTIME_ENTRIES;
  if (excess > 0) {
    await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
  }
}

const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/privacy-policy.html',
  '/terms-of-service.html',
  '/admin.html',
  '/track-order.html',
  '/src/css/tailwind.generated.css',
  '/src/css/main.css',
  '/src/css/base/_variables.css',
  '/src/css/base/_reset.css',
  '/src/css/components/_navigation.css',
  '/src/css/components/_hero.css',
  '/src/css/components/_buttons.css',
  '/src/css/components/_cards.css',
  '/src/css/components/_forms.css',
  '/src/css/layouts/_footer.css',
  '/src/js/main.js',
  '/src/js/storefront-interactions.js',
  '/src/js/admin-app.js',
  '/src/js/track-order.js',
  '/src/js/app.js',
  '/src/js/config/app.config.js',
  '/src/js/config/env.config.js',
  '/src/js/state/AppState.js',
  '/src/js/services/Analytics.js',
  '/src/js/services/StorefrontApi.js',
  '/src/js/services/CurrencyService.js',
  '/src/js/services/PaymentMethods.js',
  '/src/js/managers/CartCheckoutManager.js',
  '/src/js/components/OrderHandoffDialog.js',
  '/src/js/components/OrderFormValidator.js',
  '/src/js/utils/security.js',
  '/src/js/utils/validation.js',
  '/src/js/utils/format.js',
  '/src/js/utils/string.js',
  '/src/js/utils/logger.js',
  '/src/js/utils/ImageLoader.js',
  '/src/js/managers/LanguageManager.js',
  '/src/js/managers/CurrencyManager.js',
  '/src/js/managers/NavigationManager.js',
  '/src/js/managers/FormHandler.js',
  '/src/js/managers/AnimationManager.js',
  '/src/js/managers/ShoppingCartManager.js',
  '/src/js/managers/LiveChatWidget.js',
  '/src/js/managers/ProductSearchManager.js',
  '/src/js/managers/ProductDetailsManager.js',
  '/src/js/managers/WishlistManager.js',
  '/src/js/managers/ComparisonManager.js',
  '/src/assets/images/product-classic.svg',
  '/src/assets/images/product-gift.svg',
  '/src/assets/images/product-lean.svg',
  '/src/assets/images/delta-mekong-buffalo.webp',
  '/src/assets/images/delta-mekong-buffalo-app.png',
  '/src/assets/images/favicon.svg',
  '/public/manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames
          .filter((name) => name.startsWith('deltadev-') && name !== CACHE_NAME && name !== RUNTIME_CACHE)
          .map((name) => caches.delete(name))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // API responses may include private order data. Never cache API traffic.
  if (url.pathname.startsWith('/api/')) return;

  const isDocument = request.mode === 'navigate' || request.destination === 'document';

  if (isDocument) {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok && response.status === 200 && response.type === 'basic') {
            await cacheRuntimeResponse(request, response.clone());
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || new Response(
          '<!doctype html><meta charset="utf-8"><title>Offline</title><p>This page is unavailable offline. Reconnect and try again.</p>',
          { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        )))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then(async (response) => {
          if (!response || response.status !== 200 || response.type !== 'basic') {
            return response;
          }
          await cacheRuntimeResponse(request, response.clone());
          return response;
        })
        .catch(() => cached || Response.error());
    })
  );
});
