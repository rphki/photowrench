# Guide for coding agents

ARCHITECTURE.md is imported below, so the code map is always in context. Read the other files
when the table says so, instead of scanning the code:

| File | What it contains | Read it when |
| --- | --- | --- |
| [README.md](README.md) | Short intro for users: download and installation, development commands, how to publish a release. | You need setup, build or release commands. |
| [SPEC.md](SPEC.md) | What the app does today: features, shortcuts, correction settings and defaults, save behaviour, known limitations. | You change or add behaviour, or need to know how something should work. |
| [ARCHITECTURE.md](ARCHITECTURE.md) | High-level structure: stack, frontend/backend split, Tauri commands, `pwimg://` protocol, module responsibilities, correction pipeline and its invariants. | Always loaded (see import at the end). |

## Commands

- Frontend type check: `npm run check`
- All Rust tests: `cd src-tauri && cargo test`
- One module or test: `cd src-tauri && cargo test volume::` or `cargo test <test_name>`
  (tests sit in `#[cfg(test)] mod tests` inside each module)
- Run the app: `npm run tauri dev`
- On Linux, `cargo test` needs `libwebkit2gtk-4.1-dev` and `libgtk-3-dev`.

## Rules

- Keep the docs current: when a change alters behaviour, update SPEC.md; when it alters
  structure (new module, command, data flow), update ARCHITECTURE.md. Describe the current state,
  not the history.
- Language: repo docs and new UI strings are in English. Existing UI strings and code comments
  are still German; don't translate them unless asked.
- The correction math lives in `src-tauri/src/volume.rs` and is mirrored in
  `src/lib/volumeShader.ts`; `VolumeSettings` must match in `volume.rs` and `src/lib/volume.ts`.
  Change them together (details in `.claude/rules/volume-math.md`).
- Before committing: `npm run check` and `cd src-tauri && cargo test`.

## Gotchas

- HEIC/HEIF goes through the macOS system tool `sips`. It cannot be run or tested on Linux or in
  cloud sessions; HEIC code paths need a manual test on a Mac.

@ARCHITECTURE.md
