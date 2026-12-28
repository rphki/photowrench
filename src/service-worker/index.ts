/**
 * Service worker of the web app (PWA). Only the web platform registers it (`web.ts`); the
 * desktop build contains it but never uses it.
 *
 * - Pre-caches the app shell, the WebAssembly core and the static files, so the app starts and
 *   works offline after the first visit. A new build gets a new cache; old ones are deleted.
 * - A new build waits until no page needs the old one or the user reloads, because an open page
 *   still loads files of its own version (see `src/lib/platform/serviceWorker.ts`).
 * - Android share sheet (`share_target` in `static/manifest.webmanifest`): receives the shared
 *   images, keeps them in a cache and redirects to the app, which picks them up
 *   (`sharedImages` in `web.ts`).
 *
 * Images opened in the app never pass through here: they are read from the device directly.
 */
import { self } from "$app/service-worker";
import { assets, immutable } from "$app/manifest";
import { version } from "$app/env";

/** Caches belong to the origin, which other apps may share. Only those with this prefix are ours. */
const PREFIX = "photowrench-";
const CACHE = PREFIX + version;
/** Written into the finished build by `scripts/licenses.mjs`. */
const LICENSES = "third-party-licenses.json";
/** Must match `SHARE_CACHE` in `src/lib/platform/web.ts`. */
const SHARE_CACHE = "photowrench-share";

/** Resolves a path relative to the base path (the scope of this worker). */
const url = (path: string) => new URL(path.replace(/^\//, ""), self.registration.scope).href;
const APP = url("");
// Only messengers load the preview picture.
const files = assets.filter((f) => !f.path.endsWith("preview.png"));
// The page itself bypasses the HTTP cache, which may still hold the previous version.
const PRECACHE = [new Request(APP, { cache: "reload" }), ...immutable.map((f) => url(f.path)), ...files.map((f) => url(f.path)), url(LICENSES)];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener("message", (event) => {
  const message = event.data;
  if (message?.type === "activate" || (message?.type === "page-version" && message.version === version)) {
    event.waitUntil(self.skipWaiting());
  } else if (message?.type === "page-version") {
    event.source?.postMessage({ type: "update" });
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE && k !== SHARE_CACHE))
      .then((old) => Promise.all(old.map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function receiveShare(request: Request): Promise<Response> {
  const data = await request.formData();
  const cache = await caches.open(SHARE_CACHE);
  for (const key of await cache.keys()) await cache.delete(key);
  let i = 0;
  for (const value of data.getAll("images")) {
    if (!(value instanceof File)) continue;
    const headers = {
      "content-type": value.type || "application/octet-stream",
      "x-name": encodeURIComponent(value.name),
      "x-modified": String(value.lastModified),
    };
    await cache.put(url(`share-target/${i++}`), new Response(value, { headers }));
  }
  return Response.redirect(`${APP}?share-target`, 303);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const { origin, href } = new URL(request.url);
  if (origin !== self.location.origin) return;

  if (request.method === "POST" && href.startsWith(url("share-target"))) {
    event.respondWith(receiveShare(request));
    return;
  }
  if (request.method !== "GET") return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // Built files have hashed names and never change: cache first.
      const cached = await cache.match(request, { ignoreSearch: request.mode === "navigate" });
      if (cached && request.mode !== "navigate") return cached;
      try {
        // The page itself: network first, so an update shows up on the next start.
        const response = await fetch(request, request.mode === "navigate" ? { cache: "no-cache" } : undefined);
        if (request.mode === "navigate" && response.ok) cache.put(APP, response.clone());
        return response;
      } catch (error) {
        // Offline: the app shell for every page (SPA), else whatever is cached.
        const fallback = request.mode === "navigate" ? await cache.match(APP) : cached;
        if (fallback) return fallback;
        throw error;
      }
    })(),
  );
});
