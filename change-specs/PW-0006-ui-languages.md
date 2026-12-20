# PW-0006: UI languages (en, de, es, it, fr)

- **Status:** Implemented
- **Type:** Feature

## Summary

The UI is no longer hardcoded German. PhotoWrench shows all texts in English, German, Spanish,
Italian or French, picked automatically from the operating system's preferred languages. English
is the base language and the fallback for every other system language. This covers the webview
UI, the native dialogs, the error messages from the Rust backend and the native macOS menu bar.

## Motivation

A hardcoded German UI excludes most users. The five languages cover the main markets of the app
for a start; more can be added by translating one file each in frontend and backend.

## Scope

In:

- All UI strings in `src/` (labels, tooltips, ARIA labels, notices, dialog texts and buttons).
- Error messages that the Rust commands return to the UI (folder, save, HEIC errors).
- Native macOS menu bar (app, File, Edit, View, Window, Help menus), same items as Tauri's default menu.
- macOS bundle declares the five localizations (`CFBundleLocalizations`), so system panels
  such as the folder picker follow the same language.
- Locale-aware formatting of the date taken, file sizes and the image count (plural rules).
- `<html lang>` follows the chosen language.

Out (non-goals):

- No language switch in the app; the system language decides.
- Technical EXIF values formatted in Rust (`f/1.8`, `1/120 s`, `26.0 mm`) keep the dot as decimal
  separator.
- Developer-only console messages and texts of the release workflow stay English.
- Right-to-left languages.

## Behaviour

- On startup the app walks the system's preferred languages in order and takes the first one
  whose primary subtag is `en`, `de`, `es`, `it` or `fr` (so `de-AT` → German, `pt-BR, fr-FR` →
  French). Nothing matches → English.
- The feature name is translated descriptively: Edge Stretch Correction / Randdehnungs-Korrektur /
  Corrección del estiramiento de bordes / Correzione dello stiramento ai bordi / Correction de
  l'étirement des bords.
- The copy suffix `_corr` stays the same in every language.

## Technical approach

- **Single source of the locale:** Rust (`src-tauri/src/i18n.rs`) detects the language once with
  the `sys-locale` crate and keeps it for the process. The command `ui_language` returns it; the
  frontend awaits it in `routes/+layout.ts` before the first render. Reason: WKWebView's
  `navigator.language` depends on the bundle's localizations and is not reliable;
  `navigator.languages` is only the fallback when the command fails.
- **Frontend:** `src/lib/i18n/` with one dictionary per language (`en.ts` is the base and defines
  the keys; the others are typed against it, so a missing key is a type error). `t(key, params)`
  replaces `{name}` placeholders; plural keys end in `.one`/`.other` and go through
  `Intl.PluralRules`. Date and number formatting through `Intl` with the chosen locale.
- **Backend:** `i18n.rs` with `Lang` and a `Msg` enum; one `match` per language, so the compiler
  checks completeness. `tr(msg)` returns the text, `tr_with(msg, detail)` fills `{e}`.
- **Menu:** `i18n::menu()` builds the localized version of `tauri::menu::Menu::default`, set via
  `Builder::menu` (macOS only, like Tauri's own default; Windows/Linux keep having no menu bar).
- **macOS bundle:** `src-tauri/Info.plist` (merged by Tauri) with `CFBundleLocalizations`.

## Acceptance criteria

- No German string remains in `src/` outside `src/lib/i18n/de.ts`, and none in Rust outside
  `i18n.rs` and tests.
- With the system set to each of the five languages, the UI, dialogs and menus appear in it;
  any other system language gives English.
- `npm run check` and `cargo test` pass; Rust unit tests cover language matching.

## Open questions

- None. A manual language switch can follow if users ask for it.

## Doc updates after implementation

- SPEC.md: replace "UI strings are currently German" with one sentence on the five languages.
- ARCHITECTURE.md: `i18n.rs`, `src/lib/i18n/`, `ui_language` command, `Info.plist`; language rule.
- AGENTS.md: language rule (new UI strings go into all five dictionaries).
