# Third-party licenses added by hand

`scripts/licenses.mjs` builds the list of third-party licenses that ships with the app. It finds Rust
crates with `cargo-about` and npm packages from the modules in the bundle. This folder holds what
these tools cannot see:

- `extras.json`
  - `components`: programs, libraries and models that ship with the app but are no crate or npm
    package. `apps` says where: `desktop`, `web` or both. `tied` names the package that brings the
    component; the build prints a reminder when its version changes.
  - `overrides`: copyright or license text of packages that ship without one, taken from their
    repositories. The key is the package name.
- `gst-plugin-tauri.json`: the crates inside the GStreamer plugin that Tauri adds to the Linux package,
  collected with `node scripts/licenses.mjs --crate <plugin checkout>`.
- `texts/`: the license texts for `extras.json`, and `Apache-2.0.txt`, the standard text for npm packages
  that ship without one. The root `LICENSE` names the owner of PhotoWrench, so never use it for others.

Every license has to be in the `accepted` list of [`about.toml`](../about.toml), or the build stops.
Add a component here when the app starts to ship a program, C or C++ library, font or model.
