# PW-0044: About link in the folder tree

- **Status:** Implemented
- **Type:** Change

## Summary
The desktop app shows *About PhotoWrench* as a plain link at the bottom left, directly above *Open Folder…*.
On narrow screens the license line of the About dialog breaks into two lines without the dot.

## Motivation
The About dialog is hard to find in the menu. On phones the license line wraps at a random place.

## Scope
- In: link in the folder tree, line break in the About dialog.
- Out: start page, other texts of the dialog.

## Behaviour
- The link looks like a row of the tree, not like a button, and has no extra space to the button below.
  It is hidden together with the folder tree.
- Up to 511 px window width: `Licence: Apache-2.0`, then `Icon & photo: all rights reserved` on its own line.
  Wider: one line with the dot as before.

## Technical approach
`FolderTree.svelte` sets `app.about`, with the existing text `menu.about`. `About.svelte` switches dot and line break in
its existing media query.

## Acceptance criteria
- The link opens the dialog; after a click, keys belong to the overview again when the dialog is closed.
- At 320 to 511 px the license line has two lines and no dot, above that one line with the dot.

## Doc updates after implementation
SPEC.md: where the About dialog is opened.
