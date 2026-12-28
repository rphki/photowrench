# PW-0052: More links in the About dialog

- **Status:** Implemented
- **Type:** Feature

## Summary

The About dialog gets links below the GitHub address: imprint and privacy policy, *Recommend
PhotoWrench* and *Report a problem*.

## Motivation

People who like the app should be able to pass it on easily, and people with a problem should find
the place for it. All web apps of the maintainer show the same links.

## Behaviour

- *Recommend PhotoWrench* opens the share menu on phones. Everywhere else it copies a short text with
  the address of the web app and says so below the link. If copying fails, the text appears there.
- *Imprint* and *Privacy* open pages on rphki.com, in German for the German UI and in English
  otherwise. The privacy policy covers the web app and the desktop app.
- *Report a problem* opens <https://github.com/rphki/photowrench/issues>.
- The start page of the web app links to the privacy policy below the sentence about the photos.
- Messengers show a preview with a title, a description and a before and after picture.

## Technical approach

- `src/lib/sendText.ts` shares or copies a text. It uses only web features, so it needs no
  `Platform` method.
- The new addresses are allowed in `src-tauri/capabilities/default.json`.
- `static/preview.png` is made from the README screenshots. The service worker does not cache it.

## Decisions

- The desktop app recommends the web app too: it runs everywhere without an installation.

## Acceptance criteria

- Both links work in all five languages, on phones and computers.
- The desktop app opens the issues page in the browser.
