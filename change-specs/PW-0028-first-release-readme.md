# PW-0028: Point the README to the published release

- **Status:** Implemented
- **Type:** Change

## Summary
The README links to the latest release instead of saying that no desktop version is published.

## Motivation
Version 0.1.0 is the first published version, so the old note is no longer true.

## Scope
The download section of README.md. No change to the app or the installation steps.

## Technical approach
Link to `/releases/latest`, which always leads to the newest published version.

## Acceptance criteria
- The README no longer says that there is no published version.
- The link opens the newest release. Merge only after 0.1.0 is published, it fails before that.

## Doc updates after implementation
README.md only.
