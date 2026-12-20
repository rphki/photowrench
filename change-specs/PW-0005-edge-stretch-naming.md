# PW-0005: Edge Stretch Correction naming and trademark notice

- **Status:** Implemented
- **Type:** Change

## Summary

The wide-angle correction is renamed from "Volume Deformation" to **Edge Stretch Correction** in
the UI, the docs and the code. The repository gets a trademark notice, and SPEC.md describes the
relation to DxO ViewPoint in neutral words. Behaviour, settings and defaults do not change.

## Motivation

"Volume Deformation" is the name of the corresponding tool in DxO ViewPoint. Mentioning DxO to
describe where the idea comes from is fine, but the app should not present a feature under the
same name, so that no impression of a connection to DxO arises. An own, descriptive name also
pairs with the planned Center Bloat Correction (PW-0004), which fixes faces bloated in the
center instead of subjects stretched at the edges.

## Scope

In:

- UI heading "Volume Deformation" → "Edge Stretch Correction".
- SPEC.md, ARCHITECTURE.md, AGENTS.md, `.claude/rules/`, open change specs: new name.
- Code: `volume.rs` → `edge_stretch.rs`, `volume.ts` → `edgeStretch.ts`,
  `volumeShader.ts` → `edgeStretchShader.ts`, `VolumeCanvas.svelte` → `EdgeStretchCanvas.svelte`;
  `VolumeSettings`/`VolumeMode`/`VolumeMapping` → `EdgeStretch…`; command `volume_mapping` →
  `edge_stretch_mapping`; `app.volume` → `app.edgeStretch`.
- Trademark notice in NOTICE and README ("not affiliated with, endorsed or sponsored by").
- SPEC.md: "modeled on DxO ViewPoint" → "similar in purpose to the volume deformation tool of
  DxO ViewPoint".

Out:

- Mode names, slider ranges and defaults stay (functional parameters, not protected).
- Code comments that mention DxO as reference stay.

## Acceptance criteria

- The UI never shows "Volume Deformation".
- `npm run check` and `cargo test` pass.
- NOTICE and README contain the trademark notice.

## Doc updates after implementation

SPEC.md and ARCHITECTURE.md use the new name and file names (done in the same change).
