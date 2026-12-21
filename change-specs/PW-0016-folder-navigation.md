# PW-0016: Browse desktop folders

- **Status:** Implemented
- **Type:** Feature

## Summary
Navigate directly between folders in the desktop thumbnail grid.

## Motivation
Review a collection without reopening the folder picker for each directory.

## Scope
Desktop only. Keep the web picker and non-recursive image listing.

## Behaviour
Show the parent (`..`) first except at a root, then visible subfolders and images in
natural order within each group. Click to select, double-click or Enter to open.
Arrow keys traverse the grid. Command+Up on macOS and Backspace on Windows and Linux
open the parent. Returning selects the child just left and restores the previous scroll
position. Keep the current listing when a directory cannot be opened.

## Technical approach
Return directory metadata alongside images from the Tauri scan. Keep editor indexes,
paging and save results image-only. Retain the single-folder image access boundary.

## Acceptance criteria
- Navigate with mouse and keyboard even in a folder containing only directories.
- Ignore hidden entries, omit the parent at roots and never decode folders as pictures.
- Returning restores the selected child and scroll position. Image counts exclude folders.
- Desktop paging, save refresh and web image selection keep working.

## Open questions
None.

## Doc updates after implementation
Update the browser section of SPEC.md and the scan and grid descriptions in ARCHITECTURE.md.
