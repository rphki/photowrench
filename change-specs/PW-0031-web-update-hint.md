# PW-0031: Update hint in the web app

- **Status:** Implemented
- **Type:** Feature

## Summary
When a new version of the web app has been deployed while the app is open, a bar at the bottom says
so and offers a *Reload* button.

## Motivation
An installed web app often stays open in the background on a phone for days. It has no reload button
and no pull to refresh, so there is no visible way to get the new version.

## Scope
- In: web app only, detection while the app is open, reload with a question about unsaved changes.
- Out: pull to refresh (too easy to trigger while editing), automatic reloads, the desktop app.

## Behaviour
- The app looks for a new version at start, whenever it returns to the foreground, and hourly.
- Once the new version is completely downloaded, the bar shows *A new version is available.* with
  *Reload* and *×*.
- *Reload* first asks about unsaved changes (save, discard, cancel). Cancel keeps everything as is.
- *×* hides the bar until a newer version arrives or the app is started again.
- Starting the app online gives the newest version directly, without a hint.
- Images opened from the picker have to be opened again after the reload.

## Technical approach
- The service worker no longer activates itself right after installing. It waits, so the open page
  keeps the cached files of its own version (before, a new worker deleted them under the page).
- `platform/serviceWorker.ts` registers the worker and sends the page's version to a waiting one.
  Same version: the page was already loaded fresh, the worker activates silently. Other version:
  the worker answers and the page shows the hint.
- *Reload* tells the waiting worker to activate and reloads the page when it has taken over.
- The page itself is fetched and pre-cached past the HTTP cache. GitHub Pages lets browsers keep it
  for 10 minutes, which could otherwise bring back the old version after the reload.
- `Platform.onUpdateReady` is `null` on the desktop. `UpdateHint.svelte` renders the bar.

## Acceptance criteria
- With the app open, deploying a new build and returning to the app shows the hint. *Reload* loads
  the new build and the hint is gone.
- With unsaved changes, *Reload* asks first. Cancel keeps the edits.
- A fresh start after a deployment loads the new build without a hint, and it works offline.
- The first visit shows no hint. The desktop app never shows one.

## Doc updates after implementation
SPEC.md: one bullet under Web app. ARCHITECTURE.md: platform layer and frontend table.
