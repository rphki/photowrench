#!/usr/bin/env bash
# The selector runs one check at a time so fast hooks cannot certify unrun tests.
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-all}" in
  types) npm run --silent check ;;
  viewer) node --test scripts/viewer-zoom.test.mjs ;;
  native-fmt) cargo fmt -p photowrench -p photowrench-core --check ;;
  native-lint) cargo clippy --quiet --all-targets -- -D warnings ;;
  native-test) cargo test --quiet ;;
  wasm-fmt) cargo fmt -p photowrench-wasm --check ;;
  wasm-lint) cargo clippy --quiet -p photowrench-wasm --target wasm32-unknown-unknown -- -D warnings ;;
  workflow) npm run --silent test:workflow ;;
  cargo-deny) cargo deny check ;;
  npm-audit) npm audit ;;
  all) exec node scripts/local-checks.mjs all ;;
  *) echo "Unknown check: $1" >&2; exit 64 ;;
esac
