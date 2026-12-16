/// <reference lib="webworker" />
import {
  cleanupOutdatedCaches,
  matchPrecache,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope & {
  readonly __WB_MANIFEST: ReadonlyArray<PrecacheEntry | string>;
};

const NAV_FALLBACK_URL = 'index.html';

async function fallbackToPrecachedShell(): Promise<Response> {
  return (await matchPrecache(NAV_FALLBACK_URL)) ?? Response.error();
}

const navigationStrategy = new NetworkFirst({
  cacheName: 'app-shell-nav',
  networkTimeoutSeconds: 3,
  fetchOptions: { cache: 'no-cache' },
  matchOptions: { ignoreSearch: true },
  plugins: [
    {
      handlerDidError: async () => fallbackToPrecachedShell(),
    },
  ],
});

let claimOnActivate = false;

self.addEventListener('message', (event) => {
  const data = event.data as { readonly type?: unknown } | null | undefined;
  if (data && data.type === 'SKIP_WAITING') {
    claimOnActivate = true;
    void self.skipWaiting();
  }
});

// Claim open clients when activating a user-confirmed update without breaking first-visit offline reload flow.
self.addEventListener('activate', (event) => {
  if (claimOnActivate) {
    event.waitUntil(self.clients.claim());
  }
});

cleanupOutdatedCaches();

// Network-first navigation prevents stale index.html after deploy while preserving offline fallback.
registerRoute(
  new NavigationRoute(
    async (context) => {
      try {
        const response = await navigationStrategy.handle(context);
        if (response.status >= 500) {
          return (await matchPrecache(NAV_FALLBACK_URL)) ?? response;
        }
        return response;
      } catch {
        return fallbackToPrecachedShell();
      }
    },
    {
      denylist: [/^\/spike(?:\.html)?(?:\/|$)/, /^\/api\//],
    },
  ),
);

precacheAndRoute(self.__WB_MANIFEST);

registerRoute(
  /\/assets\/testHarness-[^/]+\.js$/,
  new CacheFirst({ cacheName: 'test-harness-runtime' }),
  'GET',
);
