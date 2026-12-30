---
status: implemented
updated: 2026-12-30
---

# FIX-0013: Name the copyright owner in LICENSE again

- **Type:** Fix

## Symptom

The license page of the installer shows `Copyright [yyyy] [name of copyright owner]`.

## Cause

PW-0025 had put the year and the name into `LICENSE`. PW-0042 restored the template, because `scripts/licenses.mjs` also uses `LICENSE` as the standard text for npm packages under Apache-2.0 that ship without a license text. The installers show the same file (`licenseFile` in `tauri.conf.json`).

## Fix

`LICENSE` says `Copyright 2026 Raphael Kirchner`. The unchanged template moves to `third-party/texts/Apache-2.0.txt`, and the script reads it from there.

## Acceptance criteria

- `LICENSE` names the year and the owner and has no placeholder.
- The standard text for other packages names no owner. A test checks both files.
