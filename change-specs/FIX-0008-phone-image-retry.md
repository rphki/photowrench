# FIX-0008: Broken images still appear on Android (web app)

- **Status:** Implemented
- **Type:** Fix

## Summary

Picking the same six photos on Android sometimes shows all of them and sometimes leaves one or two
with the browser's broken image icon. A single failed attempt must not break an image, and the
icon must not appear at all.

## Cause

Found in the code and reproduced in Chromium by making single calls fail:

- One failed attempt to decode a photo marked it as broken until the next pick.
- If reading one picked file failed, none of the files was copied into memory (see FIX-0003), so
  the others could fail later too. All files were read at the same time.
- Thumbnails and the small image in the editor had no error handling, so a failure showed the icon.
- When the browser takes the GPU context away, the editor canvas itself showed a broken image icon.

Likely, not confirmed on a device: the attempts fail on the phone because of short memory (a
50 MP photo takes about 200 MB decoded, two were decoded at once) or a brief read error.

## Fix

- Picked files are copied one after the other. Each is tried three times and only a file that
  stays unreadable is kept as it is.
- Decoding is tried again after 0.5, 1.5 and 4 seconds, behind the other images, and once more when
  the user returns to the app. Phones decode one photo at a time.
- Results and retries of an earlier pick are dropped.
- An image that still fails shows "This image cannot be displayed." instead of the icon.
- After losing the GPU context, the editor shows the small image and draws again once the context is
  back. If it does not come back within 5 seconds, the CPU preview takes over.

Failed attempts are logged to the browser console with their reason.

## Acceptance criteria

- With single failing reads or decodes, all images appear without a new pick.
- An undecodable file shows the text in the grid and the editor, never the icon.
- The editor recovers from a lost GPU context.
- Picking the same photos repeatedly on Android shows all of them (manual test on the device).
