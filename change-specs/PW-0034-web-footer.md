# PW-0034: Copyright footer in the web app

- **Status:** Implemented
- **Type:** Feature

## Summary
The web app shows a slim footer, *Copyright © <year> Raphael Kirchner*. The name links to
https://rphki.com.

## Motivation
The web app does not say who made it. The desktop app has its About panel for that.

## Scope
- In: web app, overview (with and without open images) and editor.
- Out: the desktop app, the photo viewer, LICENSE and NOTICE.

## Behaviour
- The year is the current one.
- The link opens in a new tab, so open images and unsaved changes stay.
- In the editor on phones, upright or sideways, the footer is hidden: the image needs the space.
- The update hint appears below the footer and does not cover it.

## Technical approach
- `Footer.svelte`, rendered by `+page.svelte` for `platform.kind === "web"`, between the views and
  the update hint.
- The lowest bar keeps the distance to the phone's home indicator: the footer, or the update hint
  while it is shown. The overview no longer adds that distance itself.
- The line is the same in every language, so it is not in the dictionaries.

## Acceptance criteria
- The footer shows the current year, and the name opens https://rphki.com in a new tab.
- It is hidden in the editor on phones and visible there on larger screens.
- Footer and update hint are both fully visible at the same time.
- The desktop app shows no footer.

## Doc updates after implementation
SPEC.md: one bullet under Web app. ARCHITECTURE.md: frontend table.
