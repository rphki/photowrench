# PW-0019: Pan and pinch in the fullscreen viewer

- **Status:** Implemented
- **Type:** Change

## Summary
Move around enlarged originals with two fingers and pinch to zoom continuously in the desktop viewer.

## Motivation
Dragging requires holding a button and modified arrows are awkward on a notebook.

## Scope
Desktop fullscreen only. Keep the editor, web app and correction pipeline unchanged.

## Behaviour
- Two-finger scrolling pans both axes, including diagonal motion, using system direction and
  momentum. Mouse wheel and click-drag work too. Stop at image edges and center fitting axes.
- Pinching zooms around the pointer where bounds allow. Keep the existing zoom range and
  keyboard steps, actual size, fit and native menu actions.
- Remove Command/Ctrl-arrow panning. Plain left/right still page with zoom and relative center.
  Scrolling at an edge never pages.

## Technical approach
Handle wheel and WebKit gesture events on the viewer dialog. Translate Ctrl-wheel pinch input
from Chromium and cumulative WebKit magnification into scale changes. Share bounded layout
and physical pixel math with the existing viewer. Release listeners on exit.

## Acceptance criteria
- On Mac and Windows trackpads, check two-axis panning, direction, inertia, pinch in/out,
  pointer anchoring, edge limits and no window zoom or unintended paging.
- Check drag, mouse wheel, keyboard and menu actions, paging, repeated entry and exit.
- Test scale, bounds and center calculations automatically.

## Doc updates after implementation
Update viewer controls in SPEC.md and gesture handling in ARCHITECTURE.md.
