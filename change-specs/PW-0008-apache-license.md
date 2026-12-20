# PW-0008: Switch the code license to Apache-2.0

- **Status:** Implemented
- **Type:** Change

## Summary
The source code is licensed under the Apache License 2.0 instead of the MIT License. The app icon
stays all rights reserved. The About panel, README, NOTICE and package manifests say so.

## Motivation
PhotoWrench contains its own image correction math. Apache-2.0 adds an explicit patent grant from
contributors (terminated for anyone who sues over patents), requires redistributors to keep the
NOTICE file, which carries the icon exception and the trademark disclaimer, and states that
contributions are made under the same license. MIT covers none of this. It also matches the
sibling project ai-agent-access-inspector.

## Scope
In: `LICENSE` (full Apache-2.0 text), `NOTICE`, the README License section, `src-tauri/icons/LICENSE`,
the license fields in `package.json`, `package-lock.json` and `src-tauri/Cargo.toml`, bundle
metadata in `tauri.conf.json`, the About panel license line in all five languages, SPEC.md.

Out: the icon license itself (unchanged, all rights reserved); old change specs, which record
history and keep mentioning MIT.

## Behaviour
About PhotoWrench shows "Code: Apache-2.0, icon: all rights reserved" (translated; e.g. German
"Code: Apache-2.0, Icon: alle Rechte vorbehalten").

## Technical approach
- `Msg::AboutLicense` in `src-tauri/src/i18n.rs` names Apache-2.0 in en, de, es, it and fr.
- `Cargo.toml`: `license = "Apache-2.0"`; `package.json` / lock file root: `"license": "Apache-2.0"`.
- `tauri.conf.json` `bundle`: `copyright` string and `licenseFile: "../LICENSE"`, so installers that
  show a license page (Windows, Linux packages) use it.

## Acceptance criteria
- `LICENSE` is the unmodified Apache License 2.0 text.
- No file outside `change-specs/` and dependency entries in lock files mentions MIT as the
  project's license.
- `npm run check` and `cargo test` pass.

## Doc updates after implementation
SPEC.md: the About sentence says the code is licensed under Apache-2.0. ARCHITECTURE.md: none.
