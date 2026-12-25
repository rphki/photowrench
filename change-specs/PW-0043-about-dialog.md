# PW-0043: About dialog in desktop and web app

- **Status:** Implemented
- **Type:** Change

## Summary
*About PhotoWrench* becomes a dialog in the main window with the layout, texts and photo that all of the
maintainer's applications share. The web app gets it too, opened from the logo and from a footer of a single line.

## Motivation
The window of [PW-0042](PW-0042-about-and-licenses.md) differs from the one in the maintainer's other applications.
The web app has no About dialog, and its footer wraps to two lines on phones.

## Scope
- In: dialog, texts, photo and its license, web footer, logo in the web app.
- Out: the license list itself and how it is built.

## Behaviour
- Name, version and icon at the top, then three lines that are the same in every language, the link to the repository,
  and below a line the texts about workshops and consulting with the photo.
- *open source software* shows the third-party licenses in the same dialog, with *Back*.
- No close button: Esc or a click beside the dialog closes it. No focus ring; links reached by keyboard get a thicker underline.
- Wide: fixed line breaks, photo at the bottom right. Narrow: the text breaks freely and flows around the photo,
  addresses stay in one piece.
- Desktop: opened from the app menu (macOS) or Help menu.
- Web: opened by the logo with the name, and by the footer. The footer is one line, `Copyright 2026 Raphael Kirchner` and an
  info icon, and is a button over its full width. It stays hidden in the editor on phones.

## Technical approach
- The menu item sends the event `about`; `app.about` shows `About.svelte`. The second window, its route and its
  capability are removed, the main window may open the three links.
- `Platform` gets `version()` and `onAbout`. The web version comes from `package.json` at build time.

## Decisions
- The whole footer is the button, because the icon alone is too small to tap.
- The dialog closes on click, not on press: on touch screens the click would otherwise hit what is below it.
- The license list stays a list of libraries that open one by one.
- `deny.toml` ignores RUSTSEC-2026-0370 to 0372 (approved by the maintainer): new notices about unmaintained crates of
  Tauri's Linux dependencies, no vulnerability, no update available. They would block every submission and release.

## Acceptance criteria
- The dialog shows the content above in all five languages, in the desktop and the web app.
- At 320 px and wider the footer has one line, and nothing in the dialog is cut off.
- Opening and closing the dialog keeps the open image and unsaved changes; keys do not reach the view below.
- Licenses open in the same dialog; each link opens in the browser.

## Doc updates after implementation
SPEC.md: About paragraph, footer. ARCHITECTURE.md: modules. README.md, NOTICE: photo, texts.
