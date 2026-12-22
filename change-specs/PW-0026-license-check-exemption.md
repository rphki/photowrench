# PW-0026: Skip local checks for LICENSE and NOTICE

- **Status:** Implemented
- **Type:** Change

## Summary
Changes to the root `LICENSE` and `NOTICE` files no longer trigger local checks, just like
Markdown files.

## Motivation
Both files are plain text without an `.md` extension. They counted as unknown paths, so a
wording change ran the full local suite.

## Scope
The check selection, its tests and the table in WORKFLOW.md. Files with these names in other
folders, symlinks and all other unknown paths still select every check. No change to the app.

## Technical approach
`groups()` in `scripts/local-checks.mjs` returns no checks for the two exact root paths.

## Acceptance criteria
- A change to only root `LICENSE` or `NOTICE` selects no checks.
- `nested/LICENSE`, `nested/NOTICE` and a symlinked `LICENSE` select all checks.
- A change that also touches code still runs the checks for that code.

## Doc updates after implementation
The selection table in WORKFLOW.md. SPEC.md and ARCHITECTURE.md do not change.
