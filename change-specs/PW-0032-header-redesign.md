# PW-0032: Header and look redesign

- **Status:** Implemented
- **Type:** Change

## Summary
The header shows the app icon and name, its buttons are larger, and on phones it has two rows. The
orange of the icon replaces blue as the accent color. The start page introduces the two corrections.

## Motivation
On phones the header buttons were too small and there was no room to see which image is open. The
web app looked empty and undesigned, and nothing in it showed its name.

## Scope
- In: header of overview and editor, start page, accent color, sizes in the correction panel.
- Out: new functions, the fullscreen viewer, the correction math, the app icon itself.

## Behaviour
- **Overview, wide:** icon and name, *Open Folder…* / *Open Images…* (the first one highlighted),
  folder name with the counts, thumbnail size slider.
- **Overview, phone:** first row icon, name and *Open…*, second row the folder or the number of
  picked images.
- **Editor, wide:** icon and name, *Overview*, previous image, file name with "Image 1 of 8", next
  image, compare, save.
- **Editor, phone:** first row back, file name with position, save; second row previous image,
  *Hold: original*, next image. Icon and name are left out to give the file name room.
- **Start page:** heading, large open buttons (at the bottom on phones), what Edge Stretch
  Correction and Center Bloat Correction are for. The web app adds that photos are never uploaded.
  The open buttons are not repeated in the header, and there is no preview column.
- The compare button names what a click does: *Show original* / *Show correction*.

## Technical approach
- `Brand.svelte` (icon and name) and `Icon.svelte` (line icons) are new. The shared header style
  and the `primary` button style are in the global CSS of `+page.svelte`.
- `static/pwa/header-icon.png` is the white tile of `icon.svg` without its margin, rendered by
  `scripts/pwa-icons.cjs`.
- `Opened.picked` marks a list of picked images, whose label already contains the count.

## Decisions
- The desktop app gets the same header and start page, because both share one frontend.

## Acceptance criteria
- At 390 px width all header buttons are at least 44 px high and nothing is cut off, in all languages.
- Icon and name are at the top left of the start page and overview, and in the editor on wide windows.
- Opening, paging, comparing and saving work as before.

## Doc updates after implementation
SPEC.md: overview, editor and phone bullets. ARCHITECTURE.md: frontend table, header icon.
