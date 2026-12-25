const CACHE_PREFIX = "prephub-";
const CACHE_NAME = "prephub-shell-v2";
const STATIC_SHELL_ASSETS = ["/", "/index.html", "/manifest.json"];

/**
 * Determines whether a request is safe to serve from / store in the SW cache.
 * Never caches API calls, authenticated requests, non-GET methods, or
 * cross-origin / Firebase / OAuth traffic.
 */
function isCacheableShellRequest(request, currentOrigin) {
  if (!request || request.method !== "GET") return false;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return false;
  }

  if (url.origin !== currentOrigin) return false;
  if (url.pathname.startsWith("/api/")) return false;
  if (request.headers && request.headers.has("authorization")) return false;

  return STATIC_SHELL_ASSETS.includes(url.pathname);
}

/**
 * Returns only outdated caches owned by PrepHub so unrelated Cache Storage
 * entries belonging to other origins/tools on the same scope are preserved.
 */
function getOutdatedPrepHubCaches(cacheKeys) {
  return cacheKeys.filter(
    (key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          getOutdatedPrepHubCaches(keys).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (!isCacheableShellRequest(event.request, self.location.origin)) {
    return;
  }

  // Network-first for shell assets, falling back to cache offline
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.ok && response.type === "basic") {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
