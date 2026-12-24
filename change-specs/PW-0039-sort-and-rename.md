# PW-0039: Sort images by dragging and rename them

- **Status:** Implemented
- **Type:** Feature

## Summary
A view puts images in order by dragging, like a playlist, and gives them numbered names, so that Finder
and Explorer show them in the same order.

## Motivation
File managers sort by name or date only. An order chosen by hand, e.g. for a slideshow, exists nowhere
unless the file names carry it.

## Scope
Desktop only. Out of scope: other placeholders than text and number, dragging several images at once,
companion files (Live Photo videos, sidecar files).

## Behaviour
- *Sort and rename* in the header opens the view with all images of the folder, in the bar of the marked
  images with these only. They start in the current order.
- Dragging an image moves it; the others make room, and the view scrolls at its edges. With the keyboard,
  arrows choose an image and **Alt** with an arrow moves it.
- The new name is a text (default: folder name and `_`) and a running number with leading zeros, at least
  two digits. The first number can be set. Optionally the previous name follows; a repeated run then
  replaces the number instead of adding one. The extension stays.
- Each image shows its new and its previous name. A name taken by a file that is not renamed is reported.
  Nothing is ever overwritten, and either all images are renamed or none.
- Afterwards the overview sorts by name, ascending. Marks move with the images. *Undo* restores the names.
- Leaving with a changed order asks first.

## Technical approach
- `numbering.ts` builds the names, the backend checks them again (`files::rename_all`).
- `relocate.rs` renames in an order that never needs an occupied name. Only in a cycle one file gets a free
  name for a moment, a readable one in case the app is interrupted. After an error everything is put back.
- `Arrange.svelte` uses pointer events, as the webviews hand HTML drag and drop to the system.

## Acceptance criteria
- Images may swap names; no file is lost or replaced, and undo restores all names.
- The order is the same in the overview, Finder and Explorer.
- The web app is unchanged.

## Open questions
None.

## Doc updates after implementation
SPEC.md: new section. ARCHITECTURE.md: modules and commands. README.md: one line.
