#!/bin/sh
# OPS-2 restore: load a backup archive into a FRESH database.
# Destructive — --clean drops existing objects first. If a matching
# <archive>.media.tar exists and MEDIA_DIR is set, lesson videos are restored too.
# Usage: DATABASE_URL=postgres://... [MEDIA_DIR=/data/media] deploy/restore.sh backups/saitory-us-<ts>.dump
set -eu
: "${DATABASE_URL:?set DATABASE_URL}"
F=${1:?"usage: restore.sh <archive.dump>"}
[ -f "$F" ] || { echo "no such file: $F"; exit 1; }
M="${F%.dump}.media.tar"
if [ -f "$M" ] && [ -n "${MEDIA_DIR:-}" ]; then
  tar -tf "$M" >/dev/null
fi
pg_restore --clean --if-exists --no-owner --no-acl -d "$DATABASE_URL" "$F"
echo "restored: $F"
if [ -f "$M" ]; then
  if [ -n "${MEDIA_DIR:-}" ]; then
    mkdir -p "$MEDIA_DIR"
    tar -C "$MEDIA_DIR" -xf "$M"
    echo "media restored: $M → $MEDIA_DIR"
  else
    echo "WARNING: $M found but MEDIA_DIR not set — lesson videos NOT restored" >&2
  fi
elif [ -n "${MEDIA_DIR:-}" ]; then
  echo "WARNING: MEDIA_DIR=$MEDIA_DIR is set but $M not found — lesson videos NOT restored" >&2
fi
