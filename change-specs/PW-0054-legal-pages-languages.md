# PW-0054: Legal pages in every UI language

- **Status:** Implemented
- **Type:** Feature

## Summary

Imprint and privacy policy open in Spanish, Italian and French too, if that is the language of the UI.

## Motivation

The GDPR transparency guidelines expect a privacy policy in the languages of the people an app
addresses. So far the links led to English for everyone except German users.

## Behaviour

- The links in the About dialog and on the start page of the web app open the page in the UI language.

## Technical approach

- `legalUrl` uses the UI language, because rphki.com now has both pages in all five languages.
- The new addresses are allowed in `src-tauri/capabilities/default.json`.

## Decisions

- Publish this only after the pages are online on rphki.com, otherwise the links lead nowhere.

## Acceptance criteria

- In all five languages both links open a page in that language.
