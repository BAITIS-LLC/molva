# ADR-UP — Course actualization module (UP-0)

> **Статус:** Реализовано в `main` (историческая запись архитектурного решения очереди UP-0…UP-6; реализовано в `server/classroom/src/freshness.ts`).

Status: implemented (originally proposed for UP-0). Product language: English.
Decisions referenced: divo-team DECISIONS.md #245 (monthly course freshness
module, Slava 20.10), PLAN.md «Модуль актуализации курсов». Starts after C-5
(done) and BC-4 («Курс из книги», pending) — the ADR itself has no blocker.

## Context

Every course decays: tools ship new versions, services shut down (Ready Player
Me closed 2026-01-31, Perspective API closes 2026-12-31, Piper moved to GPL),
standards change. Once a month each course is checked for freshness and the
author gets a reviewed proposal pack — **nothing changes without the teacher's
approval**. This ADR fixes the radar model, the signal format, the source
whitelist and the versioning scheme before any UP-1+ code.

Constraints carried over: synthetic data only during development; external
agents run via the platform API/MCP with their own keys (dec. 243 rules apply —
course text leaves only with the course author's consent and key); budgets per
course; no content changes without teacher approval.

## Decisions

### D1 — Tracked objects ("радар")

From a course's knowledge units and lessons we extract a per-course watchlist
of tracked objects:

```
TrackedObject {
  id, courseId, kind: "tool"|"api"|"service"|"standard"|"law"|"price"|"topic",
  name,                 // "Unreal Engine", "MetaHuman", "Fab"
  version?,             // pinned version taught ("UE 5.5"); null = latest
  sources: Source[],    // from the whitelist, per-object
  enabled: boolean,     // author can remove objects from the radar
}
```

Extraction is automatic (UP-1) but the list is **author-editable** — the radar
is a suggestion, the author owns it. Sensible default seed for the pilot UE
course: Unreal Engine, Fab, MetaHuman, Twinmotion, recommended hardware specs.

### D2 — Source whitelist

Only whitelisted sources feed signals:

- release notes & changelogs of the tracked object itself,
- package registries (npm, PyPI, crates) for versioned tools,
- official blogs/documentation of the vendor,
- shutdown/license-change announcements,
- arXiv for research-flavoured topics.

No scraping of arbitrary forums or social feeds. Each `Source` record keeps
`{kind, url, cadence, trust: "primary"|"secondary"}` — a shutdown or license
change is reported only with **two independent sources or one primary source**,
and every finding keeps its citation links.

### D3 — Signal format

Scheduled agents (UP-2) emit normalized signals:

```
Signal {
  id, courseId, objectId, detectedAt, sourceIds[],
  type: "new_version"|"deprecation"|"shutdown"|"license_change"|"new_tool"|"trend",
  summary, evidence[]: {url, quote?, fetchedAt},
  confidence: "low"|"medium"|"high",
}
```

Dedup key = `(objectId, type, summary-hash)` — a signal reported twice is one
signal. Signals without at least one whitelist citation are dropped at ingest.

### D4 — Impact analysis (UP-3)

Each signal maps to affected knowledge units / lessons / quiz answers with a
severity:

- **critical** — content is wrong, unsafe, or the service is gone;
- **important** — content is stale (new version supersedes taught one);
- **optional** — new tool or trend worth a side note.

Analysis output is a per-course proposal pack: unit text edits, corrected quiz
answers, draft "what's new" section, exercise replacements. **Video is only
re-rendered per changed chapter** — lessons are assembled from text, so a fix
never means a full re-render.

### D5 — Approval flow (UP-4) — the hard gate

Proposals land in a `ReviewPack {courseId, period, items[]}`:

```
ReviewItem { id, signalId, targets[] (unit/lesson/quiz ids), severity,
             patch (structured diff or text), status: "pending"|"accepted"|"rejected"|"edited" }
```

Only `accepted`/`edited` items apply. **Critical items stay highlighted and
re-nagged every cycle until resolved** — a rejected critical doesn't silently
die, it returns next month with its evidence.

### D6 — Versioning & students

- `course_versions` gains `freshness_stamp` — course page shows «актуально на
  <month>»; a course without a stamp in 45+ days shows «проверяется».
- Course keeps a `changelog` per applied ReviewPack (what changed, why, links).
- Students get «урок обновлён» notifications; **progress is preserved**;
  re-taking changed lessons' quizzes is voluntary (not forced).
- Monthly report per course: what was checked/found/accepted + ACU cost;
  budget per course caps UP-2/UP-3 agent work.

### D7 — Storage (migration, UP-1)

`tracked_objects`, `tracked_object_sources`, `signals`, `review_packs`,
`review_items` tables; `courses.freshness_stamp`, `courses.changelog jsonb`.
All same Postgres/mem duality as the classroom driver.

## Non-goals (UP-0)

No content auto-edits, no real-source fetching in this milestone (signal
collection is stubbed with synthetic signals until the author key flow lands),
no public «freshness leaderboard», no student-facing AI answers (mentor mode
is a separate track, SP spaces).
