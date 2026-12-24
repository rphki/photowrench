# PW-0037: Everyday file actions

- **Status:** Implemented
- **Type:** Feature

## Summary
The desktop app opens images straight from Finder, Explorer and Linux file managers, and its
overview can rename images, move them to the trash and sort them by name or date.

## Motivation
These are the basics people expect from a photo browser. They are stage 1 of the plan to grow
PhotoWrench into a photo workbench. Later stages (marking, batch renaming, ordering by drag and
drop) build on renaming.

## Scope
Desktop only, on macOS, Windows and Linux. Out of scope: the web app, folders in the system's
"Open with" menu, renaming or trashing folders and several images at once.

## Behaviour
- **Open with:** PhotoWrench registers for the supported formats but never makes itself the default
  app. Opening an image loads its folder and shows the image large in the editor, so the arrow keys
  page through the folder. A running app is reused and asks about unsaved changes first. With several
  files, the first one counts.
- **Rename:** **F2** or *Rename…* in the context menu edits the name in place, without the
  extension. **Enter** or a click elsewhere applies it, **Esc** cancels. An existing file is never
  replaced.
- **Trash:** **⌘⌫** on macOS, **Delete** elsewhere (and on macOS keyboards that have it), or *Move
  to Trash* in the context menu. Works in the overview and in the fullscreen viewer opened from it.
  There is no question, because the file can be restored from the trash. Where there is no trash,
  the file stays and an error is shown.
- **Sort:** by name (default), date taken or file date, ascending or descending. The choice is
  remembered. Images without a date taken use their file date. Folders stay sorted by name.

## Technical approach
- `open_request.rs` keeps the path the system asked for (command line, `RunEvent::Opened` on macOS,
  `tauri-plugin-single-instance` on Windows and Linux) until the frontend takes it.
- `open_folder` also accepts an image, opens its folder and returns the image as `selected`.
- `files.rs` renames and trashes (`trash` crate; on macOS with `NSFileManager`, which needs no
  permission to control Finder). Both check that the image is in the opened folder.
- EXIF reading keeps the readable fields of slightly malformed blocks, so such photos sort correctly.
- `dates_taken` reads the EXIF dates of a list of images in parallel. Sorting is done in
  `AppState`, so paging, saving and the viewer share one order.
- File associations are platform config: `tauri.macos.conf.json` (rank `Alternate`),
  `tauri.linux.conf.json` (MIME types). Tauri's Windows associations would replace the default app,
  so Windows adds `OpenWithProgids` entries with an NSIS hook and a WiX fragment.

## Decisions
- "Open with" shows the image in the editor, not in fullscreen: it is large, and corrections are at hand.
- Verified in the real app on Linux. The macOS and Windows code passes Clippy for these targets, but
  "Open with", the trash and the installers still need a test on both systems.

## Acceptance criteria
- Starting the app with an image path, also while it is running, shows that image and its folder.
- Renaming keeps the extension, rejects invalid and existing names and keeps the image selected.
- Trashing selects the next image; the file is in the system trash.
- Every sort order survives saving, renaming and a restart.
- The web app is unchanged.

## Open questions
None.

## Doc updates after implementation
SPEC.md: overview, viewer and a section on opening from the file manager. ARCHITECTURE.md: new
modules, commands and configuration. README.md: short mention and shortcuts.
