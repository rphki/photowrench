# PhotoWrench

PhotoWrench fixes two kinds of distortion in phone photos that the standard photo apps on
your phone usually offer no tool for:

- **People at the edge of the picture look too wide.** Wide-angle lenses stretch whatever is near
  the edge, so the people on the outside of a group photo get broad faces and bodies.
  *Edge Stretch Correction* gives them their natural proportions back.
- **Faces in selfies look bloated.** At arm's length, the camera is so close that the middle of the
  face bulges towards it and the nose looks too big. *Center Bloat Correction* finds the faces and
  flattens them, as if the photo had been taken from further away.

**[Open the web app](https://photowrench.rphki.com/)**: nothing to install, free, and your photos
never leave your device.

| Before | After *Edge Stretch Correction* |
| --- | --- |
| [![The web app with a drawn group photo: the people at the left and right edges are far too wide](docs/screenshots/edge-stretch-before.webp)](docs/screenshots/edge-stretch-before.webp) | [![The same picture with Correct edges switched on: the people at the edges have natural proportions](docs/screenshots/edge-stretch-after.webp)](docs/screenshots/edge-stretch-after.webp) |

## Web app or desktop app?

**The web app is the right choice for most people.** It runs in the browser on your phone or computer:

1. Open <https://photowrench.rphki.com/> and pick one or more photos.
2. Turn on the correction you need and adjust it with the sliders. You can compare with the original
   at any time.
3. Save, share or download the corrected photo.

You can also add it to your home screen. It then works offline, and on Android it appears in the
share menu.

**The desktop app is for working through many photos.** It opens a whole folder, so you can go from
photo to photo, correct the ones that need it and save each as a copy or over the original. It has the
same two corrections as the web app and runs on macOS, Windows and Linux.
See [Download and installation](#download-and-installation).

## Also a fast, lightweight photo browser

The desktop app is a full photo browser too, even if you never correct a picture. It is built for the
Mac first, for everyone who misses a small, quick image browser there: point it at a folder and look at
your photos, with no library and no import.

[![Folder view of the desktop app: folder tree on the left, sample photos as thumbnails, preview on the right](docs/screenshots/folder-view.webp)](docs/screenshots/folder-view.webp)

- Browse folders as thumbnails in any size, next to a large preview with camera and exposure details.
- View photos in fullscreen, zoom from the whole picture down to single pixels, and page with the
  arrow keys.
- Open a photo straight from Finder, Explorer or your Linux file manager with *Open with*, and page
  through the rest of its folder.
- Sort by name or date, rename photos and move them to the trash.
- Mark the good ones with **M** and move them into a subfolder in one step.
- Drag photos into your own order and rename them, so that Finder and Explorer show the same order.
- Jump between folders with the folder tree.
- Do almost everything from the keyboard: **⌘O** opens a folder, **Space** shows a photo in
  fullscreen, **Enter** opens it for editing, **F2** renames it and **⌘S** saves (**Ctrl** instead of **⌘** on Windows and Linux).

[SPEC.md](SPEC.md) describes all features, settings and shortcuts.

## Download and installation

Download the desktop app from the
[latest release](https://github.com/rphki/photowrench/releases/latest) and pick the file for your system:

| System | File |
| --- | --- |
| macOS (Apple Silicon and Intel) | `PhotoWrench_<version>_universal.dmg` |
| Windows | `PhotoWrench_<version>_x64-setup.exe` |
| Linux (Debian, Ubuntu and relatives) | `PhotoWrench_<version>_amd64.deb` |

Each release also contains the installers under fixed names, so these links always download the
latest version: [Mac](https://github.com/rphki/photowrench/releases/latest/download/PhotoWrench-mac.dmg),
[Windows](https://github.com/rphki/photowrench/releases/latest/download/PhotoWrench-windows-setup.exe),
[Linux](https://github.com/rphki/photowrench/releases/latest/download/PhotoWrench-linux.deb).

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

Install the package: `sudo apt install ./PhotoWrench_*_amd64.deb`.

**Note:** HEIC/HEIF images (the iPhone's default format) can currently only be opened and saved on macOS.
On Windows and Linux, JPEG, PNG, TIFF, WebP, GIF and BMP are supported. In the web app, HEIC opens only
in Safari and is saved as JPEG.

## Development

PhotoWrench is built with Tauri 2: a Rust core shared by the desktop and web app, with a SvelteKit
frontend. [ARCHITECTURE.md](ARCHITECTURE.md) explains how the code is structured, and
[AGENTS.md](AGENTS.md) is the entry point for coding agents.

Requirements: Rust (stable), Node.js 20+. Builds of the app also need
`cargo install cargo-about --locked --features cli`, for the [list of third-party licenses](third-party/README.md).

```bash
npm install            # also enables the git hooks in .githooks/
npm run tauri dev      # run the app in development mode
npm run tauri build    # build the app and its installers for your system
npm run check          # type-check the frontend
npm run check:changes  # select local checks and reuse matching results
npm run check:all      # force the full local suite, including workflow tests
```

Web app (needs `rustup target add wasm32-unknown-unknown` and
`cargo install wasm-bindgen-cli --version 0.2.130 --locked`, the version of `wasm-bindgen` in `crates/wasm/Cargo.toml`):

```bash
npm run build:wasm     # WebAssembly core into src/lib/wasm/ (again after changing crates/core)
npm run dev:web        # web app in development mode on http://localhost:1430
npm run build:web      # production build into build-web/, runs at any address
```

GitHub Pages updates when you publish a verified release or explicitly request a web deployment.
Use **Actions → Deploy web → Run workflow** on `main`. Leave the version blank for the current
main revision, or enter a verified published tag for a retry or rollback.

The [local verification rules](WORKFLOW.md#local-verification) apply across review,
commit, push and submission. A documentation-only branch needs no application checks.
Commit runs fast checks and push requires all selected tests. Both reuse matching
local results. Force a refresh with `npm run check:all`.
Ordinary PRs, pushes and merges start no GitHub jobs. Only Dependabot PRs are checked there.
[Dependency audits and CodeQL](WORKFLOW.md#dependency-checks-and-codeql) run weekly and in every release.
Request [platform checks](WORKFLOW.md#optional-platform-checks) with
`npm run task:verify -- windows linux` or **Actions → Platform Checks → Run workflow**.

### Making a change (maintainers)

Use one checkout with one writer at a time. Install Git and GitHub CLI, authenticate with
`gh auth login`, and run `npm ci`. Choose a free [change spec](change-specs/README.md) ID.
Start with `npm run task:start -- PW-1234-example` and write the spec before implementing.
Review the diff, stage only the intended files and use `npm run task:submit` with the reviewed
commit, verification notes and exact paths. The default task ends with a verified PR link.
See the [development workflow](WORKFLOW.md) for a complete example, agent setup and recovery.

`main` is protected. Submit changes through a PR and resolve review conversations
before merging. Local checks remain required by the development workflow. Remote tests
are optional for ordinary PRs.

### Publishing a new version

1. Set the same version in `src-tauri/tauri.conf.json`, the workspace `Cargo.toml` and
   `package.json`. Refresh lockfiles as needed and merge the version change through a PR.
2. On the intended commit, push a matching tag, for example
   `git tag v0.2.0 && git push origin v0.2.0`. Alternatively select the reviewed branch
   under **Actions → Release → Run workflow**. The manual path derives the tag from the version.
3. Wait for **Release** to verify the frontend, all three desktop platforms, Web and the dependencies.
   Both entry points always run the full suite. Check the SHA and all three installers
   in the completed draft, each also under its fixed name without the version. Never publish a draft marked INCOMPLETE.
4. Check **Security → Code scanning** for open CodeQL findings. The release does not stop on them.
5. Under **Releases**, edit the notes and **keep the hidden photowrench comment**.
   It identifies the verified site. Click **Publish release** when ready.
6. Check the separate **Deploy web** run on `main` for the deployed SHA and URL.
   Publication selects the release revision even if main has advanced. Preparing a
   draft leaves the live site unchanged.

See [release verification and recovery](WORKFLOW.md#release-verification-and-pages)
for missing evidence, interrupted uploads, independent web deployments and rollback.

## Contributing

Bug reports and ideas are welcome as [issues](https://github.com/rphki/photowrench/issues). Pull requests
are not accepted, but you are free to fork the project. See [CONTRIBUTING.md](CONTRIBUTING.md).

Please report vulnerabilities privately, see [SECURITY.md](SECURITY.md).

## Author

PhotoWrench is made by Raphael Kirchner.

- Built with AI agents. I show how in my workshops: [rphki.com](https://rphki.com)
- Consulting for software and AI projects: [customwebcode.com](https://customwebcode.com)

## License

The source code is licensed under [Apache-2.0](LICENSE).

The application icon in [`src-tauri/icons/`](src-tauri/icons/) (and its copies `static/favicon.png` and `static/pwa/`) is excluded: Copyright 2026 Raphael Kirchner, all rights reserved (see [its license](src-tauri/icons/LICENSE) and [NOTICE](NOTICE)). Forks and redistributed builds must use their own icon, for example via `npx tauri icon path/to/your-icon.svg -o src-tauri/icons`.

The photo in [`src/lib/photo/`](src/lib/photo/) is excluded as well: Copyright 2026 Johanna Soll, all rights reserved (see [its license](src/lib/photo/LICENSE)). Forks and redistributed builds must remove it.

The licenses of the libraries in the app are listed under *About PhotoWrench → open source software*.

## Trademarks

PhotoWrench is an independent project and is not affiliated with, endorsed or sponsored by DxO, Adobe, Google, Apple or Microsoft. Product names mentioned in this repository are trademarks of their owners (see [NOTICE](NOTICE)).
