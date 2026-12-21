# FIX-0002: Desktop app shows "500 Internal Error" on macOS

- **Status:** Implemented
- **Type:** Fix

## Summary

`npm run tauri dev` on macOS showed SvelteKit's "500 Internal Error" page instead of the app.
The console said `SyntaxError: Importing binding name 'dialogs' is not found.`

## Cause

`src/lib/Dialog.svelte` imported `./dialog.svelte` (meaning `dialog.svelte.ts`). On the
case-insensitive macOS file system that path also matches `Dialog.svelte` itself, which Vite
picked, so the import found no `dialogs` export. Linux (CI, cloud) is case-sensitive and resolved
it correctly.

## Fix

Rename the store to `src/lib/dialogs.svelte.ts`, so no module name differs from a component only
by case.

## Acceptance criteria

- The desktop app starts on macOS; `npm run check` passes.
