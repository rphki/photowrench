# Guide for coding agents

ARCHITECTURE.md is imported below, so the code map is always in context. Read the other files
when the table says so, instead of scanning the code:

| File | What it contains | Read it when |
| --- | --- | --- |
| [WORKFLOW.md](WORKFLOW.md) | Shared task commands, handoff, PR submission, checks and recovery. | Starting, resuming or submitting an implementation task, or changing the workflow. |
| [README.md](README.md) | What the app is for, web or desktop app, download and installation, development commands, how to publish a release. | You need setup, build or release commands. |
| [SPEC.md](SPEC.md) | What the app does today: features, shortcuts, correction settings and defaults, save behaviour, known limitations. | You change or add behaviour, or need to know how something should work. |
| [change-specs/](change-specs/README.md) | One spec per change (`PW-nnnn-<slug>.md`) or bug fix (`FIX-nnnn-<slug>.md`), naming rules and template. | You start or implement a change. |
| [ARCHITECTURE.md](ARCHITECTURE.md) | High-level structure: stack, frontend/backend split, Tauri commands, `pwimg://` protocol, module responsibilities, correction pipeline and its invariants. | Always loaded (see import at the end). |

## Task lifecycle

- Discussion, inspection and review are read-only by default. For a proposal, write only the
  requested spec and wait. Respect pauses, cancellations and explicit local-only instructions.
- For implementation, inspect the checkout and run `npm run task:start -- <spec-stem>` before
  editing. Use `--local` for local-only work. Use one checkout and one writer, never work on
  `main` directly. Resume the same branch and PR across agents. Read the spec, diff and feedback.
- Preserve unrelated edits and index entries. Resolve uncertain ownership with the user.
  Never silently stash, discard, force-push or include unrelated files.
- By default, complete implementation requests through `npm run task:submit` as described in
  [WORKFLOW.md](WORKFLOW.md). Return the verified ready-for-review PR URL and local results.
  Ordinary PRs have no automatic CI. Only dispatch `npm run task:verify -- <targets>` or
  watch a specific run on request. Report its SHA and URL. Never attest local verification
  from a cloud session. For authorized releases follow the mandatory
  Release workflow in WORKFLOW.md. Verify the run SHA and assets, preserve the proof
  comment and leave publication to the user. Never dispatch a release or Pages deployment
  as a test. Never merge without explicit authorization.
  These rules apply with or without hooks. Report blockers and a safe resume point.
- Keep developer docs current. Update README for setup or command changes, WORKFLOW for
  process, Git or CI, AGENTS for agent duties, ARCHITECTURE for structural changes and
  change-specs/README for spec conventions. Keep detailed procedures in WORKFLOW.

## Language

**English in the repository:** everything that lands in the repository is written in English: README, ARCHITECTURE, SPEC, `STATUS.md`, change specs, instructions for agents, comments, commit messages and pull requests. This holds even if the conversation with the maintainer is in German. Only texts for users of the product are in the languages of the product.

## Project status in `STATUS.md`

A repository can have a `STATUS.md` in its root. The maintainer's project dashboard shows its front matter. The file is optional: if it is missing, nothing is missing, so do not create an empty one.

- **Fields, all optional:** `status` (`active`, `stable`, `paused`, `inactive`), `note`, `next_step`, `waiting_for` (`raphael`, `agent`), `priority` (`high`, `medium`; leave it out for normal), `updated` (last checked, `YYYY-MM-DD`). Projects marked `inactive` are no longer developed and appear dimmed at the end of the list. All of the maintainer's repositories share these names.
- **Only what the repository does not already show:** decisions, reasons, the next step. No versions, open specs or releases.
- **Never secret:** the status is not hidden context. What not everyone may read belongs neither here nor in another note.
- **`HANDOVER.md`**, also optional, holds the detailed handover when one line is not enough. The dashboard links it, but only `next_step` becomes a task. If you change one of the two files, check the other.
- **Upkeep:** if you change the project and find a `STATUS.md`, check that it is still true. Do not invent anything.
- **`workbench.yaml`** tells the same dashboard how to list this repository: name, IDE, start command, port and the file that holds the version. If you change one of these, update it. It also lists the tools (`needs`) and the files outside Git (`files`) that work on this repository requires: whoever introduces one adds it in the same step. Nothing secret belongs in it.

<!-- Shared standard for the maintainer's Tauri and Rust projects. Keep this section identical in all of them. -->
## Checks and security

- **Local checks are the default.** Before a commit, run the checks that match the change (see *Local checks by change*) and report what ran and what did not.
- **Pull requests, pushes and merges start no CI checks and no CodeQL scan,** except the merge of a new version, which starts the release. This includes dependency changes made by hand: run the audits locally.
- **Dependabot pull requests** are the exception, because nobody has tested them locally: audits, format, Clippy, tests and frontend run automatically, on Ubuntu only.
- **Weekly:** `cargo deny`, the npm audit and the CodeQL security scan run on `main`; Dependabot proposes updates. Fix failed audits and CodeQL findings soon, they do not go away by themselves.
- **Windows, macOS and Linux on request.** Suggest a manual run when a change contains platform-specific code, but start it only when the maintainer agrees.
- **Releases** always require the full checks on all three systems. Never skip, weaken or work around them. Before publishing, run CodeQL on `main` and check that there are no open findings. Never start a release as a test without being asked.
- **GitHub settings:** `main` accepts changes only through pull requests, and Dependabot alerts and security updates are on. Actions are pinned to commit SHAs.

## Local checks by change

`npm run check:changes` selects the checks, see the table in
[WORKFLOW.md](WORKFLOW.md#local-verification). It includes `cargo deny check` and `npm audit` when
manifests or lockfiles change. Report them if they are listed as unavailable. How the GitHub
workflows implement the standard is in [WORKFLOW.md](WORKFLOW.md#dependency-checks-and-codeql).

## Commands

- Frontend type check: `npm run check`
- Automatic local checks: `npm run check:changes`. Follow [local verification](WORKFLOW.md#local-verification).
  Force all checks with `npm run check:all`. Fix formatting with `cargo fmt --all`.
- All Rust tests (from the repo root, a Cargo workspace): `cargo test`
- One crate, module or test: `cargo test -p photowrench-core perspective::` or `cargo test <test_name>`
  (tests sit in `#[cfg(test)] mod tests` inside each module)
- WebAssembly crate: `cargo clippy -p photowrench-wasm --target wasm32-unknown-unknown`
  (needs `rustup target add wasm32-unknown-unknown`)
- Run the app: `npm run tauri dev` (feature flags in `src/lib/features.json`; enable one for a run with e.g. `VITE_FEATURE_PERSPECTIVE=1 npm run tauri dev`); web app: `npm run build:wasm` once, then `npm run dev:web`
- On Linux, `cargo test` needs `libwebkit2gtk-4.1-dev` and `libgtk-3-dev`.

## Releases

When the maintainer asks for a release, follow [Publishing a new version](README.md#publishing-a-new-version).
The maintainer only has to click twice, so always give the links:

1. Prepare the version change as a pull request and send its link. Merging it starts **Release** by itself.
2. When the run is finished, send the link to the draft. The maintainer checks it and clicks *Publish release*,
   which creates the tag. Never push a tag yourself.

Never offer a prefilled `releases/new` link: it publishes an empty release at once, and the download links of
the websites (`releases/latest/download/…`) then lead nowhere.

## Rules

- Every change gets a change spec in `change-specs/` before it is implemented:
  `PW-nnnn-<slug>.md` for features and changes, `FIX-nnnn-<slug>.md` for bug fixes
  (next free four-digit number, slug of 1–4 words). Implement against the spec and set `status` in
  the front matter to `implemented` when done. Format and template: [change-specs/README.md](change-specs/README.md).
- After implementing, bring SPEC.md up to date: it describes the status quo only, so add or change
  as little as possible, often a single sentence. No history, dates or spec numbers in SPEC.md.
  When the structure changed (new module, command, data flow), update ARCHITECTURE.md as well.
- Language: repo docs and code comments are in English. Never hardcode UI text: add it to
  `src/lib/i18n/en.json` and translate it in `de.json`, `es.json`, `it.json` and `fr.json`. Backend
  texts live in the same files (`backend.*`, `menu.*` keys) and are looked up by `src-tauri/src/i18n.rs`.
  Feature names ("Edge Stretch Correction", "Center Bloat Correction") stay English in every language.
- Code shared by desktop and web (math, codecs, EXIF) belongs in `crates/core`, never in `src-tauri`.
  Anything that differs between desktop and browser goes behind the `Platform` interface
  (`src/lib/platform/`), implemented in both `tauri.ts` and `web.ts`; components never import a
  platform directly. A new core function for the web needs an export in `crates/wasm` and a
  rebuilt, committed `src/lib/wasm/photowrench_wasm.d.ts` (`npm run build:wasm`).
- The correction math lives in `crates/core/src/` (`correction.rs` chains the steps,
  `edge_stretch.rs`, `perspective.rs`, `center_bloat.rs`) and is mirrored in `src/lib/correctionShader.ts`; the
  settings types must match `src/lib/correction.ts`. Change them together (details in
  `.claude/rules/correction-math.md`).
- Before committing run `npm run check:changes`. Test acceptance criteria separately.
  Report executed, reused, unavailable and out-of-scope checks accurately. Preserve
  unrelated inputs on snapshot mismatches. Do not bypass hooks to avoid repeated checks.
- Import from `src/lib` as `#lib/<file with extension>`, e.g. `#lib/state.svelte.ts` (SvelteKit 3
  has no `$lib`).

## Gotchas

- macOS file systems ignore case: never give two files in one folder names that differ only by
  case (e.g. `Dialog.svelte` and `dialog.svelte.ts`); an import without extension may resolve to the
  wrong one on a Mac while Linux and CI are fine.

- Code behind `#[cfg(target_os = ...)]` is only compiled on that platform, so local checks on Linux
  miss macOS/Windows warnings. Request all three platforms when needed, and mark items that are unused on
  some platforms with `#[cfg_attr(target_os = "...", allow(dead_code))]`.
- HEIC/HEIF goes through the macOS system tool `sips`. It cannot be run or tested on Linux or in
  cloud sessions; HEIC code paths need a manual test on a Mac.

@ARCHITECTURE.md
