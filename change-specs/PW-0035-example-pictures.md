# PW-0035: Example pictures that show the problem

- **Status:** Implemented
- **Type:** Change

## Summary
The two drawings on the start page now clearly show what the corrections are for, and they also
appear in the help of the two tools in the editor.

## Motivation
The drawings from PW-0032 showed normal looking people, so the problem could not be seen in them.

## Scope
- In: both drawings, their size on the start page, the help of Edge Stretch Correction and Center
  Bloat Correction.
- Out: texts, help of Perspective (no picture), the corrections themselves.

## Behaviour
- **Edge Stretch:** a wide-angle photo of a group, with small full-length people. The ones in the
  middle are slim, towards the edges they get wider and wider.
- **Center Bloat:** a selfie from too close, with a far too big nose and a bulged middle of the face,
  while ears and shoulders are small.
- **Start page:** the pictures are 3:2 instead of square, so the group fits in.
- **Help:** the picture is above the text. If the panel is too low for the help (phones), the help
  opens higher up, over the image, so that text and *OK* stay visible.

## Technical approach
- The SVG files in `src/lib/assets/` are redrawn and imported by `Browser.svelte` and `Editor.svelte`.
- `positionHelp()` in `Editor.svelte` moves the dialog up when it does not fit below its heading. The
  picture has a fixed aspect ratio, so its height is known before it is loaded.

## Acceptance criteria
- The distortion is visible in both pictures at the size used on phones.
- Help shows picture, text and *OK* without scrolling on desktop and at 390 × 844 px.

## Doc updates after implementation
SPEC.md: start page and help. ARCHITECTURE.md: editor.
