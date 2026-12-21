# FIX-0004: Broken image icon flashes while images load (web app)

- **Status:** Implemented
- **Type:** Fix

## Summary

In the web app, thumbnails, the preview and the editor briefly showed the browser's broken image
icon before the image appeared.

## Cause

The web platform makes thumbnails and previews in the background; until one is ready,
`imageUrl` returns "". An `<img src="">` shows the broken image icon. In the editor the GPU
canvas even treated the empty URL as a load error.

## Fix

`Browser.svelte` (thumbnails), `ProgressiveImage.svelte` and `CorrectionCanvas.svelte` render or
load an image only once its URL is not empty; the space stays empty until then.

## Acceptance criteria

- No broken image icon while images load; the editor keeps the GPU preview.
