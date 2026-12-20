# PhotoWrench

Correct photos taken with your phone. A desktop app built with Tauri 2 (Rust backend, SvelteKit frontend).

## Status

Step 1 (scaffold): open a folder, thumbnail grid with a size slider, preview column with adjustable width,
open an image by double-clicking, page through images with a warning about unsaved changes.

Step 2 (Volume Deformation, modeled on DxO ViewPoint): corrects wide-angle distortion at the edges of the image,
with the modes *Horizontal/Vertical* (Horizontal slider 0–200, default 100, and Vertical 0–100, default 0) and
*Diagonal* (intensity 0–200, default 150), focal length from the EXIF data (35 mm equivalent), automatic crop,
and a before/after comparison. The preview is rendered on the GPU (WebGL2 shader in `src/lib/volumeShader.ts`),
the full resolution is computed in Rust (`src-tauri/src/volume.rs`). Both use the same formulas; if you change
one side, you must change the other as well.

Step 3 (saving): the correction is computed at full resolution in Rust (`src-tauri/src/save.rs`) and, after
asking, saved as a copy `<name>_corr.<ext>` next to the original or written over the original. The format stays
the same (JPEG at quality 95, PNG including 16-bit, HEIC on macOS via `sips`). EXIF data and the color profile
(e.g. Display P3 from an iPhone) are preserved; the orientation is set to "normal" because the pixels are already
rotated, the pixel dimensions are updated, and the embedded EXIF thumbnail is dropped. The file is first written
to a temporary file, which is then renamed.

## Download and installation

Ready-to-use builds are available under [Releases](https://github.com/rphki/photowrench/releases):

| System | File |
| --- | --- |
| macOS (Apple Silicon and Intel) | `PhotoWrench_<version>_universal.dmg` |
| Windows | `PhotoWrench_<version>_x64-setup.exe` or `PhotoWrench_<version>_x64_en-US.msi` |
| Linux | `PhotoWrench_<version>_amd64.AppImage` or `.deb` |

The app is not signed with Apple or Microsoft, so the system shows a warning the first time you start it.
This is common for open-source software without a developer certificate and only needs to be confirmed once.

**macOS**

1. Open the `.dmg` and drag PhotoWrench into the *Applications* folder.
2. Start PhotoWrench. macOS reports that the app cannot be opened because the developer cannot be verified.
   Close the dialog with *Done* or *OK*.
3. Open *System Settings → Privacy & Security*, scroll down, click *Open Anyway* next to PhotoWrench and
   confirm with your password.

Alternatively, remove the quarantine flag in Terminal (this also helps if macOS says the app is "damaged"):

```bash
xattr -dr com.apple.quarantine /Applications/PhotoWrench.app
```

**Windows**

When you run the installer, "Windows protected your PC" (SmartScreen) appears.
Click *More info* and then *Run anyway*.

**Linux**

Make the AppImage executable and start it:

```bash
chmod +x PhotoWrench_*.AppImage
./PhotoWrench_*.AppImage
```

Or install the `.deb` package: `sudo apt install ./PhotoWrench_*_amd64.deb`.

**Note:** HEIC/HEIF images (the iPhone's default format) can currently only be opened and saved on macOS.
On Windows and Linux, JPEG, PNG, TIFF, WebP, GIF and BMP are supported.

## Development

Requirements: Rust (stable), Node.js 20+.

```bash
npm install
npm run tauri dev      # run the app in development mode
npm run check          # type-check the frontend
cd src-tauri && cargo test
```

HEIC/HEIF is currently supported only on macOS (via the system tool `sips`).

### Publishing a new version

1. Bump the version in `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `package.json`.
2. Commit and push a matching tag, e.g. `git tag v0.2.0 && git push origin v0.2.0`.
3. The workflow `.github/workflows/release.yml` builds for macOS, Windows and Linux (takes about 15–20 minutes)
   and creates a draft release with all files.
4. Under *Releases*, review the draft, add release notes and click *Publish release*.

The workflow can also be started without a tag under *Actions → Release → Run workflow*; the tag is then derived
from the version in `tauri.conf.json`.

## Usage

- **⌘O**: open a folder (the last opened folder is restored on startup)
- Arrow keys: move the selection in the grid, **Enter** or double-click opens the image
- In the editor: **← / →** page through images, **Esc** back to the overview, **C** toggle between correction and original
- **⌘S**: save the corrected image (copy with `_corr` or overwrite the original). After overwriting, the editor
  shows the new file without an active correction. When paging with unsaved changes, you can save directly.
- Double-click a slider to reset it to its default value
