# FIX-0006: Return to TypeScript 6

- **Status:** Implemented
- **Type:** Fix

## Summary
TypeScript goes back from 7.1.2 to 6.0.3, so that the frontend type check works again.

## Motivation
Since the update in pull request 40, `npm run check` fails: with TypeScript 7, `svelte-check`
checks Svelte files only with an additional content mapper. The failure blocks every
commit and push that needs the type check.

## Scope
`package.json` and `package-lock.json` return to their state before the update. Moving to
TypeScript 7 with the content mapper is a separate change.

## Acceptance criteria
- `npm ci` and `npm run check` succeed.
- Only TypeScript and its platform packages change in the lockfile.

## Doc updates after implementation
None.
