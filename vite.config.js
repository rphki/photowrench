import { defineConfig } from "vite";
import { sveltekit } from "@sveltejs/kit/vite";
import adapter from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
// @ts-expect-error type error without @types/node package
import process from "node:process";
// @ts-expect-error type error without @types/node package
import { fileURLToPath } from "node:url";
const host = process.env.TAURI_DEV_HOST;

// Two targets from one frontend:
// - default: the Tauri desktop app (`#platform` → src/lib/platform/tauri.ts via package.json imports)
// - `--mode web`: the web app / PWA (`#platform` → web.ts, WebAssembly core, service worker),
//   built into build-web/. BASE_PATH sets the URL prefix, e.g. "/photowrench" for GitHub Pages.
//
// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const web = mode === "web";
  return {
    plugins: [
      // Must run before Vite's own resolution, which would follow package.json `imports`.
      web && {
        name: "photowrench-web-platform",
        enforce: "pre",
        resolveId(id) {
          if (id === "#platform") return fileURLToPath(new URL("./src/lib/platform/web.ts", import.meta.url));
        },
      },
      // Tauri has no Node.js server for SSR, so adapter-static with an index.html fallback
      // runs the app in SPA mode.
      // See: https://svelte.dev/docs/kit/single-page-apps
      // See: https://v2.tauri.app/start/frontend/sveltekit/
      sveltekit({
        preprocess: vitePreprocess(),
        adapter: adapter({
          pages: web ? "build-web" : "build",
          assets: web ? "build-web" : "build",
          fallback: "index.html",
        }),
        paths: { base: web ? (process.env.BASE_PATH ?? "") : "" },
        // The web platform registers the service worker itself; the desktop app never does.
        serviceWorker: { register: false },
      }),
    ],

    worker: { format: "es" },

    // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
    //
    // 1. prevent Vite from obscuring rust errors
    clearScreen: false,
    // 2. tauri expects a fixed port, fail if that port is not available
    server: {
      port: web ? 1430 : 1420,
      strictPort: true,
      host: host || "127.0.0.1",
      hmr: host
        ? {
            protocol: "ws",
            host,
            port: 1421,
          }
        : undefined,
      watch: {
        // 3. tell Vite to ignore watching `src-tauri`
        ignored: ["**/src-tauri/**", "**/target/**"],
      },
    },
  };
});
