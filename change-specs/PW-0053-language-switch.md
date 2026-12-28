# PW-0053: Language switch in the web app

- **Status:** Rejected
- **Type:** Feature

## Outcome

Built and reverted before it was published. The app already follows the language of the browser, and
the desktop app that of the system, so a switch is not needed.

## Summary

The web app gets a button that switches between German and English.

## Motivation

The language follows the browser, and nothing in the app shows that other languages exist. People
who show the app to others, or whose browser is set to another language, need a visible switch.

## Behaviour

- The first start is unchanged: the browser's language if the app has it, otherwise English.
- A button at the top right of the start page and of the overview shows the other language: *EN* in
  the German UI, *DE* in the English UI. In the overview it is to the right of the thumbnail size.
- All texts change at once. Open photos, the selection and edits stay.
- The choice is remembered in the browser and wins over the browser's language.
- With a Spanish, Italian or French browser, the button switches between that language and English.

## Technical approach

- The active language is reactive state (`src/lib/i18n/language.svelte.ts`), read by `t()`.
- `Platform.rememberLanguage` stores the choice. It is `null` in the desktop app, which has no switch.

## Decisions

- The desktop app keeps following the system: its menu bar and the messages of its backend are set
  once at the start.

## Acceptance criteria

- The button works in both views, on phones and computers, with photos open.
- After a reload, the chosen language is still active.
