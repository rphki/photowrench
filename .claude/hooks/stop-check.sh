#!/bin/bash
# Stop hook: runs the frontend type check before Claude ends its turn, but only when frontend
# files changed since the last passing check. Exit code 2 sends Claude back to fix the errors.
set -uo pipefail

cd "${CLAUDE_PROJECT_DIR:-.}"

# Without installed packages the check cannot run; don't block on that.
[ -d node_modules ] || exit 0

stamp=node_modules/.stop-check.sha256
current=$(git ls-files -co --exclude-standard -- src package.json package-lock.json \
  tsconfig.json svelte.config.js vite.config.js | sort | xargs -r sha256sum 2>/dev/null | sha256sum)

[ -f "$stamp" ] && [ "$(cat "$stamp")" = "$current" ] && exit 0

if output=$(npm run --silent check 2>&1); then
  echo "$current" > "$stamp"
  exit 0
fi

echo "npm run check failed. Fix these errors before finishing:" >&2
echo "$output" | tail -n 60 >&2
exit 2
