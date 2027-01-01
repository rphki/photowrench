# PhotoWrench – Specification

What the app does today. This file describes the current behaviour, not its history.
For how it is built, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Purpose

PhotoWrench corrects photos taken with a phone. It is a desktop app for macOS (primary target),
Windows and Linux, and the same app runs in the browser as an installable web app (see
[Web app](#web-app)). Corrections:

- **Edge Stretch Correction**, similar in purpose to the volume deformation tool of DxO ViewPoint:
  removes the stretching that wide-angle lenses cause at the edges of the image (faces become
  egg-shaped, round objects become ellipses).
- **Perspective**: straightens converging lines (buildings leaning back), guided by lines drawn on
  real edges, like Upright in Lightroom.
- **Center Bloat Correction**: flattens faces that look bulged in selfies taken at arm's length with
  the wide-angle front camera, as if photographed from further away.

All corrections are combined and computed in one pass.

The UI, native dialogs, error messages and the desktop menu bar are in English, German, Spanish, Italian
or French, chosen from the system's preferred languages; any other system language gives English.

*About PhotoWrench* (app menu on macOS, Help menu elsewhere, and below the folder tree; in the web app the logo and the footer) opens a dialog with
the version, the app icon, the copyright and license lines (the same in every language), a link to GitHub, the author's
photo and two lines about workshops and consulting. Two links lead to the imprint and the privacy policy
on rphki.com, in the language of the UI. *Recommend PhotoWrench* copies a short text with the address of the web app,
or opens the share menu on phones. *Report a problem* opens the GitHub issues. *open source software* lists name, version, copyright and full license
text of every library in the app, readable offline. Links open in the browser. **Esc** or a click beside the dialog closes it.

## Supported formats

- Open: JPEG, PNG, TIFF, WebP, GIF, BMP on all platforms; HEIC/HEIF only on macOS.
- Save: in the same format as the source (see [Saving](#saving)).

## Browser (overview)

- **⌘O / Ctrl+O** opens a folder. Images can also be opened from the
  [file manager](#opening-from-the-file-manager-desktop). The last opened folder is restored on startup.
- Desktop shows `..` (except at a root), then immediate subfolders, then images. Each group
  uses natural order. Enter or double-click opens a folder. **⌘↑** on macOS and **Backspace**
  on Windows/Linux go up, restoring the child selection and previous scroll position.
- Only images directly in the folder are listed (not recursive, hidden entries skipped),
  sorted by file name in natural order (`IMG_2` before `IMG_10`).
- The desktop header offers sorting by name, date taken or file date, ascending or descending;
  the choice is remembered. Images without a date taken use their file date. Folders stay in name order.
- **F2** (desktop) edits the name of the selected image in place, without the extension. **Enter** or
  leaving the field applies it, **Esc** cancels. Existing files are never replaced.
- **⌘⌫** on macOS or **Delete** (desktop) moves the selected image to the system trash without asking
  and selects the next one. Where there is no trash, the image stays and an error is shown.
- Right-clicking an image (desktop) offers *Open*, *Mark*, *Rename…* and *Move to Trash*.
- Without an open folder, a start page offers the open buttons and says what Edge Stretch Correction
  and Center Bloat Correction are for, each with a drawing of the problem. On the desktop the app
  icon in the header leads there, **Esc** back. Its list of recently opened folders is currently switched off
  (feature flag `recentFolders` in `src/lib/features.json`): none are shown or stored.
- The header shows the open folder, the number of images and a slider for the thumbnail size. On the desktop the
  parent folders are clickable. The web app also shows the open buttons there.
- **Folder tree** (desktop, on the left): Pictures, Desktop, Downloads, the home folder and the drives. Drives
  appear and disappear by themselves when they are plugged in or removed. A click opens a folder, the arrow or a
  double-click unfolds it. The opened folder is highlighted.
- Buttons in the desktop header or **⌘B** and **⌘I** (**Ctrl** on Windows and Linux) hide the folder tree and the preview
  column; this is remembered.
- Preview column on the right with an adjustable width (drag the splitter). It shows a larger
  preview of the selected image plus file and EXIF information (size, date, camera, lens,
  focal length, aperture, exposure time, ISO).
- Thumbnail size and the widths of the columns are remembered.
- Arrow keys move the selection; **Enter** or a double-click opens the image in the editor.

## Marking images (desktop)

- **M** marks the selected image or removes the mark, also in the fullscreen viewer opened from the overview. So
  does the circle on a thumbnail.
- Marks stay across clicks, folder changes and restarts, and follow renaming in PhotoWrench. They belong to the
  file name, so renaming in another program loses them.
- While images are marked, a bar shows their number and offers *Move* and *Copy* into a subfolder, *Sort and rename*,
  showing only marked images, moving them to the trash (asks if there are several) and removing all marks.
- The subfolder is created if needed. Existing files are never replaced: the app asks whether to keep both (the new file
  gets a number), skip these images or cancel. Either all images are moved or none.
- Moved, copied and trashed images are no longer marked. *Undo* after a move puts the images back and marks them again.

## Sort and rename (desktop)

- Opens from the header with all images, or from the bar with the marked ones. Dragging puts them in order; with the
  keyboard, arrows choose an image and **Alt** with an arrow moves it.
- The new names are a text (default: the folder name) and a running number with leading zeros, optionally followed by
  the previous name. They are shown before renaming. Existing files are never replaced.
- Afterwards the overview sorts by name, so it shows the same order as Finder and Explorer. *Undo* restores the names.
  It is offered until the next move or renaming of this kind, or until it is closed.

## Fullscreen viewer (desktop)

- **Option/Alt-click** a thumbnail, double-click the photo in the editor or press **Space**
  with a photo selected. The viewer shows the original on black, without corrections or
  controls. The pointer hides after inactivity. Double-click stays with the active face or
  guide tool while editing overlays.
- Keyboard control starts on entry. **← / →** page through images. From the editor, paging respects unsaved changes.
- **Esc** or **Space** returns to the previous view and window mode on the last viewed image.
  Viewing the same image preserves editor settings.
- Opened from the overview, **⌘⌫** or **Delete** moves the image to the trash and shows the next one.

### Viewer zoom

- **0** fits each photo to the window. **1** shows one image pixel per physical display
  pixel, including on Retina displays. **+ / −** step between 5% and 800%, also with
  Command or Ctrl. Number pad keys work too.
- Pinch to zoom continuously around the pointer. Pan an enlarged photo with two-finger
  scrolling, the mouse wheel or click-drag. **← / →**
  preserve zoom and the relative center when paging, subject to the new image bounds.
- Right-click for the native Zoom menu. It is also available in the macOS menu bar.
  Zoom only affects fullscreen viewing.

## Opening from the file manager (desktop)

- PhotoWrench is listed under *Open with* for the supported formats in Finder, Explorer and Linux
  file managers (`.deb` package). It does not make itself the default app.
- The image opens in the editor, and its folder in the overview, so paging goes through the folder.
  With several files, the first one opens.
- A running app is reused; it asks about unsaved changes first.

## Editor

- Shows the selected image large. **← / →** page through the images of the folder,
  **Esc** returns to the overview.
- Correction panel with the sections Edge Stretch Correction, Perspective (currently hidden), Center Bloat Correction and General (focal
  length, auto crop), see below. The circled **?** at the right of each tool heading opens help
  directly below it across the width of the panel (higher up if the panel is too low, as on phones),
  for these two with the drawing from the start page. **Esc** closes help and keeps the editor open.
- The header shows the file name and, in the web app, its position (*Image 1 of 8*). A triangle pointing up leads to the
  overview (desktop: *Overview*), triangles pointing left and right page.
- On the desktop, each correction has its picture and a switch, *Reset* removes all corrections, and a strip of
  images below the photo opens another one. Tools (**⌘I / Ctrl+I**) and strip can be hidden; this is remembered.
- **C** or *Show original* (desktop: *Original*) toggles between the corrected image and the original (before/after comparison).
- Double-clicking a slider resets it to its default value.

## Edge Stretch Correction

Off by default when an image is opened. *Correct edges* switches it on. It works cylindrically, along
the horizontal axis only, so vertical lines stay straight. Meant for group photos with people at the
left and right edges.

| Setting | Range | Default | Effect |
| --- | --- | --- | --- |
| Horizontal | 0–200 | 100 | 100 preserves the proportions at the edge. |
| Vertical | 0–100 | 0 | Squeezes content at the left/right edges vertically. |

A second mode, *Diagonal*, is currently switched off (feature flag `diagonal` in
`src/lib/features.json`). When switched on, buttons for Off, Horizontal/Vertical and Diagonal replace
the checkbox. Diagonal works spherically, in all directions from the center, for subjects stretched
towards the corners; *Intensity* 0–200 (default 150).

## Perspective

Currently switched off (feature flag `perspective` in `src/lib/features.json`): the section is not
shown. When switched on:

| Setting | Range | Default | Effect |
| --- | --- | --- | --- |
| Vertical | −100…100 | 0 | Tilts a virtual camera (0.4° per step); positive corrects a camera tilted up. |
| Horizontal | −100…100 | 0 | Turns the virtual camera sideways; corrects converging horizontals. |
| Rotation | −20°…20° | 0 | Rotates the image (positive = clockwise). |
| Aspect | −50…50 | 0 | Stretches vertically (positive) or horizontally (negative), up to a factor of 1.5. |

Because the correction rotates a virtual camera with the photo's focal length, proportions stay
right; *Aspect* is for photos with a wrong focal length.

**Guide lines:** *Vertical lines* / *Horizontal lines* switch to a drawing mode that shows the
uncorrected image. Dragging along an edge draws a line (up to two per direction; a third replaces
the oldest); endpoints can be dragged. After each change the app computes Vertical, Horizontal and
Rotation so the lines become exactly vertical or horizontal: one line of a direction only sets the
rotation, two also the perspective. Moving one of these sliders by hand marks the lines as
"not applied" (*Apply lines* re-applies them); *Reset* removes the lines and resets the three
sliders. **Esc** cancels the line being drawn, or leaves the drawing mode. The lines are kept while
the image is open and dropped when paging. Guide lines need the GPU preview (WebGL2).

## Center Bloat Correction

Off by default. *Correct faces* detects the faces (up to 8) and shows an ellipse over each in a
face edit mode: drag inside to move, handles to resize or rotate, × to remove, drag on an empty
spot to add a face; **Esc** or *Done* leaves the mode. While faces or guide lines are edited, the
preview shows the original and the sliders are greyed out. *Edit faces* and *Detect again* return to it.
Faces are kept while the image is open and dropped when paging.

| Setting | Range | Default | Effect |
| --- | --- | --- | --- |
| Strength | 0…200 | 25 | 100 corrects fully for the camera distance; more flattens further. |
| Camera distance | 20…100 cm | estimated | Estimated per face from its size (the estimate is shown); double-click returns to it. |

The face center shrinks towards the outline; the outline and everything outside the ellipses stay
unchanged.

## General settings

- **Focal length** (35 mm equivalent): taken from EXIF `FocalLengthIn35mmFilm`; if missing,
  26 mm (main camera of current phones) is used. The UI shows whether the value came from EXIF.
  The field can be edited. All corrections use it.
- **Auto crop** (on by default): enlarges the result so no empty borders remain.

Order of the corrections: Center Bloat Correction, then perspective, then Edge Stretch Correction, then aspect and auto crop.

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
**Save …**, **Discard** or **Cancel**. Opening another image resets all corrections
(the focal length is re-read from that image).

## Web app

Runs at https://photowrench.rphki.com/ in current browsers on desktop and phones, with the
same corrections and settings. Images are processed on the device and never uploaded.
The start page says so and links to the privacy policy.

- **Open:** *Open Folder…* (Chrome and Edge on desktop: folder view, overwrite and copies as on
  desktop) or *Open Images…* (file or photo picker; the picked images form the list).
- An image that cannot be read or decoded is tried again a few times, then a short text replaces it.
- **Save** without an opened folder: the corrected file is offered to *Share* (on iPhone, *Save
  Image* puts it into Photos) or to *Download*, named `<name>_corr.<ext>`.
- HEIC opens only in Safari and is saved as JPEG; the iPhone photo picker hands over JPEG. Closing the tab with unsaved changes shows the
  browser's own warning.
- **Phones** (narrow screens): two header rows with large buttons, no preview column, a tap opens an image, the correction panel sits
  below the image, swiping the image pages, holding *Hold: original* shows the original.
- **Install:** can be added to the home screen and then works offline. On Android, the installed
  app appears in the share sheet; a shared image opens in the editor.
- **Updates:** starting the app online loads the newest version. If one is published while the app
  is open, a bar offers to reload; unsaved changes are asked about first.
- **Footer:** one line with the copyright and an info icon, opens the About dialog; hidden in the editor on phones.

## Distribution

Builds for macOS (universal), Windows and Linux are published as GitHub Releases. The macOS build is
signed with an Apple Developer ID and notarized. The web app is deployed to GitHub Pages from `main`.
Installation steps are in the [README](README.md#download-and-installation).

## Known limitations

- HEIC/HEIF can only be opened and saved on macOS (uses the system tool `sips`).
  HEIC saving has not been tested on a Mac yet.
- The thumbnail cache on disk grows without a limit.
- The Windows installer is signed, but SmartScreen may still warn until enough people have downloaded it.
- Web app: the export holds the whole image in memory; very large photos (e.g. 48 MP) may fail on
  phones.
