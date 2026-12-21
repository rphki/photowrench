#!/bin/bash
# Installs what `npm run check` and `cargo test` need in Claude Code cloud sessions.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}"

# System libraries that the Tauri crates link against (needed by `cargo test` on Linux)
missing=()
for pkg in libwebkit2gtk-4.1-dev libgtk-3-dev; do
  dpkg -s "$pkg" >/dev/null 2>&1 || missing+=("$pkg")
done
if [ ${#missing[@]} -gt 0 ]; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq "${missing[@]}" >/dev/null
fi

# npm packages, only when package.json, the lockfile or this script changed
hashes=node_modules/.session-start.sha256
if ! sha256sum --check --status "$hashes" 2>/dev/null; then
  rm -f "$hashes"
  # npm ci, not npm install: the older npm here would rewrite package-lock.json
  npm ci --no-audit --no-fund >&2
  sha256sum .claude/hooks/session-start.sh package.json package-lock.json > "$hashes" || rm -f "$hashes"
fi

# Rust crates, only when Cargo.toml, Cargo.lock or this script changed
cargo_hashes=target/.session-start.sha256
if ! sha256sum --check --status "$cargo_hashes" 2>/dev/null; then
  rm -f "$cargo_hashes"
  rustup target add wasm32-unknown-unknown >/dev/null 2>&1 || true
  cargo fetch --quiet
  mkdir -p target
  sha256sum .claude/hooks/session-start.sh Cargo.toml Cargo.lock src-tauri/Cargo.toml crates/*/Cargo.toml > "$cargo_hashes" || rm -f "$cargo_hashes"
fi
