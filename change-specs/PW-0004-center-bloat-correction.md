# PW-0004: Center Bloat Correction

- **Status:** Implemented
- **Type:** Feature

## Summary

**Name:** Center Bloat Correction. It is the counterpart of Edge Stretch Correction: Edge
Stretch Correction fixes subjects stretched at the image edges, Center Bloat Correction fixes
faces bloated in the center by a close wide-angle camera. Both names are our own and describe
the effect, not another product's feature.

A new correction for selfies taken with the wide-angle front camera at arm's length. Because the
camera is so close, the parts of the face nearest to it (nose, center of the face) are magnified
compared with the outline, so the face looks bulged. The correction shrinks the center of the face
back, as if the photo had been taken from further away. Background and the rest of the image stay
unchanged.

## Motivation

Front cameras have a short focal length and are held 30–50 cm from the face. At that distance the
nose is about 10 % closer to the lens than the cheeks and the outline, which makes it visibly
larger. Edge Stretch Correction does not help here: it fixes stretching at the image edges, not the
bulge in the middle of a face that is close to the camera.

## Scope

In:

- Automatic face detection with an editable face ellipse.
- A correction strength derived from the estimated camera distance, adjustable by slider.
- Several faces in one image (group selfie), each with its own ellipse.
- Combination with Edge Stretch Correction and Perspective (PW-0002) in one resampling pass.
- Live GPU preview and full-resolution save.

Out (non-goals):

- Showing parts the camera could not see (e.g. ears hidden behind the cheeks). No generative fill.
- Beauty retouching, reshaping features beyond the geometric correction.
- Video.

## Behaviour

New section **Center Bloat Correction** in the correction panel. Default: off.

- When switched on, the app detects faces and shows an ellipse over each one. The user can move,
  resize and rotate an ellipse, remove it, or add one by dragging if detection missed a face.
- Settings:

| Setting | Range | Default | Effect |
| --- | --- | --- | --- |
| Strength | 0…200 | 100 | 100 = correction for the estimated distance; higher values correct more. |
| Distance | 20…100 cm | estimated | Estimated camera distance; editable when the estimate is wrong. |

- The ellipses are hidden in the before/after view and while dragging a slider.
- C (before/after), unsaved-changes tracking and saving include these settings.

## Technical approach

**Model (new module `src-tauri/src/face.rs`)**

- Treat the face as a half ellipsoid in front of a plane through its outline. A point at
  normalized radius `ρ` inside the face ellipse (0 = center, 1 = outline) has a depth towards the
  camera of `z(ρ) = Z · sqrt(1 − ρ²)`, with `Z` the face depth (about 10 cm, a constant).
- With camera distance `d` to the outline plane, the camera magnifies a point at depth `z` by
  `d / (d − z)` compared with the outline. Viewed from a far distance this ratio goes to 1.
- The correction scales each point radially towards the face center by
  `s(ρ) = ((d − z(ρ)) / d)^(strength/100)`, so the outline (`z = 0`) stays fixed and the center
  shrinks most. For the inverse mapping, `ρ_src` is solved from `ρ_out = ρ_src · s(ρ_src)`
  (monotonic; a few Newton steps or a precomputed 1D lookup table per face).
- Outside the ellipse a smooth falloff band (e.g. 15 % of the radius) blends the displacement to
  zero, so hair, neck and background are not torn.
- Distance estimate: `d ≈ f_px · W / w_px`, with `w_px` the detected face width in pixels,
  `W` an average face width (about 14 cm) and `f_px` from the 35 mm equivalent focal length
  (EXIF, as for Edge Stretch Correction; front cameras are around 22–26 mm).

**Face detection**

- Needed: face boxes, ideally with eye positions for the ellipse rotation. Candidates:
  - `rustface` (pure Rust, SeetaFace model): boxes only, works in WASM too (PW-0001).
  - A small ONNX model such as YuNet or BlazeFace through `tract` (pure Rust) or `ort`:
    boxes plus landmarks, more robust.
  - macOS Vision framework: best quality, but macOS only.
- Decision in the implementation; prefer a pure-Rust option so it also runs in the web version.
  Check the model's license before adding it.
- Detection runs on the 2048 px preview image in Rust, exposed as `detect_faces(path) -> faces`.

**Pipeline**

- The face warp is a displacement in output space applied first in the inverse chain:
  `output → face⁻¹ → edge_stretch::source_of → H⁻¹ (PW-0002) → original`, one resampling.
- Face ellipses are stored in original image coordinates (where detection runs). Because the face
  step works on the image after the other corrections, the ellipses are transformed through the
  forward mapping of those corrections whenever their settings change.
- Shader: up to a fixed number of faces (e.g. 8) as uniform arrays.
- Settings: face list and strength go into the combined correction settings (see PW-0002).

## Acceptance criteria

- A synthetic test (points on an ellipsoid rendered at 35 cm and at 3 m) shows that the
  correction at strength 100 maps the 35 cm image onto the 3 m image within 2 % of the face width
  (unit test in `face.rs`).
- Outline, background and pixels outside the falloff band are unchanged.
- Detection finds the faces in typical selfies (front and slightly turned, one to four people);
  missed faces can be added by hand.
- With the section off, output is identical to today's output.
- Preview and saved file match.

## Open questions

- Which face detector (quality vs. binary size vs. WASM support vs. license)?
- Is a half ellipsoid good enough, or is a profile with a stronger nose peak noticeably better?
- Should faces near the image edge also get the face-aware projection from Shih et al.,
  "Distortion-Free Wide-Angle Portraits on Camera Phones" (SIGGRAPH 2019), or is that left to
  Edge Stretch Correction?

## Decisions (implementation)

- **Detector:** `rustface` 0.1.7 (pure Rust, BSD-2) with the SeetaFace frontal model (BSD-2,
  embedded with `include_bytes!`, about 1.2 MB). It runs natively and in WASM and gives boxes only,
  so new ellipses are upright (`angle` 0); the user can rotate them. YuNet/`tract` would give
  landmarks but adds a bigger dependency; Vision is macOS only. Detection runs on a 1200 px
  grayscale copy (`detect_faces` command / WASM `detectFaces`), about 0.6 s native, 1.6 s in WASM.
- **Ellipse from the box:** the SeetaFace box covers brows to mouth, so the ellipse is box center,
  half width 0.55·w, half height 0.72·h.
- **Profile:** paraboloid `z = Z·(1 − ρ²)` instead of a half ellipsoid, with `Z` = 9 cm. Its slope
  is finite at the outline, so no falloff band is needed: the displacement is zero at the outline
  and outside, and there is no visible ring.
- **Order:** the face step is the *first* forward step (photo coordinates), not the last. Face
  ellipses are therefore stored in original image coordinates (normalized to half the diagonal)
  and never need to be transformed when other settings change. Inverse:
  `output → … → H⁻¹ → faces⁻¹ → original`, 6 Newton steps per face (shader uses the same).
- **Distance:** estimated per face from its width (`d = f·14 cm / width`); the slider sets one
  distance for all faces (20–100 cm), double-click returns to the estimate. The UI shows the
  estimate of the first face.
- **Faces:** at most 8 (shader uniform arrays). Overlapping faces apply in sequence.
- **Editing:** switching the section on detects faces and opens the face edit mode (ellipses with
  move, size, rotate and remove handles; drag on an empty spot adds a face; Esc ends it).
  Faces are kept while the image is open and dropped when paging, like guide lines.
- **Open questions answered:** paraboloid is good enough in tests; faces near the edge are left to
  Edge Stretch Correction (no Shih et al. projection).
- **Acceptance test:** `center_bloat::tests` maps a face rendered at 35 cm onto the same face at
  3 m within 2 % of the face width.

## Doc updates after implementation

- SPEC.md: Purpose lists the correction; new section "Center Bloat Correction" with the settings table.
- ARCHITECTURE.md: `face.rs` and the detector crate in the stack and module table, face step in
  "Correction pipeline", new command.
