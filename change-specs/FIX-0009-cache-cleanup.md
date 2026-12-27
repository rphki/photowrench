# FIX-0009: An update deletes the caches of other apps (web app)

- **Status:** Implemented
- **Type:** Fix

## Summary

When a new version of the web app becomes active, it deletes the offline data of every other app on
the same address, for example all projects on `rphki.github.io`. Those apps then no longer start
offline or have to download their data again.

## Cause

Caches belong to the origin, not to the path of an app. The service worker deleted every cache
except its own two.

## Fix

Only caches whose name starts with `photowrench-` are deleted. All caches of the app, also those of
earlier versions, already have that prefix.

## Acceptance criteria

- After an update, the cache of the earlier version is gone.
- The cache for shared images and caches with other names stay.
