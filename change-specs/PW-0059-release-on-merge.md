---
status: accepted
updated: 2026-12-30
---

# PW-0059: Release on merge

- **Type:** Change

## Summary

Merging a new version starts the release by itself. It ends in a draft that the maintainer publishes with one click. The app does not change.

## Motivation

A release needed a tag or a manual start. The tag created by publishing started a second run, which always failed.

## Behaviour

- A merge into `main` that changes the version starts the release workflow. Other merges do not.
- The workflow can still be started by hand on `main`.
- The workflow never publishes. Publishing the draft creates the tag, which starts nothing else.
- In the draft, files can still be replaced, for example by a signed Windows installer.

## Acceptance criteria

- [x] The version check starts a release for a new version only.
- [x] `AGENTS.md` tells agents which links to give the maintainer.
- [ ] The next version is released this way.
