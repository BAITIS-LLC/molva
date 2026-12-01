# OPS · Classroom server on Postgres

The classroom server (`server/classroom`) keeps everything in in-memory stores.
When `DATABASE_URL` is set, it also does three things:

- migrates the database;
- hydrates the stores from it;
- writes every change back to it (write-through).

Without `DATABASE_URL` it runs in memory only, and everything is lost on restart.

## 1. Set up from scratch

You need Postgres 15 or newer; PG16 is tested. The `citext` extension ships with the standard contrib package.

```bash
createdb saitory                       # an empty database; the server creates the tables itself
cd server/classroom
DATABASE_URL=postgres://user@host:5432/saitory REGION=in PORT=8787 npx tsx src/main.ts
# → postgres: 59 migrations applied, stores hydrated, write-through on
# → classroom api on :8787 (postgres)
```

- **Unix socket:** for a local cluster on a socket, use `postgres://postgres@localhost:55432/saitory?host=/tmp`.
- **Database user:** it needs to create tables and indexes in schema `public`. `0000_extensions.sql` also runs `create extension if not exists citext`, which needs owner or superuser rights. On a managed database, enable `citext` beforehand.
- **`REGION`:** required in production (`NODE_ENV=production`). Regions are seeded by migration `0001` (`eu us asia in mena ru latam sea`), because `users.region_code` references them.
- **`MEDIA_DIR`:** lesson videos live on disk under this path; the database only stores their metadata (`lesson_media`). It must be a persistent volume, because the default is the system temp directory. Back it up together with the database.
- **`MEDIA_SECRET`:** without it the signing key is random per process, and video URLs issued before a restart stop working. That is harmless, since `/play` hands out fresh ones, but set it when running several instances.
- **First `platform_admin`:** there is no HTTP route that creates one. Seed it once in SQL:
  ```sql
  insert into roles (user_id, kind, scope) values ('<user uuid>', 'platform_admin', '{}');
  ```
  Restart the server afterwards, because roles are read when the server hydrates.

## 2. What `migrate()` does

`src/pg.ts → migrate(pool, migrationsDir)`, called on every boot:

1. It runs `create table if not exists schema_migrations (name text primary key, applied_at timestamptz)`.
2. It takes the `*.sql` files in `migrations/`, sorted by name, and skips any that are already listed in `schema_migrations`.
3. It applies each remaining file in its own transaction on one pool client: `begin` → file → `insert into schema_migrations` → `commit`. On an error it rolls back and boot fails with `migration <file> failed: …`. Nothing from that file is half-applied, and the next boot retries it.
4. A restart applies nothing (`0 migrations applied`). Never edit a migration that is already applied anywhere; add a new numbered file instead.

After migrating, `hydrate()` reads every table into the stores, and `wireWriteThrough()` wraps the stores so that each change is queued to the `PgWriter`.

- **Write order:** the queue is a strict sequence, so writes reach the database in the order they happened.
- **Failed writes:** they are logged (`pg write failed: …`) and counted. They do not crash requests.
- **Shutdown:** on `SIGTERM` or `SIGINT` the server stops accepting requests, waits for the queue to drain, then closes the pool. Use a normal stop (`kill -TERM`, `docker stop`), not `kill -9`, or the last writes are lost.

All wiring lives in `src/boot.ts`: `makeStores()`, `attachPg()` and `apiFor()`. Both `main.ts` and the integration test use it.

### One instance per database

The stores are the source of truth while the process runs, and the database is their durable copy. Two server processes on the same database would not see each other's changes until a restart. Run **one** classroom instance per database. Restarting it one after another, or failing over, is fine.

## 3. Checks and tests

| What | Command |
|---|---|
| Unit tests for the SQL wiring (fake driver) | `npx vitest run test/pg.test.ts` |
| All migrations apply on a **fresh** database (drops and re-creates it) | `PGHOST=/tmp PGPORT=55432 PGUSER=postgres scripts/pg-migrate-check.sh saitory_mig` |
| Every table and column `pg.ts` reads or writes exists | `PGHOST=… scripts/pg-schema-check.py <migrated-db>` → `SCHEMA_OK` |
| **Real database end to end** | see below |

### pg-real (integration, real Postgres)

```bash
createdb saitory_pg_test      # a throw-away database: the test WIPES schema public
cd server/classroom
PG_TEST_URL="postgres://postgres@localhost:55432/saitory_pg_test?host=/tmp" npx vitest run test/pg-real.test.ts
```

`date` columns are read back as `YYYY-MM-DD` text (`installPgTypeParsers`), so a due day does not shift in time zones east of UTC. CI runs the same file with `TZ=Asia/Kolkata` (`.github/workflows/pg-real.yml`) and blocks merge when it fails.

Without `PG_TEST_URL` the test is skipped, so the normal `npx vitest run` stays database-free. With it, the test does the following:

1. It boots exactly like `main.ts`: `attachPg` (migrate → hydrate → write-through), then `apiFor`, on a random port. It checks that every migration was applied once.
2. It drives a school day over HTTP:
   - admin, school, quiet-hours policy, teacher;
   - course → publish (3 lessons) → sections → gate → exam;
   - a package signed with a test Ed25519 key, carrying moments; a lesson video upload;
   - class, roster, consents, activation, enrolment;
   - moments → progress;
   - gate submission + review, exam attempt;
   - team, room phrase, raid (role, question, hit);
   - homework from the course and the teacher's own task (submit → accept);
   - `/me/hero/gear` and a loadout change.
3. It drains the `PgWriter` and requires **zero** pg write errors.
4. It snapshots 18 API views, stops the server and closes the pool.
5. It boots a **second** instance on the same database and checks:
   - migrate applied nothing;
   - old tokens still work;
   - all 18 views are deep-equal to the snapshot;
   - the video still streams;
   - new writes still succeed.

Everything uses synthetic data only.

## 4. Fixed while making this real (2026-10)

The Postgres mode had never run against a real database before. These problems were found and fixed in place:

- `citext` was used without `create extension` → new `0000_extensions.sql`.
- `roles`: the primary key used an expression, which Postgres does not allow → replaced by a unique expression index. The insert now uses `on conflict … do nothing`, and the kind check now allows `platform_admin` (0001, 0008).
- `regions` was never seeded, so every user insert hit a foreign-key error → seeded in 0001.
- Foreign keys declared as `text` pointed at `uuid` keys in 0017/0019/0020/0021/0027/0033/0038 → changed to `uuid`.
- The RPG `quests` table (0039) collided with the C-6 gamify `quests` table; `if not exists` silently skipped it → renamed `lesson_quests`.
- Publishing never created a `course_versions` row, so every lesson insert failed → v1 is now created on publish.
- `lesson_packages`: `manifest_sha256` was always null (NOT NULL violation), and `manifest` and `key_id` were never stored → now written and hydrated.
- Hydrate used `Date.parse(Date)`, which silently dropped milliseconds from every timestamp → `ms()` helper.
- `streakOf()` returned the raw object instead of the observed wrapper, so streak changes were never written → it re-reads after `set`.
- `migrate()` had no ledger and re-ran every file on every boot → `schema_migrations` + one transaction per file.
- There was no drain on shutdown → `SIGTERM`/`SIGINT` handler.
- Lesson metadata (`summary`, `gate_task`, `criteria`) on `lessons` → added in `0059_lesson_summary_gate.sql`, hydrated into `CourseLesson` and written through on `POST /courses/:id/publish`, `PUT /courses/:courseId/lessons/:lessonId`, and course import.
