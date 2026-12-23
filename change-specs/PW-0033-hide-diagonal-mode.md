# PW-0033: Diagonal mode hidden

- **Status:** Implemented
- **Type:** Change

## Summary

The *Diagonal* mode of Edge Stretch Correction is hidden in the desktop app and the web app by a
build-time feature flag. Edge Stretch Correction becomes a simple on/off setting with the two
sliders *Horizontal* and *Vertical*.

## Motivation

The name is misleading (it works in all directions from the center) and there is hardly a use for
it: people are mostly stretched at the left and right edges, and it bends straight lines such as
horizons, doors and walls.

## Scope

In: a `diagonal` feature flag, a checkbox instead of the mode buttons. Out: removing the math,
shader path, texts or tests of the mode; changes to the remaining correction.

## Behaviour

- With the flag off (default), the section has one checkbox, *Correct edges*, off when an image is
  opened. Switching it on applies the former Horizontal/Vertical mode and shows its two sliders with
  unchanged ranges and defaults. Switching it off keeps the slider values.
- With the flag on, the three mode buttons (Off, Horizontal/Vertical, Diagonal) are shown as before.

## Technical approach

- `"diagonal": false` in `src/lib/features.json`, override with `VITE_FEATURE_DIAGONAL=1`.
- `Editor.svelte` shows the checkbox or the mode buttons depending on the flag. The checkbox sets the
  mode to `horizontal-vertical` or `off`; the settings type and the core stay unchanged.
- New text `edgeStretch.enable` in all five languages.

## Acceptance criteria

- By default there is no Diagonal option; the checkbox switches the correction and its sliders on
  and off. With the override, all three modes are available.
- `npm run check:changes` passes.
