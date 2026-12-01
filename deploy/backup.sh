#!/bin/sh
# OPS-2 backup: pg_dump custom-format archive of the classroom database
# + (V-9d) the lesson-video directory MEDIA_DIR as a tar next to it — the DB
# only stores file names, so a dump without the videos restores dead links.
# Usage: REGION=us DATABASE_URL=postgres://... [MEDIA_DIR=/data/media] deploy/backup.sh [outdir]
set -eu
OUT=${1:-./backups}
: "${DATABASE_URL:?set DATABASE_URL}"
: "${REGION:?set REGION — backups are tagged per regional instance}"
mkdir -p "$OUT"
TS=$(date -u +%Y%m%dT%H%M%SZ)
F="$OUT/saitory-$REGION-$TS.dump"
pg_dump --format=custom --no-owner --no-acl -d "$DATABASE_URL" -f "$F.tmp"
mv "$F.tmp" "$F"
echo "backup written: $F ($(du -h "$F" | cut -f1))"
if [ -n "${MEDIA_DIR:-}" ]; then
  if [ -d "$MEDIA_DIR" ]; then
    M="$OUT/saitory-$REGION-$TS.media.tar"
    # unfinished uploads (.up-*) are skipped; videos are already compressed — plain tar
    tar -C "$MEDIA_DIR" --exclude='.up-*' -cf "$M.tmp" .
    mv "$M.tmp" "$M"
    echo "media written: $M ($(du -h "$M" | cut -f1))"
  else
    echo "WARNING: MEDIA_DIR=$MEDIA_DIR does not exist — lesson videos NOT backed up" >&2
  fi
else
  echo "note: MEDIA_DIR not set — lesson videos not included (server default is a temp dir)" >&2
fi
