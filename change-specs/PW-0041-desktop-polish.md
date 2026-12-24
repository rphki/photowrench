# PW-0041: Polish the desktop app

- **Status:** Implemented
- **Type:** Feature

## Summary
The desktop app gets a slim header, sidebars that can be hidden, a start page with recent folders and
clearer tools in the editor.

## Motivation
The app should look and feel modern, calm and clear, and adapt to how it is used. The design draft was
approved before the implementation.

## Scope
Desktop only; the web app keeps its layout. Out of scope: light theme, own title bar.

## Behaviour
- Slim header in the overview: app icon (start page), folder tree, path with clickable parent folders,
  sorting, thumbnail size, *Sort and rename*, fullscreen, information.
- The information column has an *Edit* button and can be hidden (**⌘I / Ctrl+I**).
- The selected image gets an orange outline instead of a colored tile.
- Editor: each correction is a card with its example picture and a switch. A strip of images below the photo
  opens another one. *Reset* removes all corrections. Tools (**⌘I / Ctrl+I**) and strip can be hidden.
- The start page shows the last four folders with pictures of their first images.
- What is shown or hidden is remembered.

## Technical approach
- `platform.files !== null` stands for the desktop layout; shared parts stay shared.
- `layout.svelte.ts` keeps what is shown, `recent.ts` the folders. Their pictures are small JPEGs in
  `localStorage`, as the backend only serves images of the opened folder.

## Acceptance criteria
- All parts can be hidden and come back after a restart as they were left.
- Usable at the minimum window size of 800 × 500.
- The web app is unchanged.

## Open questions
None.

## Doc updates after implementation
SPEC.md: overview, editor. ARCHITECTURE.md: modules. README.md: features.
