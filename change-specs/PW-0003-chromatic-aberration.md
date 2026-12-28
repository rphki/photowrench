---
status: proposed
updated: 2026-12-28
---

# PW-0003: Chromatic aberration removal

- **Type:** Feature

## Summary

A new correction that removes colored fringes at high-contrast edges, e.g. branches against a
bright sky. It has two parts, as in Lightroom and DxO PhotoLab: lateral chromatic aberration
(red and blue channels slightly out of scale towards the image corners) and defringing
(purple/green halos along edges).

## Motivation

Fringes are most visible at the edges of ultra-wide phone photos, which are exactly the photos
PhotoWrench is for. Google Photos has no tool for it. The benefit is smaller than for perspective
correction because modern phones already correct much of it in the camera, but the effort is small
and the lateral part fits directly into the existing warp pipeline.

## Scope

In:

- Lateral CA: radial scaling of the red and blue channels relative to green, automatic estimate
  plus manual sliders.
- Defringe: desaturation of purple and green fringes at high-contrast edges.
- Live GPU preview and full-resolution save.

Out (non-goals):

- Longitudinal (axial) CA beyond what defringing hides.
- Lens profiles or a lens database.
- RAW processing.

## Behaviour

New section **Chromatic aberration** in the correction panel. Default: off.

| Setting | Range | Default | Effect |
| --- | --- | --- | --- |
| Auto | button | – | Estimates Red/Cyan and Blue/Yellow from the image and sets the sliders. |
| Red/Cyan | −100…100 | 0 | Scales the red channel radially relative to green. |
| Blue/Yellow | −100…100 | 0 | Scales the blue channel radially relative to green. |
| Purple fringe | 0…100 | 0 | Strength of purple fringe removal. |
| Green fringe | 0…100 | 0 | Strength of green fringe removal. |

- The preview should be checked zoomed in; the editor gets a 100 % zoom (e.g. double-click or
  **Z** on the image) if it does not exist yet when this is implemented.
- C (before/after), unsaved-changes tracking and saving include these settings.

## Technical approach

**Lateral CA (new module `src-tauri/src/chroma.rs`)**

- Model: for normalized radius `r` from the image center, channel `c` is sampled at
  `r · (1 + k_c)` with `k_c` small (slider ±100 → about ±0.3 %). A second-order term can be added
  later if needed.
- Fits into the inverse mapping: after the geometric corrections give the source coordinate for
  an output pixel, red and blue are sampled at their own scaled coordinates (three texture
  lookups in the shader instead of one). The scaling is around the optical center of the original
  image, so it is applied last in the inverse chain, right before sampling the original.
- Auto estimate: on a downscaled copy (e.g. 2048 px), find strong edges in the green channel,
  then search `k_r` and `k_b` (e.g. golden-section search) that minimize the difference between
  the channel gradients along those edges, weighted towards the image corners. Runs in Rust,
  exposed as a command `estimate_chroma(path) -> (red, blue)`.

**Defringe**

- A local filter, not a mapping: for each pixel near a strong luminance edge (gradient above a
  threshold), reduce saturation when the hue lies in the purple (about 270°–330°) or green
  (about 90°–150°) range. Strength scales with the slider and the edge strength.
- Runs after the geometric resampling. GPU preview: second shader pass on the rendered texture.
  CPU save: separate step after `apply` in `save.rs`.
- Hue ranges are fixed constants first; adjustable ranges are a possible follow-up.

**Settings**

- Extends the correction settings struct (see PW-0002 for the move from `EdgeStretchSettings` to a
  combined struct). Same invariant: Rust, TypeScript and shader stay in sync.

## Acceptance criteria

- On a synthetic test image with known red/blue scale errors, Auto finds the scales within 10 %
  and the corrected channels align within 0.5 px at the corners (unit test in `chroma.rs`).
- With all settings at 0, output is identical to today's output.
- Purple fringes on a real ultra-wide photo (branches against sky) are visibly reduced without
  desaturating purple objects away from edges.
- Preview and saved file match.

## Open questions

- Is a 100 % zoom in the editor a prerequisite, or a separate spec?
- Should Auto run automatically when the section is switched on?
- Is defringing worth a second render pass in the preview on slow GPUs?

## Doc updates after implementation

- SPEC.md: Purpose lists the correction; new section "Chromatic aberration" with the settings
  table.
- ARCHITECTURE.md: `chroma.rs` in the module table, second shader pass and defringe step in
  "Correction pipeline", new command.
