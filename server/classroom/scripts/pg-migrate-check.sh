#!/bin/bash
# Apply every migration, in order, to a FRESH database with ON_ERROR_STOP.
# usage: PGHOST=/tmp PGPORT=55432 PGUSER=postgres scripts/pg-migrate-check.sh <throwaway-db>
# ⚠ drops and re-creates <throwaway-db>.
set -u
D=${1:?db name}
cd "$(dirname "$0")/../migrations"
psql -d postgres -q -c "drop database if exists $D" -c "create database $D" >/dev/null || exit 1
for f in $(ls *.sql | sort); do
  if ! out=$(psql -d "$D" -v ON_ERROR_STOP=1 -q -f "$f" 2>&1); then echo "FAIL $f"; echo "$out" | head -6; exit 1; fi
done
echo ALL_OK
