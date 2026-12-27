# PW-0051: Requirements in the dashboard

- **Status:** Implemented
- **Type:** Change

## Summary
`workbench.yaml` also lists the tools that work on this repository requires. The maintainer's project dashboard checks them and shows how to install what is missing. The app does not change.

## Motivation
Setting up a new computer should not mean finding out about missing tools one error at a time.

## Scope
- In: `needs` in `workbench.yaml`, a sentence in AGENTS.md so the list stays complete.
- Out: anything the app, its build or its release uses.

## Decisions
- `cargo-deny` and `cargo-about` are optional, because only checks and releases need them.
- The dashboard must know the field `needs` before this is merged.

## Acceptance criteria
- The dashboard lists the tools and finds the ones that are installed.

## Doc updates after implementation
AGENTS.md: `workbench.yaml` also holds the requirements.
