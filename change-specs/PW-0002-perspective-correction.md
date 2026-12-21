# PW-0002: Perspective correction

- **Status:** Implemented
- **Type:** Feature

## Summary

A new correction that removes converging lines, e.g. buildings that lean backwards because the
phone was tilted up. It works like Upright in Lightroom and the perspective tool in DxO ViewPoint:
the user marks edges in the image that should be vertical or horizontal, and the app computes the
correction, including the aspect ratio, so the building does not look squashed afterwards.

## Motivation

Converging lines are the most common geometric flaw in phone photos of buildings and rooms,
especially with the ultra-wide camera. Google Photos only offers a rough four-corner keystone tool
without guide lines and without aspect ratio correction, so this is a real gap
(see research of 2026-12-20).

## Scope

In:

- Guided mode: up to 2 vertical and 2 horizontal guide lines placed on real edges.
- Manual sliders for vertical and horizontal perspective, rotation and aspect ratio.
- Correct proportions through a virtual camera rotation based on the focal length.
- Combination with Edge Stretch Correction in one pass (one resampling).
- Live GPU preview and full-resolution save, like Edge Stretch Correction.

Out (non-goals):

- Automatic line detection ("Auto Upright"). Possible follow-up spec.
- Plain horizon straightening without perspective (Google Photos already has it).
- Free four-corner warp.
- Local warping (separate idea, "local reshape").

## Behaviour

New section **Perspective** in the correction panel, below Edge Stretch Correction. Default: off.

| Setting | Range | Default | Effect |
| --- | --- | --- | --- |
| Vertical | −100…100 | 0 | Tilts the virtual camera up/down; corrects converging verticals. |
| Horizontal | −100…100 | 0 | Turns the virtual camera left/right; corrects converging horizontals. |
| Rotation | −10°…10° | 0 | Rotates around the image center. |
| Aspect | −50…50 | 0 | Stretches vertically (positive) or horizontally (negative) after the correction. |

**Guide lines**

- Button "Vertical lines": the user draws up to two lines along edges that should be vertical
  (each line: drag from one point to another; endpoints can be moved afterwards, with a
  magnifier on touch). Same for "Horizontal lines".
- Once lines are placed, the app computes Vertical, Horizontal and Rotation so these lines
  become exactly vertical/horizontal and parallel. The sliders show the computed values and can be
  fine-tuned. Moving a slider by hand keeps the lines but shows them as "not applied".
- One vertical line only straightens rotation; two make them parallel (perspective). The same for
  horizontal lines.
- Lines are drawn in the original image coordinates and shown over the uncorrected image while
  editing them, then over the corrected preview.
- **Esc** while drawing cancels the current line; a "Reset" button removes all lines.

**Other**

- Auto crop (existing setting) also removes the empty borders created by the perspective.
- C (before/after), unsaved-changes tracking and saving include the perspective settings.
- Double-click on a slider resets it.

## Technical approach

**Math (new module `src-tauri/src/perspective.rs`)**

- Camera model: pinhole with focal length in pixels `f = f35 / 43.27 · diagonal_px` (the same
  35 mm equivalent focal length the Edge Stretch Correction uses).
- The correction is a rotation of the virtual camera: `H = K · R · K⁻¹`, with `K` the intrinsic
  matrix and `R = R_z(rotation) · R_x(vertical) · R_y(horizontal)`. Because it is a real rotation,
  proportions stay correct without an extra aspect slider in most cases; the aspect slider covers
  wrong EXIF focal lengths.
- Guide lines: two vertical lines meet at a vanishing point `v`. The rotation that sends `K⁻¹v`
  to the vertical axis at infinity gives the tilt angle and the rotation. With one line, only the
  roll angle is solved. Horizontal lines give the pan angle the same way. The solver returns the
  slider values, so guided and manual use the same settings.
- Slider values map to angles (e.g. ±100 → ±30°), fixed in the module docs.

**Pipeline**

- Order of the forward correction: perspective (camera rotation on the rectilinear image) first,
  then Edge Stretch Correction on the rotated image, then aspect and auto crop.
- Inverse mapping per output pixel: `output → edge_stretch::source_of → H⁻¹ → original`. Both steps are
  composed into one mapping so the image is resampled once.
- Settings: `EdgeStretchSettings` is extended or wrapped by a `CorrectionSettings` struct that holds
  edge stretch and perspective settings. Rust, `edgeStretch.ts` and the shader must match (same invariant
  as today, see `.claude/rules/edge-stretch-math.md`; the rule's paths grow to include the new files).
- The `Mapping` sent to the shader gets the 3×3 matrix `H⁻¹` as a uniform.
- Auto crop: the largest axis-aligned rectangle inside the transformed image border, computed in
  Rust from the composed mapping of the border points.

**Frontend**

- Guide line overlay as an SVG layer over `EdgeStretchCanvas`, coordinates converted between screen
  and original image coordinates.
- New invoke command `solve_perspective(lines, image size, focal length) -> settings`, or the
  solver in TypeScript if it is small; Rust stays the source of truth for the mapping itself.

## Acceptance criteria

- With two guide lines on the edges of a tilted building, those edges are vertical and parallel
  in the preview and in the saved file (deviation < 0.5 px over the line length).
- A test image created synthetically with a known camera tilt is restored to the original within
  1 px (unit test in `perspective.rs`).
- Perspective plus Edge Stretch Correction are applied in one resampling pass; preview and saved file
  match.
- With all perspective settings at 0, output is identical to today's output.
- Auto crop leaves no empty borders.

## Decisions (made during implementation)

- **Slider ranges:** Vertical and Horizontal −100…100 at 0.4° per step (±40°, step 0.1 in the UI,
  so the solver's values fit), Rotation −20°…20° (wider than first planned, so the solver is rarely
  clamped), Aspect −50…50 with ±50 = height/width factor 1.5, area preserving.
- **Rotation order:** `R = R_y(horizontal) · R_x(vertical) · R_z(rotation)` (roll first, pan last),
  not `R_z · R_x · R_y`: with the pan applied last it turns around the vertical axis and never bends
  the verticals that the tilt straightened.
- **Solver:** least squares (Levenberg–Marquardt with a numeric Jacobian) over the active unknowns
  in `perspective.rs`, exposed as the `solve_perspective` command and in WASM. It works on the
  perspective step only; Edge Stretch Correction is applied afterwards.
- **Guide lines:** kept in memory per opened image and dropped when paging (like the other edits).
  They are drawn and edited over the uncorrected image while a line mode is on; with the mode off
  the corrected preview is shown without lines. No magnifier on touch yet.
- **Order:** perspective → edge stretch → aspect → auto crop, fixed. No switch.
- **Settings:** a new `Settings` struct (`correction.rs`) holds focal length, auto crop and the
  settings of each correction; focal length and auto crop moved out of `EdgeStretchSettings`.
- **Auto crop** is now on for every correction (one checkbox in a "General" section).

## Doc updates after implementation

- SPEC.md: Purpose lists two corrections; new section "Perspective" with the settings table;
  Editor names the guide lines.
- ARCHITECTURE.md: `perspective.rs` in the module table, composed mapping in "Correction pipeline",
  new command if added.
