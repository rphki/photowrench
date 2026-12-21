#!/bin/bash
# Stop hook: before Claude ends its turn, runs the checks for each part of the code that changed
# since its last passing run: the frontend type check, and rustfmt, clippy and cargo test for the
# backend. Exit code 2 sends Claude back to fix the errors.
set -uo pipefail

cd "${CLAUDE_PROJECT_DIR:-.}"

# Hash of the given paths (tracked and untracked, not ignored) to skip checks when nothing changed.
fingerprint() {
  git ls-files -co --exclude-standard -- "$@" | sort | xargs -r sha256sum 2>/dev/null | sha256sum
}

# run_if_changed <stamp file> <check groups> -- <paths>
failed=0
run_if_changed() {
  local stamp=$1 groups=$2
  shift 3
  local current
  current=$(fingerprint "$@")
  [ -f "$stamp" ] && [ "$(cat "$stamp")" = "$current" ] && return 0

  local output
  # shellcheck disable=SC2086
  if output=$(scripts/checks.sh $groups 2>&1); then
    mkdir -p "$(dirname "$stamp")"
    echo "$current" > "$stamp"
  else
    echo "Checks failed ($groups). Fix these errors before finishing:" >&2
    echo "$output" | tail -n 60 >&2
    failed=1
  fi
}

# Without installed packages the frontend check cannot run; don't block on that.
if [ -d node_modules ]; then
  run_if_changed node_modules/.stop-check.sha256 frontend -- \
    src static package.json package-lock.json tsconfig.json vite.config.js
fi

if command -v cargo >/dev/null; then
  run_if_changed target/.stop-check.sha256 "rust-lint rust-test" -- \
    src-tauri crates Cargo.toml Cargo.lock src/lib/i18n
fi

[ $failed -eq 0 ] || exit 2
exit 0
