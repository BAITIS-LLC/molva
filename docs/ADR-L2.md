# ADR-L2 — Classroom data model, roles, and regional storage (C-0)

> **Статус:** Реализовано в `main` (историческая запись архитектурного решения очереди C-0…C-8; актуальная схема доведена до миграции `0059_lesson_summary_gate.sql`).

Status: implemented (originally proposed for C-0). Product language: English.
> **Amended by реш. 246 (21.10):** the platform is adults-only 18+. The
> `parent` role, guardian/linkCode machinery, `pending_consent` status, and
> `parental` consent kind are removed; birthdate is required at registration
> and minors can never create an account by any path. See migration
> `0031_adults_only.sql` and the rewritten PLAN-C8.
Decisions referenced: divo-team DECISIONS.md #244 (Classroom as a Udemy-like
platform, priority), #242 (product), lane queue 2 in `team/lanes/devin-d.md`,
regional requirements in `team/lessons/PLAN.md` (MIMO research 20.10).

## Context

The Studio lane (L0, LESSON-1…6, L2-iter1, L6-iter1, demo page) is merged.
Next is the Classroom: a learning platform where students enroll in courses,
watch lessons with chapters/quizzes, earn progress, and submit projects — with
teachers publishing courses from Studio. This ADR fixes the data model, the
role model, regional data storage, and the session approach before any C-1+
code. Constraints carried over: **synthetic data only** (no real students),
**no payments** (purchases are Slava's separate decision), C-8 (messaging &
child safety) only after a two-family plan review.

## Decisions

### D1 — Server stack: Node/TS (amended 2026-10-20, reviewer-approved)

Plan allowed axum or Node; no Rust toolchain on the dev boxes ⇒ the server is
`server/classroom` — Node/TS, zero-dep `node:http`. Postgres stays the target
store via `server/classroom/migrations/*.sql` DDL; **a Postgres driver wiring
is the next milestone, before any real users** — in-memory stores until then.
The browser front-end is the same React/TS design language as Studio
(`apps/classroom`, Vite).

### D2 — PostgreSQL schema (v1)

All tables carry `id uuid pk`, `created_at`, `updated_at`; soft-delete via
`deleted_at` where moderation applies.

```
regions            id, code ("eu"|"us"|"asia"|"in"|"mena"|"ru"), name, db_shard
users              id, region_code → regions, email (citext, unique per region),
                   display_name, birth_year?, birth_month?, link_code?,
                   locale ("en", "ar", "hi", …),
                   created_via ("email"|"google"|"apple")
roles              user_id, kind ("student"|"teacher"|"teacher_pending"|"parent"|"school_admin"),
                   scope jsonb  (e.g. {"school_id": …} / {"course_id": …} / {"family_id": …})
consents           id, subject_user_id, granted_by_user_id (parent/self),
                   kind ("tos"|"parental"|"data_processing"), granted_at, revoked_at?
sessions           id, user_id, token_hash, region_code, expires_at, last_seen_ip?
courses            id, owner_user_id, title, description, cover_key?,
                   status ("draft"|"published"|"archived"), locale,
                   curriculum_tags jsonb   -- {"board":"CBSE","exam":"JEE",…}
                   region_code            -- home region of the record
course_versions    id, course_id, version int, package_uri (signed lesson pkg),
                   published_at
lessons            id, course_version_id, ordinal, title, duration_sec,
                   package_uri, chapters jsonb, quiz jsonb
enrollments        user_id, course_id, region_code, enrolled_at, status
progress           user_id, lesson_id, state ("started"|"watched"|"passed"),
                   quiz_score?, last_position_sec, updated_at
projects           id, course_id, title, brief_md, rubric jsonb
submissions        id, project_id, user_id, artifact_uri, status
                   ("submitted"|"reviewed"|"returned"), feedback_md?
badges / xp        (C-6 — schema stubbed now: xp_events(user_id, points, reason))
parent_reports    user_id, period, uri (generated PDF, see D6)
```

Every user-facing row carries `region_code`; reads/writes route by the user's
home region (D3). Media (video/packages/artifacts) live in object storage per
region; DB stores only URIs + hashes.

### D3 — Regional data storage

- **Region = a deployment shard**, not a column filter: `regions.db_shard`
  maps to a physical Postgres instance per region group. Rows never cross
  shards for personal data; course *content* may be replicated read-only.
- Region assignment at sign-up (self-declared country → region code); the
  code is on `users.region_code` and copied to `sessions` for routing.
- Compliance targets noted, not implemented here: GDPR (EU), COPPA (US <13y —
  parental consent flow), FERPA (US schools), UK AADC, PIPL (separate CN
  deployment if ever), 152-FZ (RF is its own region if it gets real users).
  A legal review precedes real student onboarding — flagged as an open issue.
- First launch region is Slava's decision; schema assumes English UI first.

### D4 — Sessions & auth (C-1 contract, amended after review 2026-10-20)

- E-mail + password (scrypt hash today; argon2id stays the target) plus
  Google/Apple sign-in (OIDC). Real OIDC verification is DEBT; the stub
  endpoint is 501 unless `OIDC_STUB=1`.
- **Roles are not self-assigned**: self-registration only grants `student`
  or `parent`. A `teacher` request lands as `teacher_pending` until verified;
  `school_admin` is only granted administratively.
- **Age gate is regional and fail-closed**: `birth_year`+`birth_month`
  captured at sign-up; **unknown age ⇒ treated as minor**. Per-region
  thresholds table `AGE_THRESHOLD` (eu 16, us 13, asia 13, in 18, mena 13,
  ru 14) — COPPA/GDPR-K/UK-AADC floors, tune before real users.
- Minors get a `link_code` at registration; `/guardians/link` requires an
  authenticated `parent` presenting that code (issued on the child's/school
  side). `/consents` grants only via the linked parent — `granted_by` is the
  session user, never a body parameter.
- **Public user projection**: API responses never leak `password_hash`;
  e-mail/birthdate/link_code are returned only to the account owner.
- Sessions are opaque tokens stored hashed in `sessions`; expiry + region
  routing fields already on the table. No third-party analytics cookies.
- **Package signing is asymmetric (Ed25519)**: Studio signs the whole
  canonicalized manifest (`packageUri` + all manifest fields) with a private
  key; Classroom holds a public **keyring indexed by `keyId`** for rotation.
  A verifying server can never forge a package (was HMAC shared key).
- **Project access (C-7)**: submissions require enrollment in the project's
  course; `teacher` reviews only by the course owner or a `teacher` role
  scoped to that `course_id`; peer reviews only by enrolled non-authors.

### D5 — i18n & RTL from day one

- UI strings live in string tables (`apps/*/src/i18n/*.ts`), never inline.
- Layout must pass an Arabic RTL check: logical CSS properties
  (`margin-inline-start`, `dir="rtl"` switch per document locale).
- Presenter voice locales are a separate list from UI locales.

### D6 — Weak-internet mode, parent report, certificate

- Lesson player must offer 480p and "audio only" tracks; lesson packages get
  a size budget surfaced as a deterministic check (extends LESSON-1 checks).
- `parent_reports` + certificate verification: goals → verified progress →
  generated PDF/link for the family; certificates get a `sha256` verification
  URI (reuses the provenance approach of the lesson package).
- Modest presenter/avatar presets (conservative clothing, neutral background)
  selectable per region/school — stored as a preset id on the lesson manifest.

### D7 — L2b presenter adapter (carried into render, not C-code)

Presenter loads via a common adapter for two formats:
- **VRM** via `@pixiv/three-vrm` (MIT): visemes `aa/ih/ou/ee/oh` on blendshapes
  from the manifest timeline (contract already shipped in L2), blinks, gestures.
- **ACE-GLB** per `divo-3d-lab/docs/ace-rig-convention.md` v2: mandatory bone
  set maps 1:1 to VRM humanoid bones (`Hips`, `Spine…Spine2`, `Neck→Head`,
  `Shoulder→Arm→ForeArm→Hand`, `UpLeg→Leg→Foot→ToeBase`); T-pose, +Y up, +Z
  forward; visemes from face morph targets when present else jaw rotation.
  ACE model file + usage rights are confirmed by Slava; until then a VRoid
  sample stands in. Fail-closed normalization (§7 of the convention) applies.

### D8 — Explicit non-goals

Payments/paid courses, live classes, messaging & safety moderation (C-8 —
pending two-family review), real-student data, mobile apps.

## Consequences

- C-1…C-8 implement against this schema; migration files land with C-1.
- `apps/classroom` joins the npm workspace beside `apps/studio` (same Vite/React
  pattern); server grows routes under `/classroom/*`.
- Open issues for claude: legal-review gate before real students; region
  assignment UX at sign-up; whether `consents` need versioning beyond a
  granted/revoked pair.
