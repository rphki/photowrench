#!/usr/bin/env bash
# Keep the separate task reminder independent of local verification.
set -uo pipefail
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 2
input=$(cat)
if ! output=$(node scripts/local-checks.mjs stop 2>&1); then
  echo "Local checks failed. Review the error before finishing." >&2
  echo "$output" | tail -n 60 >&2
  # Send Claude back to work only once, otherwise an unsolvable failure loops.
  if [[ $input =~ \"stop_hook_active\"[[:space:]]*:[[:space:]]*true ]]; then exit 0; fi
  echo "If the change is unfinished on purpose or not yours, say so and stop." >&2
  exit 2
fi
echo "$output" | tail -n 2 >&2
