# ADR-L1 — Saitory Lessons architecture (milestone L0)

> **Статус:** Реализовано в `main` (историческая запись архитектурного решения очереди L0; актуальная реализация в `packages/*`, `apps/*`, `server/classroom`).

Status: implemented (originally proposed for milestone L0). Product language: English.
Decisions referenced: divo-team DECISIONS.md #242 (product), #237/#238 (review/merge rules).

## Context

Saitory Lessons is a separate product of the family: a presenter-led video lesson
from a two-column script ("says" / "on screen") to MP4 with chapters, captions
and a quiz, published to a Classroom app. Web only: Studio and Classroom run in
the browser; the DIVO core is a dependency, never copied.

## Decisions

### D1 — Monorepo layout (npm workspaces + cargo workspace)

```
apps/studio            Vite + React + TS: two-column lesson editor (L1+)
packages/lesson-format The «Урок» format on top of Fountain: [SCREEN] grammar,
                       template, deterministic checks, parser → lesson-IR (JSON)
packages/divo-ipc      TS types generated from ipc-contract.json + transport client
packages/divo-wasm     thin wasm-bindgen facade over divo-core (browser core)
packages/render        Remotion compositions for the lesson video build
packages/lesson-package signed lesson package (video+chapters+quiz+meta+provenance)
server/api             Rust/axum: auth, projects, publish, render queue
vendor/divo            read-only checkout of stanlauck/divo @ base (pin: DIVO-SHA)
docs/, scripts/, testdata/   ADRs, tooling, synthetic fixtures only
```

### D2 — DIVO core as a dependency, three access paths

- `vendor/divo`: fetched by `scripts/sync-divo.sh`, pinned to a SHA on `base`
  (`vendor/DIVO-SHA`). Source of truth for `ipc-contract.json` and ADR docs.
- Browser: `packages/divo-wasm` wraps `divo-core` (cargo git dep on `base`) in a
  wasm-bindgen `dispatch(command, json)` facade — same contract, no core changes.
  Risk noted: `ProjectStore` is filesystem-based; if WASM needs core changes they
  go through a separate `/plan` to claude. L1 fallback: checks run over server IPC.
- Server: `server/api` (axum) holds the same git dep and calls contract commands
  in-process. Upstream `divo-cli serve` (`POST /ipc/<cmd>`) stays unchanged as
  fallback / local dev transport.

The IPC contract is not modified. No new contract commands are needed for L1
(lesson project = .divo package; script via `project.saveScreen`, structure via
`project.readBlockGraph`).

### D3 — «Урок» format on top of Fountain

A lesson document is valid Fountain. The on-screen column reuses the team's
world-markup convention — one tagged action line per directive, tag first:

- Title page keys: `Title:`, `Objective:` (exactly one), `Lang: en`,
  `Template: lesson-default`, `Presenter:`.
- "Says" column: ordinary dialogue under the presenter cue (`PRESENTER`).
- "On screen" column: `[SCREEN <kind> <ref|args>]` action lines; `[BEAT mm:ss]`
  explicit timing (else ~150 wpm estimate); `[CHAPTER "…"]`; `[GESTURE name]` (L2);
  `[AI-DEMO ref]` — generated demo, auto-labelled "AI illustration" in provenance.
- `@` is NOT used (forced-character marker in the core model, format_checks.rs).
  Fallback if tags must not appear in rendered scripts: `[[SCREEN: …]]` notes.
- Beats are Fountain scenes in template order: Hook → Why → Concept → Demo →
  Example → Recap+Quiz.

Deterministic checks (lesson-format): `LESSON_OBJECTIVE_MISSING`,
`LESSON_PACING_GAP` (>10 s estimated without a visual change),
`LESSON_DURATION_RANGE` (outside 6–10 min), `LESSON_SILENT_TEST` (a beat without
any `[SCREEN]`), `LESSON_TEMPLATE_ORDER` (warning), `LESSON_SCREEN_SYNTAX`.

### D4 — Licenses and rendering

Remotion stays behind a render abstraction (`RenderManifest`-style JSON input);
its source-available license is re-checked before launch (DONORS.md, yellow row).
Only MIT/BSD/Apache-2.0 donors per DONORS.md clean-room rules; no reading of
copyleft code; no children's data to third-party clouds.

## Consequences

- Each milestone task lands as a separate PR; reviewer is codex; verdicts only in
  PR comments. Devin-d never merges; claude opens PRs while `gh` is unavailable.
- Synthetic data only — fixtures in `testdata/` are invented lessons in English.
- The contract stays frozen: any new core capability is requested via `/plan`.
