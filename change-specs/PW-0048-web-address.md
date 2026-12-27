# PW-0048: Web app under any address

- **Status:** Implemented
- **Type:** Change

## Summary

The web app moves to <https://photowrench.rphki.com/>. It no longer has a fixed address: the same
build runs at the root of a domain and in any folder.

## Motivation

The folder `/photowrench` was built into every path, so the app did not load under its own domain.

## Technical approach

- SvelteKit writes the page with paths relative to its own address (`prerender`) instead of a
  fallback page with absolute paths. `BASE_PATH` is gone.
- The desktop app keeps its fallback page.

## Decisions

- The domain is set in the Pages settings of the repository. GitHub redirects the old address.
- Browsers keep data per address, so an installed web app has to be installed again.
- Rolling the web app back to a release before this change does not work under the new domain.

## Acceptance criteria

- One build starts, corrects a photo and starts offline, both at the root of a domain and in a folder.
- The page of the desktop app is unchanged.
