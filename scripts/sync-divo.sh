#!/usr/bin/env bash
# sync-divo.sh — fetch the DIVO core into vendor/divo at the pinned SHA.
#
# The core is a DEPENDENCY, never a copy we edit: vendor/divo is a read-only
# checkout of stanlauck/divo @ branch `base`, pinned to vendor/DIVO-SHA.
# Update the pin: edit vendor/DIVO-SHA (new SHA on base), run this script.
#
# Usage:
#   scripts/sync-divo.sh            # clone or checkout the pinned SHA
#   scripts/sync-divo.sh --verify   # exit non-zero if vendor/divo is missing
#                                   # or not at the pinned SHA (CI drift check)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SHA_FILE="$ROOT/vendor/DIVO-SHA"
DIR="$ROOT/vendor/divo"
REPO_URL="${DIVO_REPO_URL:-https://github.com/stanlauck/divo.git}"

SHA="$(tr -d '[:space:]' < "$SHA_FILE")"
[ -n "$SHA" ] || { echo "vendor/DIVO-SHA is empty" >&2; exit 64; }

pinned() {
  [ -d "$DIR/.git" ] && [ "$(git -C "$DIR" rev-parse HEAD)" = "$SHA" ]
}

if [ "${1:-}" = "--verify" ]; then
  if pinned; then
    echo "OK: vendor/divo @ $SHA"
    exit 0
  fi
  echo "DRIFT: vendor/divo missing or not at pinned SHA $SHA" >&2
  exit 1
fi

if [ ! -d "$DIR/.git" ]; then
  rm -rf "$DIR"
  git clone --filter=blob:none --branch base --single-branch "$REPO_URL" "$DIR"
fi

git -C "$DIR" fetch --depth 1 origin "$SHA"
git -C "$DIR" checkout -q "$SHA"
echo "synced: vendor/divo @ $SHA"
