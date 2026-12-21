#!/usr/bin/env bash
# Keep the separate task reminder independent of local verification.
set -uo pipefail
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 2
if ! output=$(node scripts/local-checks.mjs stop 2>&1); then
  echo "Local checks failed. Review the error before finishing." >&2
  echo "$output" | tail -n 60 >&2
  exit 2
fi
echo "$output" | tail -n 2 >&2
