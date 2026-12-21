# PW-0012: Center Bloat Correction tweaks

- **Status:** Implemented
- **Type:** Change

## Summary

Three small changes after the first use of Center Bloat Correction (PW-0004):

- Default *Strength* is 25 instead of 100. 100 (the full correction for the estimated distance)
  looks too strong on real selfies; 25 works well.
- The *Done* button of the face edit mode is a full-width button with space below it, so it is
  easy to hit and no longer sits right on the sliders.
- While faces (or guide lines) are edited, the preview shows the original, so the sliders and the
  focal length field are disabled and greyed out.

## Technical approach

- `STRENGTH_DEFAULT` in `src/lib/correction.ts` and `CenterBloatSettings::default` in
  `crates/core/src/center_bloat.rs`.
- `Editor.svelte`: `overlayMode` disables all range inputs and the focal length field; CSS greys
  out disabled sliders; `.done` button style.

## Acceptance criteria

- New images start with Strength 25; double-click resets to 25.
- In face edit mode all sliders are disabled; after *Done* or Esc they work again.
