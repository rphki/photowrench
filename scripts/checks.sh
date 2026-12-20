#!/usr/bin/env bash
# Runs the project's checks. Shared by the git hooks, the Claude Code Stop hook and `npm run check:all`.
#
# Usage: scripts/checks.sh <group>...
#   frontend   npm run check (svelte-check, TypeScript)
#   rust-lint  cargo fmt --check and cargo clippy with warnings as errors
#   rust-test  cargo test
#   all        all of the above
set -euo pipefail

cd "$(dirname "$0")/.."

run_frontend() {
  echo "==> npm run check"
  npm run --silent check
}

run_rust_lint() {
  echo "==> cargo fmt --check"
  (cd src-tauri && cargo fmt --check) || {
    echo "Formatting differs. Run: cd src-tauri && cargo fmt" >&2
    return 1
  }
  echo "==> cargo clippy"
  (cd src-tauri && cargo clippy --quiet --all-targets -- -D warnings)
}

run_rust_test() {
  echo "==> cargo test"
  (cd src-tauri && cargo test --quiet)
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
