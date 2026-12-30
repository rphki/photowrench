---
status: implemented
updated: 2026-12-30
---

# FIX-0012: Show external drives by themselves

- **Type:** Fix

## Symptom

A drive that is plugged in while the app runs is missing from the folder tree, even after a folder on it was opened. It only appears after hiding and showing the tree.

## Cause

`FolderTree.svelte` reads the starting points once, when it is mounted.

## Fix

- While the tree is visible, it asks for the connected drives every two seconds with the new command `drives` and reloads the starting points when they changed. Removed drives disappear in the same way.
- Unfolded folders stay as they are. If the opened folder is on the new drive, the tree shows it there.
- On Windows, `drives` only returns letters in use. A card reader appears with its card, a locked drive once it is unlocked. Network drives are not opened for this, as an unreachable server would block.
- The search for the opened folder in the tree no longer repeats without end when the folder is not listed, for example after another drive got the same letter.

Polling works the same on all systems. Windows, macOS and Linux each have their own notifications for drives, which would need separate code for each of them.

## Acceptance criteria

- A drive appears within a few seconds after it is plugged in and disappears after it is removed.
- Folders that were folded or unfolded by hand stay that way, also the opened one.
- If the opened folder is on a drive that appears, it is highlighted in the tree.
- The web app is unchanged.
