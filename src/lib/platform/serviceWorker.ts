/**
 * Page side of the service worker (`src/service-worker/index.ts`): registration and updates.
 *
 * A new worker waits after installing. It is told the version of this page and either activates
 * silently (the page is already the new version) or answers "update", which triggers the hint.
 */
import { dev, version } from "$app/env";
import { resolve } from "$app/paths";

/** Interval of update checks while the app stays in the foreground. */
const CHECK_INTERVAL = 60 * 60 * 1000;

let updateReady = false;
const listeners = new Set<(reload: () => void) => void>();

/** Calls `listener` for every new version that is ready; its `reload` switches to that version. */
export function onUpdateReady(listener: (reload: () => void) => void): () => void {
  listeners.add(listener);
  if (updateReady) listener(reload);
  return () => listeners.delete(listener);
}

async function reload() {
  const registration = await navigator.serviceWorker.getRegistration();
  const waiting = registration?.waiting;
  // Another tab may have activated the new version already.
  if (!waiting) return location.reload();
  navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
  waiting.postMessage({ type: "activate" });
}

export async function registerServiceWorker() {
  if (dev || !("serviceWorker" in navigator)) return;

  navigator.serviceWorker.addEventListener("message", (e) => {
    if (e.data?.type !== "update") return;
    updateReady = true;
    for (const listener of listeners) listener(reload);
  });
  // Messages are otherwise held back until the page has loaded or `onmessage` is set.
  navigator.serviceWorker.startMessages();

  try {
    const registration = await navigator.serviceWorker.register(`${resolve("/")}service-worker.js`);
    const announce = () => registration.waiting?.postMessage({ type: "page-version", version });
    const watch = (worker: ServiceWorker | null) =>
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed") announce();
      });
    registration.addEventListener("updatefound", () => watch(registration.installing));
    watch(registration.installing);
    announce();

    // Installed apps stay open in the background for days, so checking at the start is not enough.
    const check = () => {
      if (document.visibilityState === "visible") registration.update().catch(() => {}); // offline
    };
    document.addEventListener("visibilitychange", check);
    setInterval(check, CHECK_INTERVAL);
  } catch (e) {
    console.warn("service worker:", e);
  }
}
