# PW-0029: Security policy

- **Status:** Implemented
- **Type:** Change

## Summary
A SECURITY.md explains which versions get fixes and how to report a vulnerability privately.

## Motivation
CONTRIBUTING.md sends every report to the public issues. Vulnerabilities need a private way.

## Scope
SECURITY.md, modelled on the one in AI Agent Access Inspector, plus a pointer in README.md and
CONTRIBUTING.md. No change to the app.

## Decisions
- Reports go through GitHub's private vulnerability reporting, no email address is published.
- Only the web app and the latest desktop release are supported.

## Acceptance criteria
- SECURITY.md describes only checks and properties the project really has.
- Private vulnerability reporting is enabled in the repository settings, otherwise the report
  button and link do not work for outsiders.

## Doc updates after implementation
README.md and CONTRIBUTING.md.
