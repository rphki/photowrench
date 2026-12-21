# PW-0020: Ignore local JetBrains shelf files

- **Status:** Implemented
- **Type:** Change

## Summary
Keep JetBrains shelf patches and metadata out of Git.

## Motivation
Updates can generate shelves that include previous shelf files and leave the checkout dirty.

## Scope
Ignore only the project-root JetBrains shelf directory. Remove the two obsolete local
shelves identified during review. Leave shared IDE settings and app behaviour unchanged.

## Technical approach
Add `/.idea/shelf/` next to the workspace exclusion in the root `.gitignore`.

## Acceptance criteria
- Git ignores both nested patches and shelf XML files.
- The two obsolete shelves are absent from disk and the index.
- Other project settings under `.idea/` remain eligible for version control.

## Doc updates after implementation
The ignore rule documents the exclusion. No application or workflow changes are needed.
