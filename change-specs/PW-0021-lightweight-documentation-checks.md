# PW-0021: Select and reuse local checks

- **Status:** Implemented
- **Type:** Change

## Summary
Run the relevant local checks once for a given input state. Share the decision and
successful results across people, Codex, Claude and Cursor, including Git hooks.

## Motivation
Review, task submission, commit, push and agent Stop hooks can repeat the same work.
Documentation needs no application build. A frontend edit rarely needs a Rust test run.

## Scope
Cover automatic local verification, including local-only tasks and manual Git use.
Keep explicit full checks available. [PW-0023](PW-0023-release-verification.md) covers
release verification and Pages. [PW-0022](PW-0022-on-demand-platform-checks.md) covers
optional remote checks and the final removal of automatic CI. Implement in the order
PW-0022, PW-0023, PW-0021. This final step leaves GitHub settings and jobs intact.
Expose matching native verification results to the existing PW-0022 `others` command
so it can omit a locally verified OS without relying on the host name alone.

## Behaviour
Combine the groups for every changed path. Apply specific rules before directory
defaults. Documentation accompanying code adds no groups.

| Input | Automatic local checks |
| --- | --- |
| Regular files ending in lowercase `.md` at any depth and the root `.gitignore` | None |
| Frontend under `src/` and `static/` | Svelte and TypeScript checks, viewer tests |
| Desktop under `src-tauri/` | Native Rust formatting, Clippy and tests |
| Shared `crates/core/` code and assets | Native Rust and WASM lint |
| `crates/wasm/` code | WASM formatting and target Clippy |
| Generated `src/lib/wasm/photowrench_wasm.d.ts` | Frontend and WASM lint |
| `src/lib/i18n/*.json` | All groups because Rust embeds the translations |
| Manifests, lockfiles, build scripts, tool configuration, hooks, CI and unknown inputs | All groups |

- Match the documentation exemption first. Apply build and dependency rules at every
  depth, including Cargo manifests and `build.rs`. Nested `.gitignore` and `.mdx` get
  no exemption. Include workflow tests for workflow changes and full verification.
- Keep pre-commit limited to applicable fast checks. Submission and pre-push require
  all selected checks. Automatic Stop checks share selection and results, including
  on a cold cache. Preserve independent submission reminders.
- An explicit `npm run check:all` runs the full suite from scratch and can seed the
  cache. Preserve the existing local wasm32 target exception. Report unavailable
  checks separately and never cache them as passes. No new local release tools required.
- Report what ran, what was reused, what was outside scope and what could not run.
  A selected failure blocks submission. Never claim a full run for partial verification.

## Technical approach
Use a shared, dependency-free selector and a documented automatic entry point such as
`npm run check:changes`. Integrate it into the agent instructions, `scripts/task.mjs`,
Git hooks and Claude Stop checks. Keep working without installed Git hooks.

### Select the actual changes
- Review and submission cover the full branch diff from the target merge base plus
  the reviewed staged changes, including retries with no new files. A final notes
  commit cannot hide earlier code. Keep unrelated changes out of the commit.
- Pre-commit uses the index. Pre-push reads every outgoing ref update and includes
  the pending branch diff against the target, including new branches. Working-tree
  checks include unstaged and non-ignored untracked inputs.
- Read NUL-delimited paths, including deletions and both sides of moves. Unknown
  bases, ambiguous snapshots, symlinks, submodules or incomplete comparisons require
  full checks or an actionable error. An empty diff alone proves no prior verification.
- Never certify staged or pushed content using a different working tree. Verify the
  intended snapshot or stop with a precise diagnostic if local edits prevent it.
  Preserve reviewed SHA, index selection, unrelated work and PR verification.

### Reuse successful results
Store per-check results locally outside tracked files. Hash the complete relevant input
state, including shared dependencies, test and check definitions, toolchain versions,
platform, target, flags and relevant configuration. Use content rather than timestamps
or commit IDs so staging and committing identical files preserve a hit. Keep cache
entries isolated by environment. A cloud run cannot certify a developer's Mac.

Write success atomically only if the inputs still match after the check. Separate fast
lint results from tests. Missing, invalid or uncertain entries cause a fresh run.
Never reuse failed, incomplete or skipped work. Keep reports accurate in task output,
submission notes and agent summaries.

## Acceptance criteria
- Fixtures cover every row, mixed changes, unusual filenames, moves, deletions, unknown
  bases and multiple outgoing refs. Markdown plus a viewer edit selects frontend only.
- Simulated local tasks, manual commits, pushes and Stop hooks run zero application
  checks for documentation on a cold cache. No hook bypass is necessary.
- Count invocations through review, submission, commit, push and retry. Each unchanged
  required check succeeds once. A quick check cannot satisfy an unrun test.
- Editing relevant source, configuration or test inputs invalidates affected results.
  Verify cold, stale, corrupt and interrupted cache cases and edits during a check.
- Test partial staging and pushing a different revision. Neither can inherit a pass
  from different contents. Unrelated files remain untouched.
- Explicit full verification always runs. Failures still block the normal workflow.
  Existing local-only, handoff and submission behaviour remains available.

## Open questions
None.

## Doc updates after implementation
Update AGENTS.md, applicable client instructions, README.md, WORKFLOW.md and
ARCHITECTURE.md with the selection table, automatic and explicit commands, cache
location, invalidation, recovery and reporting. Keep SPEC.md unchanged.
