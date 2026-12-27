# PW-0050: Web app in the dashboard

- **Status:** Implemented
- **Type:** Change

## Summary
`workbench.yaml` also lists the web app, so the maintainer's project dashboard links and starts it. The app does not change.

## Motivation
The dashboard showed only the desktop app.

## Scope
- In: a second project in `workbench.yaml` with start command, port, online address and version file.
- Out: anything the app, its build or its release uses.

## Decisions
- The start command builds the WebAssembly core first, so the page always matches `crates/core`. Without changes in the Rust code this takes seconds.
- The dashboard must know the field `web` before this is merged.

## Acceptance criteria
- The dashboard lists the web app next to the desktop app, starts it and links the local and the public address.
- The port matches the one in `vite.config.js`.

## Doc updates after implementation
None.
