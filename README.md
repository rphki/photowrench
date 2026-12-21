# PhotoWrench

Correct photos taken with your phone. A desktop app built with Tauri 2 (Rust backend, SvelteKit frontend),
also available as a web app: **https://rphki.github.io/photowrench/** (runs in the browser, photos stay on
your device; can be installed to the home screen).

Documentation:

- [SPEC.md](SPEC.md): what the app does (features, shortcuts, save behaviour, limitations)
- [ARCHITECTURE.md](ARCHITECTURE.md): how the code is structured
- [AGENTS.md](AGENTS.md): entry point for coding agents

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
npm install            # also enables the git hooks in .githooks/
npm run tauri dev      # run the app in development mode
npm run check          # type-check the frontend
npm run check:changes  # select local checks and reuse matching results
npm run check:all      # force the full local suite, including workflow tests
```

Web app (needs `rustup target add wasm32-unknown-unknown` and
`cargo install wasm-bindgen-cli --version 0.2.130 --locked`, the version of `wasm-bindgen` in `crates/wasm/Cargo.toml`):

```bash
npm run build:wasm     # WebAssembly core into src/lib/wasm/ (again after changing crates/core)
npm run dev:web        # web app in development mode on http://localhost:1430
npm run build:web      # production build into build-web/ (set BASE_PATH=/photowrench for a sub path)
```

GitHub Pages updates when you publish a verified release or explicitly request a web deployment.
Use **Actions → Deploy web → Run workflow** on `main`. Leave the version blank for the current
main revision, or enter a verified published tag for a retry or rollback.

The [local verification rules](WORKFLOW.md#local-verification) apply across review,
commit, push and submission. A documentation-only branch needs no application checks.
Commit runs fast checks and push requires all selected tests. Both reuse matching
local results. Force a refresh with `npm run check:all`.
Ordinary PRs, pushes and merges start no GitHub jobs.
Request [platform checks](WORKFLOW.md#optional-platform-checks) with
`npm run task:verify -- windows linux` or **Actions → Platform Checks → Run workflow**.

### Contributing a change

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
3. Wait for **Release** to verify the frontend, all three desktop platforms and Web.
   Both entry points always run the full suite. Check the SHA and all five installers
   in the completed draft. Never publish a draft marked INCOMPLETE.
4. Under **Releases**, edit the notes and **keep the hidden photowrench comment**.
   It identifies the verified site. Click **Publish release** when ready.
5. Check the separate **Deploy web** run on `main` for the deployed SHA and URL.
   Publication selects the release revision even if main has advanced. Preparing a
   draft leaves the live site unchanged.

See [release verification and recovery](WORKFLOW.md#release-verification-and-pages)
for missing evidence, interrupted uploads, independent web deployments and rollback.

## Usage

Open a folder with **⌘O**, double-click an image to edit it, save with **⌘S**.
All shortcuts and features are described in [SPEC.md](SPEC.md).

## License

The source code is licensed under [Apache-2.0](LICENSE).

The application icon in [`src-tauri/icons/`](src-tauri/icons/) (and its copies `static/favicon.png` and `static/pwa/`) is excluded: Copyright 2026 Raphael Kirchner, all rights reserved (see [its license](src-tauri/icons/LICENSE) and [NOTICE](NOTICE)). Forks and redistributed builds must use their own icon, for example via `npx tauri icon path/to/your-icon.svg -o src-tauri/icons`.

## Trademarks

PhotoWrench is an independent project and is not affiliated with, endorsed or sponsored by DxO, Adobe, Google, Apple or Microsoft. Product names mentioned in this repository are trademarks of their owners (see [NOTICE](NOTICE)).
