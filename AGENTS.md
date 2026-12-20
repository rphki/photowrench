# Guide for coding agents

Read these files first instead of scanning the code:

| File | What it contains | Read it when |
| --- | --- | --- |
| [README.md](README.md) | Short intro for users: download and installation, development commands, how to publish a release. | You need setup, build, test or release commands. |
| [SPEC.md](SPEC.md) | What the app does today: features, shortcuts, correction settings and defaults, save behaviour, known limitations. | You change or add behaviour, or need to know how something should work. |
| [ARCHITECTURE.md](ARCHITECTURE.md) | High-level structure: stack, frontend/backend split, Tauri commands, `pwimg://` protocol, module responsibilities, correction pipeline and its invariants. | You need to find where something lives or how the parts talk to each other. |

## Rules

- Keep these files current: when a change alters behaviour, update SPEC.md; when it alters
  structure (new module, command, data flow), update ARCHITECTURE.md. Describe the current state,
  not the history.
- Repo docs are in English. Code comments and UI strings are currently German.
- The correction math lives in `src-tauri/src/volume.rs` and is mirrored in
  `src/lib/volumeShader.ts`; change both together.
- Before committing: `npm run check` and `cd src-tauri && cargo test`
  (on Linux, `cargo test` needs `libwebkit2gtk-4.1-dev` and `libgtk-3-dev`).
