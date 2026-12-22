# FIX-0006: Restore the frontend type check

- **Status:** Implemented
- **Type:** Bug fix

## Summary
TypeScript goes back from 7.1.2 to 6.0.3, so that `npm run check` works again.

## Motivation
With TypeScript 7, `svelte-check` stops with "No Svelte file is part of the TypeScript
program". Its TypeScript 7 support is experimental and needs an extra package. The check is
mandatory for a release, so no release could be built from `main`.

## Scope
Development dependencies, Dependabot settings and the release recovery notes. The first
release run failed at the last step because workflow changes were merged while it ran. That
is now documented too. No change to the app.

## Technical approach
- Restore `package.json` and `package-lock.json` to the state before the update.
- Dependabot no longer proposes major versions of `typescript`.
- WORKFLOW.md says not to merge workflow changes during a manually started release.

## Acceptance criteria
- `npm run check` reports no errors.
- `npm audit` reports no vulnerabilities.

## Doc updates after implementation
The recovery notes in WORKFLOW.md. SPEC.md and ARCHITECTURE.md do not change.
