# PW-0038: Mark images and sort them into subfolders

- **Status:** Implemented
- **Type:** Feature

## Summary
Images can be marked while browsing. The mark stays until it is removed or used, and all marked images
can be moved or copied into a subfolder, or moved to the trash, in one step.

## Motivation
Choosing the good photos of a folder takes a while, and the selection in Finder or Explorer is gone
after one wrong click. A lasting mark lets the user pick at their own pace, for example for a
slideshow, then the second choice in another round.

## Scope
Desktop only. One kind of mark. Out of scope: several saved selections, colors, ratings, the web app,
subfolders deeper than one level and companion files (Live Photo videos, sidecar files).

## Behaviour
- **M** marks the selected image or removes the mark, in the overview and in the fullscreen viewer
  opened from it. Also: the circle on a thumbnail and the context menu.
- Marks belong to the image name in its folder. They survive clicks, folder changes and restarts and
  follow a rename in PhotoWrench. Renaming in another program loses the mark.
- While images are marked, a bar at the bottom shows their number, *Move*, *Copy*, *Sort and rename*
  (PW-0039), *Show only marked images*, *Move to Trash* and *Remove all marks*.
- *Move* and *Copy* ask for the subfolder, suggest the last one used and offer the existing ones. A
  missing folder is created. Existing files are never replaced: on a name conflict the user chooses to
  keep both (a number is added), skip those images or cancel.
- Moved, copied and trashed images are no longer marked. Skipped ones stay marked.
- *Undo* after a move puts the images back, marks them again and removes the folder if the move
  created it. It is offered until the next such action.
- Moving several images to the trash asks first.

## Technical approach
- `transfer.rs`: plans all targets first and reports conflicts before touching a file. Either all images are
  moved or copied, or none. Copies keep the file date.
- The backend keeps the last change for undo (`LastChange`), so the frontend never passes target paths.
- `marks.ts` stores the marked names per folder in `localStorage`. `AppState` drops names that are no
  longer in the folder and applies the filter to its image list, so paging follows it.
- `MarkBar.svelte` and `TransferDialog.svelte` are shown only where `platform.files` exists.

## Acceptance criteria
- Marks are still there after other clicks, a folder change and a restart.
- Moving, copying, conflicts, undo and trash behave as described; no file is ever overwritten.
- With the filter on, the overview, the viewer and the editor page through marked images only.
- The web app is unchanged.

## Open questions
None.

## Doc updates after implementation
SPEC.md: new section on marking. ARCHITECTURE.md: modules and commands. README.md: one line.
