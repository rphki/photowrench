# PW-0040: Folder tree

- **Status:** Implemented
- **Type:** Feature

## Summary
A folder tree beside the overview, which can be hidden.

## Motivation
Changing between folders took several steps through `..` or the folder dialog.

## Scope
Desktop only. Out of scope: moving images by dragging them onto a folder, creating or renaming folders.

## Behaviour
- The tree starts with Pictures, Desktop, Downloads, the home folder and the drives.
- A click opens a folder in the overview, the arrow or a double-click unfolds it. Hidden folders are left out.
- The opened folder is highlighted and unfolded, whichever way it was opened.
- A button in the header or **⌘B / Ctrl+B** hides the tree; its width can be changed. Both are remembered.

## Technical approach
- `tree_roots` returns canonical paths, so that they can be compared with the opened folder.
- `subfolders` reads one folder when it is unfolded. Nothing is read ahead, as macOS asks for permission
  when an app reads the desktop or downloads.

## Acceptance criteria
- The opened folder is visible in the tree after opening it by click, dialog, breadcrumb or file manager.
- The web app is unchanged.

## Open questions
None.

## Doc updates after implementation
SPEC.md: overview. ARCHITECTURE.md: module and commands.
