# PW-0027: Shared check and security standard

- **Status:** Implemented
- **Type:** Change

## Summary
PhotoWrench follows the same check and security standard as the maintainer's other Tauri and
Rust projects: Dependabot, weekly dependency audits, a CodeQL scan weekly and before every
release, and pinned GitHub Actions. Ordinary PRs, pushes and merges still start no jobs.

## Motivation
Nothing reported vulnerable dependencies or security problems in the code. The projects should
work the same way, with the same rules for every agent.

## Scope
Workflows, dependency configuration, agent rules and developer docs. No change to the app and
none to the local check selection. Major versions of the pinned actions stay as they are.

## Behaviour
- Dependabot proposes grouped updates weekly for Cargo, npm and GitHub Actions. Its PRs are the
  only ones that start checks, on Ubuntu only, because nobody has tested them locally. For PRs
  by others that touch the same files the jobs are skipped without a runner.
- `cargo deny` and `npm audit` run weekly on `main`, on request and in every release.
- CodeQL runs weekly on `main`, on request and in every release. Findings do not fail the run,
  so check them before publishing.
- No release draft is created unless the audits pass and the CodeQL scan has finished.

## Technical approach
- `dependencies.yml` holds the two audits and calls `ci.yml` with Linux and Web for Dependabot.
  `ci.yml` keeps its manual and reusable triggers only.
- `codeql.yml` scans Actions, JavaScript/TypeScript, Python and Rust without a build.
- `release.yml` calls both. The `draft` job requires them.
- `deny.toml` allows permissive licenses and MPL-2.0. The app crate becomes `publish = false`,
  which its path dependency needs under the wildcard rule.
- Dependabot ignores `wasm-bindgen`: the crate, the CLI in `build-web` and the committed
  declarations have to change together.
- Actions are pinned to commit SHAs. A test keeps it that way.

## Decisions
- This narrows PW-0022: "zero runners" still holds for ordinary PRs, not for Dependabot PRs.
- CodeQL is not required for a merge, because it does not run on PRs.

## Acceptance criteria
- `cargo deny check` and `npm audit` pass.
- Workflow and release tests cover the triggers, the Dependabot condition, the release
  requirements and the pinned actions.
- After the merge: a manual CodeQL run succeeds, and the first Dependabot PR starts the checks.

## Doc updates after implementation
AGENTS.md, WORKFLOW.md, README.md and ARCHITECTURE.md. SPEC.md does not change.
