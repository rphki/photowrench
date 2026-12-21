# FIX-0003: Web app shows broken images on the phone

- **Status:** Implemented
- **Type:** Fix

## Summary

On a phone, picked photos showed as broken thumbnails and the editor said the image could not be
shown. Desktop browsers worked.

## Cause (likely, not confirmed on a device)

Android (JPEG files): files from the photo picker point into the photo app's storage, and the
browser can lose access to them once the detached `<input>` that picked them is gone, so the
thumbnails, the preview and even the plain blob URL of the file fail.

iPhone: the file picker asked for `image/*,.heic,.heif`. Because HEIC is listed explicitly, iPhones hand
over the original HEIC files instead of converting them to JPEG. The app decodes images with
`createImageBitmap`, which does not decode HEIC in every Safari version, so thumbnails and the
preview failed.

## Fix

- Picked files are copied into memory right away (up to 400 MB in total; above that the files
  are kept as they are), and the picker element stays in the page until the next pick.
- The picker asks for `image/*` only, so iPhones deliver JPEG.
- Decoding falls back to an `<img>` element when `createImageBitmap` rejects a file the browser
  can still show (e.g. HEIC opened from Files in Safari).

## Acceptance criteria

- Photos picked on an iPhone and on Android show thumbnails and open in the editor
  (manual test on the devices).
