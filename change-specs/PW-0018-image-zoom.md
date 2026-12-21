# PW-0018: Zoom and pan in the desktop fullscreen viewer

- **Status:** Implemented
- **Type:** Feature

## Summary
Inspect photo detail and compare the same relative region across a series.

## Motivation
Check focus and framing without resetting the magnification for each image.

## Scope
Desktop fullscreen viewer only. No editor zoom or correction changes.

## Behaviour
Start fitted. Use + and - with or without Command/Control for fixed steps from 5% to 800%,
1 for one image pixel per physical display pixel and 0 to fit. Support the number pad.
Drag to pan or use Command/Control with the arrows. Keep edges bounded and center smaller
axes. Plain Left and Right always page. Keep zoom and relative center across photos,
clamping to the available area. Fit recomputes for each image. Provide a native Zoom menu.

## Technical approach
Compute device-aware image bounds using oriented dimensions and viewport size.
Route native menu events and keyboard commands to the same viewer actions.

## Acceptance criteria
- A 2x display uses half the CSS dimensions at 100%. Fit and pixel scale track resize.
- Step from arbitrary fit ratios, clamp drag and keyboard movement and preserve the
  relative center when paging between resolutions.
- Menu actions and shortcuts agree. Outside the viewer the editor and web UI are unchanged.

## Open questions
None.

## Doc updates after implementation
Document controls, menu behaviour and geometry in SPEC.md and ARCHITECTURE.md.
