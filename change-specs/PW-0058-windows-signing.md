---
status: superseded
updated: 2027-01-01
---

# PW-0058: Signed Windows builds

- **Type:** Change
- **Superseded by:** [PW-0062](PW-0062-certum-signing.md)

## Summary

Releases for Windows are signed with a certificate from Microsoft Artifact Signing, so that Windows names the publisher.

## Motivation

The websites link to the installers directly. PW-0057 did the same for macOS.

## Scope

Windows only. SmartScreen may still warn at first, until enough people have downloaded the app. No certificate avoids that.

## Behaviour

- With the credentials as repository secrets, the release workflow signs the program, the plugins of the installer, the uninstaller and the installer.
- Without them, the build stays unsigned, with a warning in the run.
- With only some of them, or if the finished installer fails the check, the release stops.

## Technical approach

`scripts/sign-windows.sh` passes a `signCommand` for `signtool` to the Tauri build and then checks the installer. Only the step that builds the Windows package receives the secrets. The provider is one part of the script. If Microsoft does not accept the maintainer's business, a certificate from another provider can replace it.

`.gitattributes` keeps Unix line endings in shell scripts, because Bash on the Windows runner needs them.

## Implementation progress

- Done: workflow and script.
- Open: the maintainer creates the account and stores the credentials as secrets.
- Open, with the first signed release: remove the notes about unsigned Windows builds from README, SECURITY and SPEC.

## Acceptance criteria

- A release run without secrets still succeeds.
- A release run with secrets produces an installer that passes `signtool verify /pa`.
