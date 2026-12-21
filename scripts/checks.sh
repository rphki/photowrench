#!/usr/bin/env bash
# Runs the project's checks. Shared by the git hooks, the Claude Code Stop hook and `npm run check:all`.
#
# Usage: scripts/checks.sh <group>...
#   frontend   npm run check (svelte-check, TypeScript)
#   rust-lint  cargo fmt --check and cargo clippy with warnings as errors (desktop app, core,
#              and the WebAssembly crate when the wasm32 target is installed)
#   rust-test  cargo test (desktop app and core)
#   all        all of the above
set -euo pipefail

cd "$(dirname "$0")/.."

run_frontend() {
  echo "==> npm run check"
  npm run --silent check
  node --test scripts/viewer-zoom.test.mjs
}

run_rust_lint() {
  echo "==> cargo fmt --check"
  cargo fmt --all --check || {
    echo "Formatting differs. Run: cargo fmt --all" >&2
    return 1
  }
  echo "==> cargo clippy"
  cargo clippy --quiet --all-targets -- -D warnings
  if rustup target list --installed 2>/dev/null | grep -q '^wasm32-unknown-unknown$'; then
    echo "==> cargo clippy (wasm32)"
    cargo clippy --quiet -p photowrench-wasm --target wasm32-unknown-unknown -- -D warnings
  else
    echo "(skipping the wasm32 clippy run: rustup target add wasm32-unknown-unknown)"
  fi
}

run_rust_test() {
  echo "==> cargo test"
  cargo test --quiet
}

[ $# -gt 0 ] || set -- all

for group in "$@"; do
  case "$group" in
    frontend) run_frontend ;;
    rust-lint) run_rust_lint ;;
    rust-test) run_rust_test ;;
    all) run_frontend; run_rust_lint; run_rust_test ;;
    *) echo "Unknown check group: $group" >&2; exit 64 ;;
  esac
done
