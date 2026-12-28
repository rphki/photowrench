# PhotoWrench – Architecture

High-level map of the code, so you can find the right file without scanning the repo.
For what the app does, see [SPEC.md](SPEC.md).

## Stack

- **Cargo workspace** at the repo root: `crates/core` (`photowrench-core`, shared math, codecs and
  EXIF, no Tauri or OS dependency), `src-tauri` (desktop backend) and `crates/wasm`
  (`photowrench-wasm`, `wasm-bindgen` wrapper of the core for the web app).
- **Tauri 2** desktop shell. Backend in **Rust** (`src-tauri/`), frontend in **SvelteKit 3 + Svelte 5
  (runes) + TypeScript** (`src/`), built as a static SPA (`adapter-static`, no SSR). SvelteKit is
  configured in `vite.config.js`; `src/lib` is imported as `#lib/...` (subpath import in `package.json`).
- Rust crates: `image` (decode/encode), `kamadak-exif` (EXIF), `rustface` (face detection), `rayon` (parallel warp, core feature
  `parallel`, off in WASM), `tokio` (semaphore), `tauri-plugin-dialog` (folder picker and native
  dialogs), `tauri-plugin-single-instance` (Windows and Linux), `trash` (system trash), `wasm-bindgen` + `serde-wasm-bindgen` (WASM crate).
- **Web app** (PWA): the same frontend built with `vite build --mode web` into `build-web/`, with
  the core as WebAssembly (`wasm-bindgen`, output in `src/lib/wasm/`, only the `.d.ts` is
  committed) and a service worker. See [Platform layer](#platform-layer-desktop-vs-web).
- HEIC/HEIF goes through the macOS system tool `sips` (decode to JPEG, encode back); other
  platforms have no HEIC support.
- Repo docs and code comments are English. UI strings live in dictionaries for en (base), de, es, it, fr
  (see [UI languages](#ui-languages)).

## Big picture

```
Frontend (webview, src/)                         Backend (Rust, src-tauri/src/)
  routes/+page.svelte   root view switch           lib.rs       Tauri commands, app setup
  lib/Browser.svelte    grid + Preview.svelte      library.rs   folder scan
  lib/Editor.svelte     editor, CorrectionCanvas,  imaging.rs   files, HEIC, cache, pwimg:// protocol
                        GuideLines, FaceEditor     save.rs      save paths, atomic write, HEIC
  lib/state.svelte.ts   AppState store             i18n.rs      UI language, backend texts, desktop menu
  lib/api.ts, correction.ts  calls via platform/        │
  lib/correctionShader.ts    WebGL2 GPU preview         │
  lib/i18n/*.json       UI strings (also read           ▼
                        by i18n.rs)                Core (Rust, crates/core/src/), also built as WASM
                                                   correction.rs    settings, chained mapping, warp
                                                   edge_stretch.rs  edge stretch math
                                                   perspective.rs   camera rotation, line solver
                                                   center_bloat.rs  face model, face detection
                                                   codec.rs         decode + orientation, encode
                                                   metadata.rs      EXIF info, EXIF fix-up

  Frontend ── invoke(command) ──────────────────►  lib.rs
  Frontend ◄── <img src="pwimg://…"> JPEG bytes ── imaging.rs
```

Two channels between frontend and backend:

1. **Tauri commands** (`invoke`), all defined in `src-tauri/src/lib.rs`:
   `open_folder` (folder, or an image with its folder), `take_open_request`, `dates_taken`, `rename_image`,
   `rename_images`, `trash_images`, `transfer_images`, `undo_change`, `tree_roots`, `subfolders`, `popup_image_menu`, `image_info`, `correction_mapping`, `solve_perspective`, `detect_faces`, `render_corrected`,
   `save_target`, `save_corrected`, `ui_language`, `enable_zoom_menu`, `popup_zoom_menu`.
   Frontend wrappers live in `src/lib/api.ts` and `src/lib/correction.ts`.
2. **Custom URI protocol `pwimg://`** for all image pixels shown in the UI
   (`pwimg://localhost/<url-encoded path>?s=<size>`, size 512 = thumbnail, 2048 = preview,
   0 = full). Handled in `imaging.rs`, which decodes, applies EXIF orientation, resizes, encodes
   JPEG and caches the result in the app cache dir (`images/`, key = path + size + mtime + length).
   The desktop viewer requests `s=0&original=1` under the same access check. JPEG, PNG and
   WebP pass through to the webview, HEIF uses the system conversion and other formats are
   decoded, oriented and sent as PNG. A semaphore limits parallel decodes.

**Security boundary:** the backend remembers the opened folder (`OpenFolder` state). Every command
and every `pwimg://` request checks `imaging::is_allowed`: the canonical path must be an image file
directly inside that folder. Images can only be moved into its direct subfolders. `subfolders` lists folder names
anywhere, like `open_folder`.

## Platform layer (desktop vs. web)

Components never call Tauri or browser file APIs directly. `src/lib/api.ts` and `correction.ts`
call `platform` from `#platform`, which implements `Platform` (`src/lib/platform/types.ts`):

| | Desktop (`platform/tauri.ts`) | Web (`platform/web.ts`) |
| --- | --- | --- |
| Selected by | `imports` in `package.json` (default) | `resolveId` plugin in `vite.config.js` (`--mode web`) |
| Open | Tauri commands, folder dialog | `showDirectoryPicker` (Chromium desktop) or `<input type=file>` |
| Image URLs | `pwimg://` | Blob URLs made with `createImageBitmap` + canvas (in memory; queue of 2, on phones 1, with retries) |
| Mapping, line solver, EXIF | Tauri commands (native core) | WASM core on the main thread |
| Export, face detection | Tauri commands | WASM core in `platform/renderWorker.ts` (module worker) |
| File actions, marks, folder tree, sort by date, open requests | Tauri commands and events | `files` and `openRequests` are `null`, the UI hides them. `files` also decides between the desktop and the web layout |
| Save | `save_corrected` (atomic write) | `createWritable` into the folder, else share sheet / download |
| Dialogs, close guard | native dialogs, window close event | `Dialog.svelte` (`dialogs.svelte.ts`), `beforeunload` |

A new service worker waits after installing, so an open page keeps the files of its version.
`platform/serviceWorker.ts` checks for updates (start, return to foreground, hourly) and reports a
waiting version through `platform.onUpdateReady` (`null` on the desktop) to `UpdateHint.svelte`.

Web-only pieces: `static/manifest.webmanifest` and `static/pwa/` (icons, rendered by
`scripts/pwa-icons.cjs`), `src/service-worker/` (pre-cache per build version, network-first page,
Android `share_target` POST → cache → `?share-target`, picked up by `platform.sharedImages()`).
Layout switches to phone mode by CSS below 700 px; touch behaviour (`touchScreen` in
`state.svelte.ts`) is tap to open, hold to compare, swipe to page.

## Backend modules (`src-tauri/src/`)

| File | Responsibility |
| --- | --- |
| `main.rs` | Entry point, calls `photowrench_lib::run()`. |
| `lib.rs` | Registers plugin, state, `pwimg` protocol, the localized desktop menu and all `#[tauri::command]`s. Heavy work runs in `spawn_blocking`. |
| `i18n.rs` | Detects the UI language from the system (`sys-locale`), backend messages (`Msg`, `tr`, `tr_with`) and a localized copy of Tauri's default menu, with texts from the shared `src/lib/i18n/*.json`. |
| `about.rs` | Menu item *About*: brings the main window to the front and sends the event `about`. The links of the dialog are opened by `tauri-plugin-opener` and allowed in `capabilities/default.json`. |
| `library.rs` | Supported extensions, `scan_folder` (canonical folder, parent and naturally sorted child directories separate from images), `subfolders` and `drives` for the folder tree, `read_info` (opens the file, parsing is in the core). |
| `imaging.rs` | `load_oriented` / `load_for_save` (file or HEIC via `sips`, then `codec`), thumbnail/preview cache, `pwimg://` handler, `is_allowed`. |
| `files.rs` | `rename`, `rename_all` (keep the extension, never replace a file) and `trash` (fails where there is no trash). |
| `relocate.rs` | `relocate` moves several files, all or none, also when they swap names; `Undo` and `LastChange` (state) for the last such change. |
| `transfer.rs` | Moves or copies images into a subfolder, with a choice for taken names. |
| `open_request.rs` | Path the system asked to open (command line, `RunEvent::Opened` on macOS, second instance on Windows and Linux). Waits until the frontend takes it; `open-request` announces one while the app runs. |
| `save.rs` | `target` (copy name `_corr`), `save` (full-res apply, encode in source format, atomic temp-file + rename), HEIC via `sips`. |

**File associations** are platform configuration next to `tauri.conf.json`: `tauri.macos.conf.json`
(rank `Alternate`) and `tauri.linux.conf.json` (MIME types). On Windows, Tauri's associations would replace
the default app, so `tauri.windows.conf.json` adds `OpenWithProgids` entries through
`windows/open-with.nsh` (NSIS). Keep the extensions in step with
`IMAGE_EXTENSIONS` in `library.rs`.

## Core (`crates/core/src/`) and WASM wrapper (`crates/wasm/src/lib.rs`)

| File | Responsibility |
| --- | --- |
| `correction.rs` | `Settings` (focal length, auto crop, one struct per correction), `Mapping` (per-image constants of the whole chain, `source_of` inverse mapping, auto crop), `apply` (CPU warp, parallel with the `parallel` feature). |
| `edge_stretch.rs` | `EdgeStretchSettings`, `EdgeMapping` (constants and inverse of the edge stretch step). Contains the math docs. |
| `perspective.rs` | `PerspectiveSettings`, homographies of the virtual camera rotation, `solve` (guide lines → settings). Contains the math docs. |
| `center_bloat.rs` | `CenterBloatSettings`, face ellipses, `FaceMapping` (paraboloid face model, inverse with Newton steps), distance estimate, `detect_faces` (`rustface` with the embedded SeetaFace model in `crates/core/models/`). Contains the math docs. |
| `codec.rs` | `decode` (pixels + EXIF orientation + EXIF block + ICC + format), `decode_oriented`, `encode` in the source format with metadata (JPEG q95, PNG), `encode_jpeg`. |
| `metadata.rs` | `ImageInfo` and `read_info` (EXIF values for the UI), `read_date_taken` (for sorting), `fix_exif` (orientation, pixel size, drop thumbnail). |
| `crates/wasm` | `correctionMapping`, `solvePerspective`, `detectFaces`, `imageInfo`, `render` (full-res correction, encoded in the source format), `renderRgba` (pixels decoded by the browser, e.g. HEIC in Safari, to JPEG) for JavaScript. |

Unit tests sit in `#[cfg(test)]` blocks inside each module (`cargo test` at the repo root).

**App icon:** `src-tauri/icons/icon.svg` is the source (grey adjustable wrench gripping an orange image
file). After changing it, regenerate all sizes with `npx tauri icon src-tauri/icons/icon.svg -o src-tauri/icons`,
delete the generated `android/`, `ios/` and `64x64.png` (not used), and copy `32x32.png` to `static/favicon.png`.

## Frontend (`src/`)

| File | Responsibility |
| --- | --- |
| `routes/+layout.ts` | SPA mode; awaits `initI18n()` so the language is set before the first render. |
| `routes/+page.svelte` | Root: switches between Browser, Editor and Arrange (Browser stays mounted to keep scroll and thumbnails), global ⌘O, close-window guard, global CSS (variables, buttons, the `.toolbar` header and the slim `.bar` of the desktop app). |
| `lib/state.svelte.ts` | `AppState` singleton `app`: folder, images, selection, view (`browse`/`edit`/`arrange`), marks and changes to several files with undo, correction settings, guide lines, dirty tracking, save flow and dialogs, paging. Persists last folder in `localStorage`. |
| `lib/imageSort.ts` | Order of the images: remembered choice, dates taken (cached), sorting. `AppState` applies it to every new list, so paging and the viewer follow it. |
| `lib/marks.ts`, `lib/recent.ts`, `lib/layout.svelte.ts` | Remembered in `localStorage` (desktop): marked names per folder, recent folders with pictures, shown or hidden parts of the window. |
| `lib/numbering.ts`, `lib/paths.ts` | New names for *Sort and rename*; folder names and ancestors. |
| `lib/api.ts` | Re-exports the platform types and `platform`, size constants, `imageUrl()`, `imageInfo()`. |
| `lib/platform/` | Platform layer, see [above](#platform-layer-desktop-vs-web). |
| `lib/dialogs.svelte.ts`, `lib/Dialog.svelte` | In-app dialog (web app). |
| `lib/About.svelte` | About dialog, shown while `app.about` is set; photo in `lib/photo/` (own license). |
| `lib/Licenses.svelte` | List of third-party licenses, in the About dialog. |
| `lib/base.css` | Colors, font and buttons shared by the pages. |
| `lib/Footer.svelte` | Copyright line that opens the About dialog (web app). |
| `lib/UpdateHint.svelte` | Bar offering to reload into a new version (web app). |
| `service-worker/` | Service worker of the web app (own `tsconfig.json`, checked by `npm run check`). |
| `lib/correction.ts` | `CorrectionSettings` and `CorrectionMapping` types (mirror Rust), defaults and ranges, `correctionMapping`, `solvePerspective`, `renderCorrected`, `saveCorrected`, `correctionKey` for dirty checks. |
| `lib/Brand.svelte`, `lib/LanguageSwitch.svelte`, `lib/Icon.svelte` | App icon and name in the web header (`static/pwa/header-icon.png`), opens the About dialog; language switch at its right end; icons for buttons. |
| `lib/Browser.svelte` | Combined desktop grid with directory selection and scroll restoration, image-only paging indexes, size slider, resizable preview column, keyboard navigation, start page (pictures in `lib/assets/`). |
| `lib/OverviewBar.svelte`, `lib/FolderTree.svelte`, `lib/StartPage.svelte` | Header, folder tree (reads folders when unfolded) and start page of the desktop app. |
| `lib/MarkBar.svelte`, `lib/TransferDialog.svelte`, `lib/Toast.svelte` | Actions for marked images, question for the subfolder, short feedback with undo (desktop). |
| `lib/Arrange.svelte` | Ordering by dragging (pointer events) and numbered names (desktop). |
| `lib/Preview.svelte` | Preview image and file/EXIF info of the selected image. |
| `lib/Thumbnail.svelte` | Thumbnail in the grid, or a short text if it cannot be shown. |
| `lib/ProgressiveImage.svelte` | Shows the small cached image first, fades in the large one. |
| `lib/Viewer.svelte` | Original-only modal over the mounted grid or editor. Platform.enterViewer restores webview focus after switching window modes and supplies its restore callback. Native `viewer-zoom` events and keyboard input share the same actions. |
| `lib/viewerZoom.js` | Physical-pixel zoom steps and bounded layout around a normalized image center. Tested by `scripts/viewer-zoom.test.mjs`. |
| `lib/Editor.svelte` | Editor view: correction panel with tool help (pictures in `lib/assets/`), focal length from EXIF, guide line mode, before/after, paging, ⌘S; chooses GPU preview or CPU fallback. |
| `lib/CorrectionCanvas.svelte` | WebGL2 canvas that renders the corrections live from a 2048 px texture; optional overlay snippet on top of the image. Redraws after a lost GPU context. |
| `lib/GuideLines.svelte` | SVG overlay to draw and move perspective guide lines (preview pixel coordinates). |
| `lib/FaceEditor.svelte` | SVG overlay to move, resize, rotate, add and remove the Center Bloat face ellipses. |
| `lib/correctionShader.ts` | GLSL shaders for the GPU preview. |
| `lib/features.ts`, `lib/features.json` | Build-time feature flags for desktop and web (defaults in the JSON, override with `VITE_FEATURE_<NAME>=1` or `0`). A disabled feature is only hidden in the UI. |
| `lib/i18n/` | `en.json` (base dictionary, defines the keys), `de/es/it/fr.json`, `index.ts` with `initI18n`, `switchLang`, `t`, `tn` (plurals) and `Intl` formatters. |

The desktop viewer handles wheel input and WebKit gestures on its modal dialog.
It converts scrolling to CSS pixels and pinch input (including Chromium Ctrl-wheel)
to scale factors. `viewerZoom.js` adjusts the image center around the pointer before
applying the same bounds as drag and keyboard zoom.

## Correction pipeline

- **One mapping:** forward order center bloat (faces) → perspective → edge stretch → aspect → auto crop zoom; the warp
  runs it backwards per output pixel (`output → ÷zoom → ÷aspect → edge⁻¹ → H⁻¹ → faces⁻¹ → original`), so
  the image is resampled once.
- **Preview (GPU):** Editor asks Rust for `correction_mapping` (constants derived from settings and
  image size), `CorrectionCanvas` feeds them to the fragment shader, which does the inverse mapping
  per pixel. Without WebGL2 the Editor falls back to `render_corrected` (CPU in Rust, JPEG back).
- **Guide lines:** `GuideLines` edits them over the uncorrected preview; after each change the
  Editor calls `solve_perspective` and writes the result into the perspective settings.
- **Faces:** switching Center Bloat on calls `detect_faces` (1200 px grayscale, `rustface`);
  `FaceEditor` edits the ellipses, which are stored in original image coordinates.
- **Save (CPU):** `save_corrected` → `save.rs` loads the original at full resolution, runs
  `correction::apply`, encodes in the source format, writes atomically, then re-scans the folder.

**Invariant:** `crates/core/src/correction.rs`, `edge_stretch.rs`, `perspective.rs` and
`center_bloat.rs` are the source of truth for the math. `src/lib/correctionShader.ts` must implement the same formulas, and the
settings and mapping types must match `src/lib/correction.ts`. Change them together.

## UI languages

- **One source for the language:** `i18n.rs` picks it once per process from the system's preferred
  languages (first whose primary subtag is en/de/es/it/fr, else en). The frontend gets it through
  `ui_language`, because WKWebView's `navigator.language` is not reliable; `navigator.languages`
  is only the fallback. Only the web app has a switch (`LanguageSwitch.svelte`); it keeps the choice in
  `localStorage`. `t()` reads the reactive `i18n/language.svelte.ts`, so texts in templates and
  `$derived` change at once. Do not keep a translated text in a plain variable of the overview.
- **One set of texts:** `src/lib/i18n/<lang>.json`, read by the frontend and compiled into the
  backend (`include_str!` in `i18n.rs`), so desktop and web share them.
- **Frontend strings:** every UI text goes through `t("key")`. Add a new key to `en.json` first; the
  other dictionaries are typed `Messages`, so a missing key fails `npm run check`, and a Rust test
  fails when the five files do not have exactly the same keys.
  Placeholders are `{name}`; plurals are `<key>.one`/`<key>.other` used via `tn()`.
  Feature names stay English in every dictionary.
- **Backend strings:** user-facing errors use `tr(Msg::…)`/`tr_with(Msg::…, detail)`; `Msg::key`
  maps each message to its `backend.*`/`menu.*` key, and a test checks that every key exists.
- **macOS:** `src-tauri/Info.plist` (merged into the bundle by Tauri) lists the five
  `CFBundleLocalizations`, so system panels like the folder picker use the same language.

## Build and release

- `npm run tauri dev` for development, `npm run check` for the frontend type check.
- `scripts/local-checks.mjs` selects checks from Git changes and shares results across
  `check:changes`, submission, Git hooks and Claude Stop. `scripts/checks.sh` executes
  individual type, viewer, native and WASM formatting and lint, Rust test, workflow and
  audit checks. Independent groups run in parallel. `check:all` forces a fresh full run. See the [selection table](WORKFLOW.md#local-verification).
- Separate content fingerprints in the Git directory under `photowrench-checks/` bind
  each check to its inputs and environment. Successful records are replaced atomically
  after input revalidation. Git hooks in `.githooks/` use the staged index for fast
  checks and all outgoing ref updates for pre-push. Automatic `others` platform selection
  uses matching native records only on a clean local revision.
- `.github/workflows/ci.yml` accepts manual dispatch and reusable workflow calls. A
  frontend job validates the requested SHA and computes the native matrix. Only the
  reusable call exposes packaging. Each OS checks and packages in the same job. The
  frontend SHA and distinct artifact IDs flow back to the caller. Platform jobs have
  read-only access. Ordinary pushes and PRs run no jobs.
- Web app: `npm run build:web` (WASM core via `scripts/build-wasm.sh`, needs the wasm32 target
  and `wasm-bindgen-cli` in the crate's version, then `vite build --mode web` into `build-web/`);
  `npm run dev:web` serves it on port 1430. `.github/actions/build-web` shares WASM lint,
  declaration verification and the Pages build. `.github/workflows/web.yml` forwards
  release publication to a main-branch dispatch pinned to the published SHA. Manual
  dispatch rebuilds main or a verified release. Only the final job has Pages write
  access. The workflow serializes deployments and rejects stale requests.
- **Third-party licenses:** `npm run build` and `npm run build:site` end with `scripts/licenses.mjs`, which writes
  `third-party-licenses.json` into the finished frontend. It combines `cargo-about` (Rust crates of all desktop
  targets, or of the WASM crate), the npm packages in the bundle (recorded by a plugin in `vite.config.js`), the
  Rust standard library and `third-party/` (components added by hand). The build stops at a license that is not
  accepted in `about.toml`. AppImage and MSI are not built, because they would ship GPL, LGPL and MS-RL code.
- Config: `src-tauri/tauri.conf.json`, permissions in `src-tauri/capabilities/default.json`.
- `.github/workflows/dependencies.yml` runs `cargo deny` (`deny.toml`) and `npm audit`, and
  the Linux and Web platform checks for Dependabot PRs. `.github/workflows/codeql.yml` runs the
  security scan. `release.yml` calls both. `.github/dependabot.yml` configures the updates.
- `.github/workflows/release.yml` requires the full reusable suite on a version tag
  or manual request. `scripts/release.py` validates versions, tag identity and artifacts,
  verifies installer digests after upload and binds the site digest, commit and run ID
  to the draft via an HTML comment. Only the final draft job writes release contents.
  Pages restores the matching site or verifies and rebuilds the exact commit on expiry.
  `scripts/test_release.py` uses isolated fixtures for both paths.
- The version lives in three places: `tauri.conf.json`, the workspace `Cargo.toml`, `package.json`.
  The workspace root also holds `Cargo.lock`, the release profiles and `target/`.

## Development workflow

- [WORKFLOW.md](WORKFLOW.md) describes the terminal and agent procedure. The npm scripts
  `task:start`, `task:check`, `task:verify` and `task:submit` dispatch to `scripts/task.mjs`. Git supplies
  the branch, index, diff and remote refs. GitHub CLI queries PRs and their check results
  for the origin repository. `scripts/platform-checks.mjs` dispatches by remote branch,
  correlates requests by UUID and checks the run ID and SHA during optional monitoring.
- The checkout's Git directory holds `photowrench-tasks.json` with the repository, last task,
  branch provenance, local-only flag and verified PR number and SHA. Start uses these records
  and GitHub merge evidence for cleanup. Submit validates reviewed paths, runs local checks,
  commits only those paths through Git's normal hooks and verifies the pushed PR head.
- Codex, Claude Code and Cursor project hooks call `scripts/task-hook.mjs`. Prompt events
  replace `photowrench-turn.json` in the Git directory with a session identifier. An explicit
  start arms one local reminder for that session and branch. Submission disarms it. Stop
  returns the client's continuation response without calling GitHub or submitting anything.
- `npm run test:workflow` exercises the commands and hook adapters in disposable repositories
  with simulated GitHub responses. The on-demand frontend job also runs these tests.

## Claude Code setup (`.claude/`)

- In addition to the task adapters, `settings.json` registers two hooks:
  - `hooks/session-start.sh` (SessionStart, cloud sessions only): installs the Linux libraries
    for `cargo test`, runs `npm ci` and `cargo fetch`, each only when its manifests changed.
  - `hooks/stop-check.sh` (Stop) uses the shared working-tree selector and reports
    failures independently of the submission reminder.
- `rules/correction-math.md`: path-scoped rule that loads when the correction math files are touched.
