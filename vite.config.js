import { defineConfig } from "vite";
import { sveltekit } from "@sveltejs/kit/vite";
import adapter from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
// @ts-expect-error type error without @types/node package
import process from "node:process";
// @ts-expect-error type error without @types/node package
import { fileURLToPath } from "node:url";
// @ts-expect-error type error without @types/node package
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const host = process.env.TAURI_DEV_HOST;

/** Folders of the npm packages that end up in the app, read by scripts/licenses.mjs. */
const bundled = new Set();
const recordPackages = () => ({
  name: "photowrench-bundled-packages",
  /** @this {any} @param {unknown} _options @param {Record<string, any>} bundle */
  generateBundle(_options, bundle) {
    if (this.environment.name === "ssr") return; // only used while building
    for (const chunk of Object.values(bundle)) {
      for (const id of Object.keys(chunk.modules ?? {})) {
        const dir = /^\0?(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(id.replaceAll("\\", "/"))?.[1];
        // Helpers that the build tools add to the bundle have ids like "\0vite/preload-helper.js".
        const tool = /^\0(vite|rolldown)\//.exec(id)?.[1];
        if (dir) bundled.add(dir);
        else if (tool) bundled.add(`node_modules/${tool}`);
      }
    }
    mkdirSync(".svelte-kit", { recursive: true });
    writeFileSync(".svelte-kit/bundled-packages.json", JSON.stringify([...bundled].sort()));
  },
});

// Two targets from one frontend:
// - default: the Tauri desktop app (`#platform` → src/lib/platform/tauri.ts via package.json imports)
// - `--mode web`: the web app / PWA (`#platform` → web.ts, WebAssembly core, service worker),
//   built into build-web/. Its page finds all files relative to its own address, so one build runs
//   at the root of a domain and in any folder.
//
// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const web = mode === "web";
  return {
    // Shown in the About dialog of the web app. The desktop app asks Tauri.
    define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync("package.json", "utf8")).version) },
    plugins: [
      recordPackages(),
      // Must run before Vite's own resolution, which would follow package.json `imports`.
      web && {
        name: "photowrench-web-platform",
        enforce: "pre",
        resolveId(id) {
          if (id === "#platform") return fileURLToPath(new URL("./src/lib/platform/web.ts", import.meta.url));
        },
      },
      // Tauri has no Node.js server for SSR, so adapter-static with an index.html fallback
      // runs the app in SPA mode. The web app has no fallback page, because its paths would be
      // absolute: src/routes/+layout.ts prerenders the page instead.
      // See: https://svelte.dev/docs/kit/single-page-apps
      // See: https://v2.tauri.app/start/frontend/sveltekit/
      sveltekit({
        preprocess: vitePreprocess(),
        adapter: adapter({
          pages: web ? "build-web" : "build",
          assets: web ? "build-web" : "build",
          fallback: web ? undefined : "index.html",
        }),
        paths: { relative: true },
        // The web platform registers the service worker itself; the desktop app never does.
        serviceWorker: { register: false },
      }),
    ],

    worker: { format: "es", plugins: () => [recordPackages()] },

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
