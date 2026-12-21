# PW-0001: Web app (PWA) version

- **Status:** Implemented
- **Type:** Feature

## Summary

PhotoWrench also runs in the browser as an installable Progressive Web App, on desktop, Android
and iPhone. It uses the same Rust correction core as the desktop app, compiled to WebAssembly, and
has its own phone-friendly UI. All processing happens on the user's device; the server only
delivers static files.

## Motivation

- Most photos that need correcting are on the phone. Today they have to be copied to a computer.
- A PWA needs no App Store, no Apple developer account and no code signing.
- Most code can be reused: the preview already runs as a WebGL2 shader in the webview, and the
  correction math in `edge_stretch.rs` is plain Rust without platform dependencies.
- Photos never leave the device, which is good for privacy, and hosting costs nothing
  (static hosting, e.g. GitHub Pages or Cloudflare Pages). Server load does not depend on how many
  images are edited.

Alternatives considered: Tauri Mobile (desktop UI does not fit a phone, photo library needs
plugins, iOS needs the paid Apple account) and native Swift/Kotlin apps (best integration, e.g.
as a Photos editing extension, but everything is built twice). The PWA gives the most benefit for
the effort.

## Scope

In:

- Shared Rust core used natively by the desktop app and as WASM by the web app.
- Web build of the frontend with a platform layer (Tauri vs. browser).
- Mobile UI: pick one or more images, edit one image full screen, save.
- Desktop browser UI: same as the Tauri app where the browser allows it (folder view in
  Chromium-based browsers).
- PWA: web app manifest, service worker, offline use, installable to the home screen.
- Full-resolution export in the browser, including 48 MP phone photos on iPhone.
- Hosting on a static host with automatic deployment from `main`.

Out (non-goals):

- Any server-side processing, accounts or cloud storage.
- Direct write access to the phone's photo library (browsers don't offer it).
- Receiving shared images on iOS ("Share to PhotoWrench"); iOS does not support the Web Share
  Target API.
- App Store distribution.

## Behaviour

**Opening images**

- Desktop Chrome/Edge: "Open folder" uses the File System Access API (`showDirectoryPicker`) and
  shows the same thumbnail grid as the desktop app.
- All other browsers and phones: "Open images" uses `<input type="file" accept="image/*" multiple>`.
  On phones this opens the photo picker. The picked images form the list for paging.
- Android (installed PWA): PhotoWrench appears in the share sheet (Web Share Target API), e.g.
  from Google Photos, and opens the shared image in the editor.

**Editing**

- Same corrections and settings as the desktop app (see SPEC.md).
- Mobile layout: image full screen, correction panel as a bottom sheet, before/after by holding
  a button (instead of the C key), paging by swiping.

**Saving**

- Chrome/Edge with an opened folder: save copy (`_corr`) or overwrite, as on desktop.
- Otherwise: the corrected file is offered via the Web Share API (`navigator.share` with a file).
  On iOS this shows the share sheet with "Save Image", which puts it back into Photos. Where
  sharing files is not supported, the file is downloaded as `<name>_corr.<ext>`.
- Format: JPEG stays JPEG (quality 95), PNG stays PNG. HEIC input is saved as JPEG in the browser.
- EXIF and ICC profile are kept, with the same fix-ups as on desktop (orientation, pixel size,
  thumbnail removed).

## Technical approach

**Shared core crate**

- New crate `photowrench-core` (workspace member) with everything that has no Tauri or OS
  dependency: `edge_stretch.rs` (math, `Mapping`, `apply`), decode/encode through the `image` crate,
  EXIF reading (`kamadak-exif`) and the EXIF fix-up from `save.rs`.
- `src-tauri` depends on the core; HEIC via `sips`, file access, cache and the `pwimg://`
  protocol stay in `src-tauri`.
- A thin `wasm-bindgen` wrapper (e.g. `photowrench-wasm`) exposes `edge_stretch_mapping`,
  `image_info` and `render_full(bytes, settings) -> bytes` to JavaScript.
- `rayon` is not available in WASM without threads. The core gets a `parallel` feature (on for
  desktop); the web build runs single-threaded inside a Web Worker. Multi-threaded WASM
  (`wasm-bindgen-rayon`) needs cross-origin isolation (COOP/COEP headers), which GitHub Pages
  cannot set; evaluate later.

**Frontend**

- A platform interface (`src/lib/platform/`) with two implementations: `tauri.ts` (current
  `invoke` calls and `pwimg://` URLs) and `web.ts` (WASM worker, `File`/`Blob` URLs, File System
  Access API). `api.ts` and `edgeStretch.ts` go through it.
- The preview stays on the GPU (`EdgeStretchCanvas`, `edgeStretchShader.ts`) unchanged. The 2048 px preview
  texture is created in the browser (`createImageBitmap` with `resizeWidth`/`resizeHeight`).
- Thumbnails are created with `createImageBitmap` and kept in memory (no disk cache).
- Separate route or layout for small screens; shared components where possible.
- SvelteKit static adapter is already used, so the web build is the same app with a different
  platform module, selected at build time (`npm run build:web`).

**HEIC**

- Safari decodes HEIC natively (`createImageBitmap`); on iOS the photo picker usually converts
  HEIC to JPEG anyway.
- Other browsers: a WASM HEIC decoder (e.g. libheif compiled to WASM), loaded only when a HEIC
  file is opened. Check the license (libheif is LGPL) before adding it.

**Memory on iPhone**

- Safari limits canvas size and the memory of a tab. A 48 MP image is about 190 MB as RGBA8, so
  input and output together are already close to what iOS allows.
- The export therefore runs in horizontal bands: decode once, compute the output band by band
  with `source_of`, and feed each band to a streaming JPEG encoder, so the full output image is
  never held in memory. No canvas is used for the export.
- If decoding at full size fails, show a clear error instead of crashing the tab.

**PWA and hosting**

- `manifest.webmanifest` (name, icons from the existing app icon, `display: standalone`,
  `share_target` for Android), service worker that pre-caches the app shell and the WASM file
  (e.g. via `vite-plugin-pwa`).
- GitHub Actions workflow builds the web version on every push to `main` and deploys it to
  GitHub Pages.

## Acceptance criteria

- The desktop app works as before and its tests pass; `edge_stretch.rs` exists only once (in the core).
- The web app opens images, shows the live preview and saves a corrected file in current Chrome,
  Firefox and Safari on desktop, Chrome on Android and Safari on iOS.
- A saved file from the web app is identical (within JPEG encoding differences) to the file the
  desktop app saves with the same settings.
- A 48 MP JPEG can be exported on a current iPhone without the tab crashing.
- After the first visit the app works offline and can be added to the home screen.
- On Android, sharing an image from Google Photos to the installed PWA opens it in the editor.
- No image data is sent over the network (checked in the browser's network panel).

## Open questions

- Hosting: GitHub Pages under `rphki.github.io/photowrench` or a custom domain?
- Mobile UI: own route, or responsive layout of the existing views?
- HEIC in Chrome/Firefox: worth the extra WASM size, or just ask users to share as JPEG?
- Does the desktop app later switch to the shared WASM-free core only, or should the Tauri
  frontend also be able to use the WASM path (e.g. for testing)?

## Decisions (implementation)

- **Shared core** as planned, see PW-0010 (also shares the dictionaries and the shader). The
  desktop app keeps its Tauri commands with the native core and never loads the WASM.
- **Hosting:** GitHub Pages at `https://rphki.github.io/photowrench/`, built and deployed by
  `.github/workflows/web.yml` (base path from `actions/configure-pages`). Pull requests only build.
- **Mobile UI:** responsive layout of the same views (below 700 px width), no own route: grid
  without the preview column, tap opens an image (touch screens), editor with the image on top
  and the panel as a scrollable sheet below, paging by swiping the image (the arrow buttons are
  hidden), *Hold: original* button for before/after.
- **Platform layer:** `#platform` resolves to `tauri.ts` (package.json `imports`) or, in
  `vite build --mode web`, to `web.ts` (a `resolveId` plugin; a plain alias does not override
  package imports). In-app dialogs replace native ones in the browser.
- **Worker:** export and face detection run in one module worker; the page and the worker share
  one `.wasm` file (the page passes its URL, `scripts/build-wasm.sh` removes the glue's default
  URL so Vite does not emit a second copy).
- **Service worker:** hand-written SvelteKit service worker (`src/service-worker/`), no
  `vite-plugin-pwa`: pre-caches the build and the static files per version, network first for the
  page. Registered by `web.ts` only, outside dev.
- **Android share target:** the service worker takes the POST, keeps the files in a cache and
  redirects to `?share-target`; the app opens them (one image goes straight to the editor).
- **HEIC:** no WASM HEIC decoder. Safari decodes HEIC itself and the file is saved as JPEG;
  other browsers cannot open it (the iOS photo picker usually delivers JPEG anyway).
- **Memory:** no banded export yet; the export decodes and warps the whole image in the worker.
  A 48 MP export on an iPhone is untested and may run out of memory (known limitation).
- **Saving without a folder:** a dialog offers *Share* (share sheet, "Save Image" on iOS) or
  *Download*, because `navigator.share` needs a fresh user gesture after the export.

## Doc updates after implementation

- SPEC.md: Purpose names the web app; Supported formats and Saving get the browser differences;
  Distribution names the web address.
- ARCHITECTURE.md: Stack and Big picture show the core crate, the WASM wrapper and the platform
  layer; Build and release names the Pages workflow.
- README.md: web build and deploy commands.
