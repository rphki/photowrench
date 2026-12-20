# PW-0009: Automatic checks and SvelteKit 3

- **Status:** Implemented
- **Type:** Change

## Summary
Every check and test runs automatically: on each pull request (CI), before local commits and
pushes (git hooks), and before Claude Code ends a turn (Stop hook). The frontend moves to
SvelteKit 3, so `npm run check` passes again with current dependencies. No change for app users.

## Motivation
Only the frontend type check ran automatically, and only in Claude Code sessions. `cargo test`,
formatting and lints depended on someone remembering them, and nothing checked pull requests.
Locally, upgrading to SvelteKit 3 broke `npm run check` (`config_file_unsupported`), and npm 11
warned that the `fsevents` install script was not covered by `allowScripts`.

## Scope
In: CI workflow, git hooks, a shared check script, the Stop hook, SvelteKit 3 migration,
`allowScripts`, one-time `cargo fmt` of the Rust code, developer docs.

Out: new tests, release workflow changes, macOS/Windows CI runners.

## Behaviour (developers)
- Check groups (`scripts/checks.sh`): `frontend` (`npm run check`), `rust-lint` (`cargo fmt --check`,
  `cargo clippy --all-targets -D warnings`), `rust-test` (`cargo test`), `all`.
  `npm run check:all` runs all of them.
- Git hooks in `.githooks/`, activated by `npm install` (the `prepare` script sets
  `core.hooksPath`): `pre-commit` runs `frontend` and/or `rust-lint` depending on the staged files;
  `pre-push` runs `all`. `--no-verify` skips them once.
- `.github/workflows/ci.yml` on pull requests and pushes to main: frontend job (`npm ci`,
  `npm run check`, `npm run build`) and Rust job on Ubuntu (fmt, clippy, tests).
- Claude Code Stop hook: runs `frontend` when frontend files changed and `rust-lint` + `rust-test`
  when `src-tauri/` changed, each since its last passing run; failures send Claude back to fix them.

## Technical approach
- SvelteKit 3: `svelte.config.js` is gone; adapter and preprocess options go to `sveltekit({...})` in
  `vite.config.js`. `tsconfig.json` extends `$app/tsconfig` with explicit `include`/`exclude`.
  `$lib` is replaced by the subpath import `#lib/*` (`package.json` `imports`); imports name the
  file with its extension (`#lib/i18n/index.ts`). `adapter-static` 4, `svelte` ≥ 5.57.1.
- `allowScripts: { "fsevents": false }`: the package ships a prebuilt universal `fsevents.node`, so
  its `node-gyp rebuild` install script is not needed.

## Acceptance criteria
- `npm run check:all` passes with no errors or warnings; `npm run build` succeeds.
- CI passes on the pull request.
- A staged unformatted Rust file makes `git commit` fail.

## Doc updates after implementation
SPEC.md: none (no user-facing change). ARCHITECTURE.md: stack (SvelteKit 3, `#lib`), build
section (checks, CI, git hooks), Claude Code setup (Stop hook). AGENTS.md and README: commands.
