# PW-0011: Feature flags, Perspective hidden

- **Status:** Implemented
- **Type:** Change

## Summary

Perspective (PW-0002) is not good enough to use yet. It is hidden in the desktop app and the web
app by a build-time feature flag; the code stays in place so it can be improved and switched on
again.

## Scope

In: one shared flag file read by both builds, an environment override for development, hiding
the Perspective section. Out: a runtime setting in the app, removing any code.

## Behaviour

- With the flag off (default), the correction panel has no Perspective section. Its settings stay
  at their neutral defaults, so results are the same as before with Perspective unused.
- With the flag on, Perspective works as described in PW-0002.

## Technical approach

- `src/lib/features.json` holds the defaults (`"perspective": false`), `src/lib/features.ts`
  exports `features`. `VITE_FEATURE_<NAME>=1` (or `0`) overrides a flag for one build or dev run, e.g.
  `VITE_FEATURE_PERSPECTIVE=1 npm run tauri dev`.
- The Editor wraps the Perspective section in `{#if features.perspective}`. Core math, shader,
  guide line components, dictionaries and tests stay unchanged and keep running.

## Acceptance criteria

- Desktop and web builds show no Perspective section by default; with the override they do.
- `npm run check:all` passes.
