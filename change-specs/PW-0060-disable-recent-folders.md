---
status: implemented
updated: 2026-12-30
---

# PW-0060: Switch off recent folders

- **Type:** Change

## Summary
The start page of the desktop app no longer shows recently opened folders, and the app no longer stores them.

## Motivation
The list from PW-0041 shows everyone at the computer which folders were opened, with pictures from them.
Nobody was asked whether they want that.

## Scope
In: a build-time feature flag, off by default. Out: asking the user and settings
([PW-0061](PW-0061-recent-folders-consent.md)), reopening the last folder at startup, marks.

## Behaviour
- The start page has no *Recently opened* section.
- Opening a folder adds nothing to the list and creates no pictures for it.
- A list stored by an earlier version is deleted, pictures included, the next time the app starts.
- With the flag on, everything works as described in PW-0041.

## Technical approach
`recentFolders` in `src/lib/features.json`, checked in `src/lib/recent.ts` for reading and writing.
`AppState.startup` deletes the stored list. For a development run with the list:
`VITE_FEATURE_RECENTFOLDERS=1 npm run tauri dev`.

## Acceptance criteria
- With an old list in `localStorage`, the start page shows no folders and the entry is gone after the start.
- After opening a folder, `photowrench.recent` does not exist.
- With the flag on, the list is shown and stored.
