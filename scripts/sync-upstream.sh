#!/usr/bin/env bash
# Local helper to sync this fork with upstream aprilfridae/fridae, rebuild UI if esbuild is present, and push.
set -euo pipefail
cd "$(dirname "$0")/.."

git remote get-url upstream >/dev/null 2>&1 || git remote add upstream https://github.com/aprilfridae/fridae.git
git fetch upstream main

BEHIND=$(git rev-list --count HEAD..upstream/main)
if [ "$BEHIND" = "0" ]; then
  echo "Already up to date with aprilfridae/fridae (main)."
  exit 0
fi

echo "Merging $BEHIND commit(s) from upstream/main..."
git merge --no-edit upstream/main

if command -v esbuild >/dev/null 2>&1; then
  python3 ui/build.py
  if ! git diff --quiet ui/; then
    git add ui/
    git commit -m "Rebuild UI bundle after upstream sync"
  fi
fi

git push origin main
echo "Synced and pushed to origin/main."
