---
status: implemented
updated: 2026-12-30
---

# FIX-0010: Update zbus and field-offset

- **Type:** Fix

## Symptom
The `cargo-deny` job of the Dependency Checks fails on `main`.

## Cause
- `zbus` 5.19.0 and `zvariant` 5.15.1 have known denial-of-service vulnerabilities:
  RUSTSEC-2026-0724, RUSTSEC-2026-0740 and RUSTSEC-2026-0741.
- `field-offset` 0.3.7 was yanked from crates.io.

All of them come in through Tauri and are only part of the Linux build.

## Fix
`cargo update -p zbus -p field-offset`. Only `Cargo.lock` changes: `zbus` and `zbus_macros` 5.19.2,
`zvariant` 5.15.2, `zvariant_utils` 4.2.1, `field-offset` 0.3.8.

## Acceptance criteria
- `cargo deny check` passes.
- Clippy and the Rust tests pass on Linux.
