# PW-0045: Screenshots in the README

- **Status:** Implemented
- **Type:** Change

## Summary
The README shows what the app does: a picture before and after Edge Stretch Correction, and the
folder view of the desktop app.

## Motivation
Visitors on GitHub should see how the app works before they open or install it.

## Scope
- In: README.md and the pictures in `docs/screenshots/`.
- Out: the app itself, the texts about the web app and the desktop app.

## Technical approach
- Before and after are taken in the web app with the English interface. The picture is the drawing
  `src/lib/assets/edge-stretch.svg` as a JPEG with a focal length of 16 mm in its EXIF data, corrected
  with the default settings.
- The folder view is the English screenshot from the maintainer's websites, with sample photos only.

## Acceptance criteria
- All pictures load on GitHub and open in full size on click.
- No private folder names or photos of the maintainer are visible.

## Doc updates after implementation
README.md only.
