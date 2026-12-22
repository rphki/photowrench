# PW-0030: Automatic audits and safer check hook

- **Status:** Implemented
- **Type:** Change

## Summary
The local check selection runs the dependency audits when manifests or lockfiles change,
runs independent checks in parallel, and the Claude Stop hook no longer repeats the same
failure endlessly.

## Motivation
Pull requests start no CI. After a dependency change the audits had to be remembered by
hand. A failure that Claude cannot fix sent it back to work again and again.

## Scope
- In: `scripts/local-checks.mjs`, `scripts/checks.sh`, `.claude/hooks/stop-check.sh`, tests
  and developer docs.
- Out: the app, GitHub workflows, task commands and the hooks for Codex and Cursor.

## Behaviour
- `Cargo.toml`, `Cargo.lock` and `deny.toml` also select `cargo deny check`.
  `package.json` and `package-lock.json` also select `npm audit`. `check:all` and an
  unknown base include both.
- Audits are never reused. Pre-commit and Claude Stop leave them out. A missing
  `cargo-deny` is reported as unavailable.
- Frontend, Rust, workflow tests and audits run in parallel, each group in order. All
  groups finish. Output is printed for failed checks only.
- Claude Stop reports a failure once. While Claude is already continuing after a Stop hook,
  the failure is printed but does not block.

## Decisions
Same behaviour as `scripts/local-checks.mjs` in AI Agent Access Inspector (its AI-0002). The
snapshot safeguards and the reuse of results here stay unchanged.

## Acceptance criteria
- A changed lockfile runs the matching audit on review, submission and push, every time.
- One failed check does not hide failures in other groups, and only it runs again.
- With `stop_hook_active` the Stop hook exits successfully despite a failed check.

## Doc updates after implementation
AGENTS.md, WORKFLOW.md and ARCHITECTURE.md. SPEC.md does not change.
