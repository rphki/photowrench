---
status: implemented
updated: 2026-12-30
---

# PW-0056: Fixed installer names

- **Type:** Change

## Summary

Every release also contains the three installers under names without the version, so that a link can always lead to the latest one.

## Motivation

`releases/latest/download/<name>` leads to the newest release, but only finds a file with exactly that name. The websites link to the installers directly.

## Behaviour

- Additional files: `PhotoWrench-mac.dmg`, `PhotoWrench-windows-setup.exe`, `PhotoWrench-linux.deb`. They are copies of the files with the version in the name, which stay.
- The names must not change, because websites link to them.

## Technical approach

`scripts/release.py draft` copies the verified installers and uploads both sets. The check of names, sizes and digests covers all six files.

## Acceptance criteria

- The draft contains six files, and each copy has the digest of its original.
- The offline release tests pass.
