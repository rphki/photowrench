---
status: proposed
updated: 2026-12-30
---

# PW-0061: Recent folders with consent

- **Type:** Feature

## Summary
The start page of the desktop app can show recently opened folders again, but only after the user has agreed.
The user also chooses whether folders on external drives are included, and can change both later.

## Motivation
Recent folders are handy, but they reveal what was opened. PW-0060 switched them off for that reason.
Folders on external drives are of little use in the list: the entry leads nowhere once the drive is unplugged.

## Scope
In: question at startup, storing only after consent, settings, telling local and external drives apart.
Out: the web app, which does not remember folders.

## Behaviour
- At startup the app asks once whether the start page should show recently opened folders, and if so,
  only those on local drives or also those on external drives.
- Nothing is stored until the user has confirmed. Declining or closing the question stores no folders.
- The settings offer the same choices later.
- Switching the list off deletes the stored folders and pictures. Restricting it to local drives deletes the
  entries on external drives.

## Technical approach
- Reuse `recent.ts` and the start page section behind the flag `recentFolders` (PW-0060). The user's choice
  replaces the flag, which is then removed.
- The app has no settings dialog yet, so this needs a place for them.
- A backend command reports whether a folder is on a local, external or network drive. It belongs behind the
  `Platform` interface.

## Acceptance criteria
- A new installation stores no folders before the user has agreed.
- After declining, the question does not come back and nothing is stored.
- With *local only*, a folder on a USB drive never enters the list.
- Each choice can be changed in the settings and takes effect at once.

## Open questions
- Can external drives be detected reliably on macOS, Windows and Linux? A "removable" flag alone is probably
  not enough, as external hard disks and SSDs often report themselves as fixed. The connection (such as USB) or,
  on macOS, whether the volume is internal looks more promising. Try it with a USB stick, an external SSD and a
  network drive on each system before building the rest.
- What applies if the kind of drive is unknown? Suggestion: treat it as external and do not store it.
- Do network drives count as external? Suggestion: yes.
- Does the question appear at the very first start or only after the first folder was opened?
- Separately from this list, the app remembers the last opened folder to reopen it at startup, and the names of
  marked images per folder. Should the choice cover these as well?

## Doc updates after implementation
SPEC.md: start page and settings. ARCHITECTURE.md: modules, feature flag, new command.
