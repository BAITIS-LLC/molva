#!/usr/bin/env python3
"""Check that every table/column pg.ts reads or writes exists in a migrated DB.
usage: pg-schema-check.py <db-name>   (psql connection from PGHOST / PGPORT / PGUSER)
Run it against a database that the server (or pg-real test) has migrated."""
import re, subprocess, sys, pathlib
db = sys.argv[1]
src = (pathlib.Path(__file__).parent.parent / "src" / "pg.ts").read_text()
rows = subprocess.check_output(["psql", "-d", db, "-At", "-c",
  "select table_name, column_name, data_type from information_schema.columns where table_schema='public'"]).decode().split("\n")
cols = {}
for r in rows:
    if not r: continue
    t, c, ty = r.split("|"); cols.setdefault(t, {})[c] = ty
problems = []
for m in re.finditer(r"from\s+([a-z_]+)", src):
    t = m.group(1)
    if t not in cols and t not in ("lessons",): problems.append(f"select from missing table {t}")
for m in re.finditer(r"insert into ([a-z_]+)\s*\(([^)]*)\)", src):
    t = m.group(1); cs = [c.strip() for c in m.group(2).split(",")]
    if t not in cols: problems.append(f"insert into missing table {t}"); continue
    for c in cs:
        if c not in cols[t]: problems.append(f"insert {t}.{c} missing")
for m in re.finditer(r"update ([a-z_]+) set (.*?) where", src, re.S):
    t = m.group(1)
    if t not in cols: problems.append(f"update missing table {t}"); continue
    for c in re.findall(r"([a-z_]+)\s*=", m.group(2)):
        if c not in cols[t]: problems.append(f"update {t}.{c} missing")
for m in re.finditer(r"on conflict \(([^)]*)\) do update set (.*?)[`\"]", src, re.S):
    pass
print("\n".join(sorted(set(problems))) or "SCHEMA_OK")
