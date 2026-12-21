# FIX-0003: Web app shows broken images on the phone

- **Status:** Implemented
- **Type:** Fix

## Summary

On a phone, picked photos showed as broken thumbnails and the editor said the image could not be
shown. Desktop browsers worked.

## Cause (most likely)

The file picker asked for `image/*,.heic,.heif`. Because HEIC is listed explicitly, iPhones hand
over the original HEIC files instead of converting them to JPEG. The app decodes images with
`createImageBitmap`, which does not decode HEIC in every Safari version, so thumbnails and the
preview failed.

## Fix

- The picker asks for `image/*` only, so iPhones deliver JPEG.
- Decoding falls back to an `<img>` element when `createImageBitmap` rejects a file the browser
  can still show (e.g. HEIC opened from Files in Safari).

## Acceptance criteria

- Photos picked on an iPhone and on Android show thumbnails and open in the editor.
