# PW-0017: Desktop fullscreen photo viewer

- **Status:** Implemented
- **Type:** Feature

## Summary
View the original photo against black without editing controls, status overlays or a persistent pointer.

## Motivation
Browse photos directly from the grid or inspect the source while editing.

## Scope
Desktop only. No correction rendering in the viewer. Zoom follows separately.

## Behaviour
Option/Alt-click a thumbnail or press Space on a selected photo. In the editor double-click
the photo or press Space. Left and Right page through photos. Escape or Space returns to
the originating view and restores the window mode. Hide the pointer after inactivity.
The editor retains its edits on the same photo. Switching images from the editor uses the
existing unsaved-changes guard. The grid selects the last viewed image.

## Technical approach
Keep the originating view mounted under a desktop-only overlay. Use the Platform boundary
for native fullscreen transitions. Display the oriented original at full resolution after a preview.

## Acceptance criteria
- Both entry points show only the original. Paging skips folders and stops at both ends.
- Escape and Space restore the prior view, even from a previously fullscreen window.
- Cancelled paging preserves edits. Opening and closing the viewer never resets corrections.
- No status overlay, idle cursor or changes to the web UI.

## Open questions
None.

## Doc updates after implementation
Describe shortcuts, transitions and display path in SPEC.md and ARCHITECTURE.md.
