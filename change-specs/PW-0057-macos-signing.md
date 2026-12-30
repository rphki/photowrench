---
status: implemented
updated: 2026-12-30
---

# PW-0057: Signed macOS builds

- **Type:** Change

## Summary

Releases for macOS are signed with an Apple Developer ID and notarized, so that the app starts without a detour through the system settings.

## Motivation

The websites will link to the installers directly. An app that macOS blocks at the first start is no good first impression.

## Scope

macOS only. Windows needs its own certificate and gets its own spec. The Linux package needs no signature.

## Behaviour

- With the Apple credentials as repository secrets, the release workflow signs and notarizes the app.
- Without them, everything stays as before (ad hoc signature), with a warning in the run.
- With only some of them, or if the finished app fails Apple's checks, the release stops.

## Technical approach

`scripts/sign-macos.sh` runs the Tauri build, which signs and notarizes by itself when it finds the credentials in its environment. Afterwards the script checks the app inside the DMG with `codesign`, `stapler` and `spctl`. Only the step that builds the macOS package receives the secrets.

## Implementation progress

- Done: workflow and script.
- Open: the maintainer creates the certificate and the API key and stores them as secrets.
- Open, with the first signed release: remove the notes about unsigned macOS builds from README, SECURITY and SPEC.

## Acceptance criteria

- A release run without secrets still succeeds.
- A release run with secrets produces a DMG whose app passes `spctl --assess` as a notarized Developer ID app.
