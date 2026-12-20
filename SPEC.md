# PhotoWrench – Specification

What the app does today. This file describes the current behaviour, not its history.
For how it is built, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Purpose

PhotoWrench corrects photos taken with a phone. It is a desktop app for macOS (primary target),
Windows and Linux. The first and currently only correction is **Edge Stretch Correction**, similar in
purpose to the volume deformation tool of DxO ViewPoint: it removes the stretching that wide-angle lenses cause at the edges of the image
(faces become egg-shaped, round objects become ellipses).

The UI, native dialogs, error messages and the macOS menu bar are in English, German, Spanish, Italian
or French, chosen from the system's preferred languages; any other system language gives English.

*About PhotoWrench* (app menu on macOS, Help menu elsewhere) shows the app icon, the version and the
copyright, with the note that the code is licensed under Apache-2.0 and the icon is all rights reserved.

## Supported formats

- Open: JPEG, PNG, TIFF, WebP, GIF, BMP on all platforms; HEIC/HEIF only on macOS.
- Save: in the same format as the source (see [Saving](#saving)).

## Browser (overview)

- **⌘O / Ctrl+O** opens a folder. The last opened folder is restored on startup.
- Only the images directly in that folder are listed (not recursive, hidden files skipped),
  sorted by file name in natural order (`IMG_2` before `IMG_10`).
- Thumbnail grid with a slider for the thumbnail size.
- Preview column on the right with an adjustable width (drag the splitter). It shows a larger
  preview of the selected image plus file and EXIF information (size, date, camera, lens,
  focal length, aperture, exposure time, ISO).
- Thumbnail size and preview width are remembered.
- Arrow keys move the selection; **Enter** or a double-click opens the image in the editor.

## Editor

- Shows the selected image large. **← / →** page through the images of the folder,
  **Esc** returns to the overview.
- Correction panel with the Edge Stretch Correction settings (below).
- **C** toggles between the corrected image and the original (before/after comparison).
- Double-clicking a slider resets it to its default value.

## Edge Stretch Correction

Modes (comparable to DxO ViewPoint):

| Mode | Effect | Settings |
| --- | --- | --- |
| Off | No correction (default when an image is opened) | – |
| Horizontal/Vertical | Cylindrical: works along the horizontal axis only, vertical lines stay straight. Meant for group photos with people at the left and right edges. | *Horizontal* 0–200 (default 100: proportions at the edge preserved), *Vertical* 0–100 (default 0: squeezes content at the left/right edges vertically) |
| Diagonal | Spherical/radial: works in all directions from the center. Meant for subjects stretched towards the corners. | *Intensity* 0–200 (default 150) |

Further settings:

- **Focal length** (35 mm equivalent): taken from EXIF `FocalLengthIn35mmFilm`; if missing,
  26 mm (main camera of current phones) is used. The UI shows whether the value came from EXIF.
  The field can be edited.
- **Auto crop** (on by default): enlarges the result so no empty borders remain.

## Saving

- **⌘S / Ctrl+S** saves the corrected image. Only possible when a correction is active.
- A dialog asks how to save:
  - **Save copy** as `<name>_corr.<ext>` next to the original (the dialog warns if that copy
    already exists and would be replaced), or
  - **Overwrite original** (cannot be undone).
- The correction is computed at full resolution.
- Format stays the same as the source: JPEG at quality 95, PNG (16-bit preserved),
  HEIC on macOS only.
- Metadata: EXIF and the color profile (e.g. Display P3) are kept. The EXIF orientation is set to
  "normal" because the pixels are already rotated, the pixel dimensions are updated, and the
  embedded EXIF thumbnail is dropped.
- The file is written to a temporary file first and then renamed, so a failed save never leaves
  a broken file.
- After saving, the folder is re-read so the copy or the changed thumbnail appears.
  After saving a copy, the image counts as saved until the settings change again.
  After overwriting, the editor shows the new file without an active correction.

## Unsaved changes

An image has unsaved changes when a correction is active and was not saved with exactly these
settings. Before paging to another image, leaving the editor or closing the window, the app asks:
**Save …**, **Discard** or **Cancel**. Opening another image resets the correction to *Off*
(the focal length is re-read from that image).

## Distribution

Unsigned builds for macOS (universal), Windows and Linux are published as GitHub Releases.
Installation steps are in the [README](README.md#download-and-installation).

## Known limitations

- HEIC/HEIF can only be opened and saved on macOS (uses the system tool `sips`).
  HEIC saving has not been tested on a Mac yet.
- The thumbnail cache on disk grows without a limit.
- Builds are not signed with Apple or Microsoft certificates.
