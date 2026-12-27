// Tauri doesn't have a Node.js server to do proper SSR
// so we use adapter-static with a fallback to index.html to put the site in SPA mode
// See: https://svelte.dev/docs/kit/single-page-apps
// See: https://v2.tauri.app/start/frontend/sveltekit/ for more info
export const ssr = false;

// Writes the web app as a finished page with relative paths. The desktop app replaces it with the
// fallback page, see vite.config.js.
export const prerender = true;

import { initI18n } from "#lib/i18n/index.ts";

// Pick the UI language before anything renders.
export async function load() {
  await initI18n();
}
