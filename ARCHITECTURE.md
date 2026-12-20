# PhotoWrench – Architecture

High-level map of the code, so you can find the right file without scanning the repo.
For what the app does, see [SPEC.md](SPEC.md).

## Stack

- **Tauri 2** desktop shell. Backend in **Rust** (`src-tauri/`), frontend in **SvelteKit 3 + Svelte 5
  (runes) + TypeScript** (`src/`), built as a static SPA (`adapter-static`, no SSR). SvelteKit is
  configured in `vite.config.js`; `src/lib` is imported as `#lib/...` (subpath import in `package.json`).
- Rust crates: `image` (decode/encode), `kamadak-exif` (EXIF), `rayon` (parallel warp),
  `tokio` (semaphore), `tauri-plugin-dialog` (folder picker and native dialogs).
- HEIC/HEIF goes through the macOS system tool `sips` (decode to JPEG, encode back); other
  platforms have no HEIC support.
- Repo docs and code comments are English. UI strings live in dictionaries for en (base), de, es, it, fr
  (see [UI languages](#ui-languages)).

## Big picture

```
Frontend (webview, src/)                         Backend (Rust, src-tauri/src/)
  routes/+page.svelte   root view switch           lib.rs       Tauri commands, app setup
  lib/Browser.svelte    grid + Preview.svelte      library.rs   folder scan, EXIF info
  lib/Editor.svelte     editor + EdgeStretchCanvas      edge_stretch.rs    correction math (source of truth)
  lib/state.svelte.ts   AppState store             imaging.rs   decode, cache, pwimg:// protocol
  lib/api.ts, edgeStretch.ts invoke wrappers            save.rs      full-res render, encode, metadata
  lib/edgeStretchShader.ts   WebGL2 GPU preview    i18n.rs      UI language, backend texts, macOS menu
  lib/i18n/             UI strings per language

  Frontend ── invoke(command) ──────────────────►  lib.rs
  Frontend ◄── <img src="pwimg://…"> JPEG bytes ── imaging.rs
```

Two channels between frontend and backend:

1. **Tauri commands** (`invoke`), all defined in `src-tauri/src/lib.rs`:
   `open_folder`, `image_info`, `edge_stretch_mapping`, `render_corrected`, `save_target`, `save_corrected`,
   `ui_language`.
   Frontend wrappers live in `src/lib/api.ts` and `src/lib/edgeStretch.ts`.
2. **Custom URI protocol `pwimg://`** for all image pixels shown in the UI
   (`pwimg://localhost/<url-encoded path>?s=<size>`, size 512 = thumbnail, 2048 = preview,
   0 = full). Handled in `imaging.rs`, which decodes, applies EXIF orientation, resizes, encodes
   JPEG and caches the result in the app cache dir (`images/`, key = path + size + mtime + length).
   A semaphore limits parallel decodes.

**Security boundary:** the backend remembers the opened folder (`OpenFolder` state). Every command
and every `pwimg://` request checks `imaging::is_allowed`: the canonical path must be an image file
directly inside that folder.

## Backend modules (`src-tauri/src/`)

| File | Responsibility |
| --- | --- |
| `main.rs` | Entry point, calls `photowrench_lib::run()`. |
| `lib.rs` | Registers plugin, state, `pwimg` protocol, the localized macOS menu and all `#[tauri::command]`s. Heavy work runs in `spawn_blocking`. |
| `i18n.rs` | Detects the UI language from the system (`sys-locale`), translated backend messages (`Msg`, `tr`, `tr_with`), localized copy of Tauri's default menu. |
| `library.rs` | Supported extensions, `scan_folder` (non-recursive, natural sort), `read_info` (EXIF for the preview panel and focal length). |
| `imaging.rs` | `load_oriented` (decode + EXIF rotation, HEIC via `sips`), `load_for_save` (pixels + EXIF + ICC), JPEG encode, thumbnail/preview cache, `pwimg://` handler, `is_allowed`. |
| `edge_stretch.rs` | `EdgeStretchSettings`, `Mapping` (per-image constants, `source_of` inverse mapping), `apply` (CPU warp with rayon). Contains the math docs. |
| `save.rs` | `target` (copy name `_corr`), `save` (full-res apply, encode in source format, atomic temp-file + rename), EXIF fix-up (orientation, pixel size, drop thumbnail), HEIC via `sips`. |

Unit tests sit in `#[cfg(test)]` blocks inside each module (`cd src-tauri && cargo test`).

**App icon:** `src-tauri/icons/icon.svg` is the source (grey adjustable wrench gripping an orange image
file). After changing it, regenerate all sizes with `npx tauri icon src-tauri/icons/icon.svg -o src-tauri/icons`,
delete the generated `android/`, `ios/` and `64x64.png` (not used), and copy `32x32.png` to `static/favicon.png`.

## Frontend (`src/`)

| File | Responsibility |
| --- | --- |
| `routes/+layout.ts` | SPA mode; awaits `initI18n()` so the language is set before the first render. |
| `routes/+page.svelte` | Root: switches between Browser and Editor (Browser stays mounted to keep scroll and thumbnails), global ⌘O, close-window guard, global CSS variables. |
| `lib/state.svelte.ts` | `AppState` singleton `app`: folder, images, selection, view (`browse`/`edit`), edge stretch settings, dirty tracking, save flow and dialogs, paging. Persists last folder in `localStorage`. |
| `lib/api.ts` | Types (`ImageEntry`, `ImageInfo`, `SaveTarget` …), size constants, `imageUrl()` for `pwimg://`. |
| `lib/edgeStretch.ts` | `EdgeStretchSettings` type (mirrors Rust), defaults, `edgeStretchMapping`, `renderCorrected`, `saveCorrected`, `edgeStretchKey` for dirty checks. |
| `lib/Browser.svelte` | Thumbnail grid, size slider, resizable preview column, keyboard navigation. |
| `lib/Preview.svelte` | Preview image and file/EXIF info of the selected image. |
| `lib/ProgressiveImage.svelte` | Shows the small cached image first, fades in the large one. |
| `lib/Editor.svelte` | Editor view: correction panel, focal length from EXIF, before/after, paging, ⌘S; chooses GPU preview or CPU fallback. |
| `lib/EdgeStretchCanvas.svelte` | WebGL2 canvas that renders the correction live from a 2048 px texture. |
| `lib/edgeStretchShader.ts` | GLSL shaders for the GPU preview. |
| `lib/i18n/` | `en.ts` (base dictionary, defines the keys), `de/es/it/fr.ts`, `index.ts` with `initI18n`, `t`, `tn` (plurals) and `Intl` formatters. |

## Correction pipeline

- **Preview (GPU):** Editor asks Rust for `edge_stretch_mapping` (constants derived from settings and
  image size), `EdgeStretchCanvas` feeds them to the fragment shader, which does the inverse mapping
  per pixel. Without WebGL2 the Editor falls back to `render_corrected` (CPU in Rust, JPEG back).
- **Save (CPU):** `save_corrected` → `save.rs` loads the original at full resolution, runs
  `edge_stretch::apply`, encodes in the source format, writes atomically, then re-scans the folder.

**Invariant:** `src-tauri/src/edge_stretch.rs` is the source of truth for the math.
`src/lib/edgeStretchShader.ts` must implement the same formulas, and `EdgeStretchSettings` must match in
`edge_stretch.rs` and `edgeStretch.ts`. Change them together.

## UI languages

- **One source for the language:** `i18n.rs` picks it once per process from the system's preferred
  languages (first whose primary subtag is en/de/es/it/fr, else en). The frontend gets it through
  `ui_language`, because WKWebView's `navigator.language` is not reliable; `navigator.languages`
  is only the fallback. No in-app switch.
- **Frontend strings:** every UI text goes through `t("key")`. Add a new key to `en.ts` first; the
  other dictionaries are typed `Messages`, so a missing or extra key fails `npm run check`.
  Placeholders are `{name}`; plurals are `<key>.one`/`<key>.other` used via `tn()`.
  Feature names stay English in every dictionary.
- **Backend strings:** user-facing errors use `tr(Msg::…)`/`tr_with(Msg::…, detail)`; each language
  is one exhaustive `match`, so the compiler checks completeness.
- **macOS:** `src-tauri/Info.plist` (merged into the bundle by Tauri) lists the five
  `CFBundleLocalizations`, so system panels like the folder picker use the same language.

## Build and release

- `npm run tauri dev` for development, `npm run check` for the frontend type check.
- Checks: `scripts/checks.sh` runs the groups `frontend` (svelte-check), `rust-lint` (rustfmt, clippy
  with `-D warnings`) and `rust-test` (`cargo test`); `npm run check:all` runs all. Git hooks in
  `.githooks/` (enabled by the `prepare` script via `core.hooksPath`): `pre-commit` runs the fast
  groups for the staged files, `pre-push` runs everything. `.github/workflows/ci.yml` runs the same
  checks plus `npm run build` on pull requests and pushes to main; the Rust checks run on Linux,
  macOS and Windows, because `cfg(target_os)` code differs per platform.
- Config: `src-tauri/tauri.conf.json`, permissions in `src-tauri/capabilities/default.json`.
- `.github/workflows/release.yml` (tauri-action) builds unsigned macOS universal, Windows and
  Linux bundles on a `v*` tag and creates a draft GitHub Release.
- The version lives in three places: `tauri.conf.json`, `Cargo.toml`, `package.json`.

## Claude Code setup (`.claude/`)

- `settings.json` registers two hooks:
  - `hooks/session-start.sh` (SessionStart, cloud sessions only): installs the Linux libraries
    for `cargo test`, runs `npm ci` and `cargo fetch`, each only when its manifests changed.
  - `hooks/stop-check.sh` (Stop): runs the `frontend` checks when frontend files changed and
    `rust-lint` + `rust-test` when `src-tauri/` changed, each since its last passing run, and sends
    Claude back to fix failures.
- `rules/edge-stretch-math.md`: path-scoped rule that loads when the correction math files are touched.
