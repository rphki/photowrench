# FIX-0001: dead_code warning for HEIC messages on macOS

- **Status:** Implemented
- **Type:** Fix

## Symptom
Building on macOS warns: variants `HeicOpenUnsupported` and `HeicSaveUnsupported` are never
constructed (`src-tauri/src/i18n.rs`). CI did not catch it because the Rust checks ran on Linux only.

## Cause
Both messages are only used by the `#[cfg(not(target_os = "macos"))]` HEIC fallbacks in
`imaging.rs` and `save.rs`. On macOS HEIC goes through `sips`, so the variants are unused there.

## Fix
- The two variants carry `#[cfg_attr(target_os = "macos", allow(dead_code))]`; they stay in the
  enum on every platform so the translation tables need no `cfg`.
- The CI Rust job runs clippy (`-D warnings`) and `cargo test` on Ubuntu, macOS and Windows, so
  platform-specific warnings and test failures fail the pull request.

## Test
CI is green on all three platforms; clippy reports no warnings on macOS.
