# PW-0010: Shared core for desktop and web

- **Status:** Implemented
- **Type:** Change

## Summary

The correction math, image decoding/encoding and EXIF handling move out of the Tauri app into a
Rust library crate (`photowrench-core`) that the desktop app uses natively and the web app
(PW-0001) will use as WebAssembly. All UI texts, including the ones the Rust backend shows,
move into one set of JSON dictionaries that the frontend and the backend both read. Nothing
changes for users of the desktop app.

## Motivation

The web app must not drift away from the desktop app. A change to a formula or a text should
land in both automatically. Today the math sits in `src-tauri/src/edge_stretch.rs` next to
Tauri-specific code, and the backend texts live in Rust `match` blocks that the web app cannot
read.

## Scope

In:

- Cargo workspace at the repo root with the members `src-tauri`, `crates/core` and `crates/wasm`.
- `crates/core` (`photowrench-core`): `edge_stretch` (unchanged math), `codec` (decode with EXIF
  orientation, metadata, encode in the source format), `metadata` (EXIF info, EXIF fix-up).
  No Tauri or OS dependency; `rayon` behind the default feature `parallel`.
- `crates/wasm` (`photowrench-wasm`): `wasm-bindgen` wrapper with the first functions
  (`edgeStretchMapping`, `imageInfo`, `render`). It is only built and type-checked here; the web
  frontend comes with PW-0001.
- UI texts: `src/lib/i18n/*.json` replace the `*.ts` dictionaries; `i18n.rs` reads the same files
  (`include_str!`). Backend texts use the `backend.*` and `menu.*` keys.
- Checks, CI and docs follow the new layout; CI also builds the WASM crate.

Out:

- Any behaviour change of the desktop app.
- The web frontend, platform layer and hosting (PW-0001).

## Behaviour

Unchanged.

## Technical approach

- `src-tauri` depends on `photowrench-core` by path. `imaging.rs` keeps file access, HEIC via
  `sips`, the cache and `pwimg://`; `save.rs` keeps paths and atomic writes; `library.rs` keeps the
  folder scan. Everything else they did is now a call into the core.
- The workspace root holds `Cargo.lock`, the release profiles and the shared `target/` folder.
- `photowrench-wasm` depends on the core without `parallel`; it is compiled for
  `wasm32-unknown-unknown` in CI (`cargo clippy --target wasm32-unknown-unknown`).
- Dictionaries: `en.json` is the base. TypeScript types the other files as `Messages`, so a missing
  key fails `npm run check`; a Rust test checks that all five files have exactly the same keys and
  that every `Msg` the backend uses exists. Feature names stay English.

## Acceptance criteria

- The desktop app behaves as before; all existing tests pass in their new crates.
- `edge_stretch.rs` exists only once (in `crates/core`).
- `cargo clippy --target wasm32-unknown-unknown -p photowrench-wasm` passes.
- No UI text is defined in Rust or TypeScript source any more, only in `src/lib/i18n/*.json`.

## Decisions

- Folder names `crates/core` and `crates/wasm` keep the repo root small.
- The desktop frontend keeps calling Rust through Tauri commands (no WASM in the desktop app),
  so building the desktop app needs no WASM toolchain.

## Doc updates after implementation

- ARCHITECTURE.md: stack, big picture, module tables, UI languages, build.
- AGENTS.md: commands and the rules about texts and the math files.
- SPEC.md: none (no behaviour change).
