# ADR-SP — Learning Spaces (учебные пространства)

> **Статус:** Реализовано в `main` (историческая запись архитектурного решения очереди SP-1…SP-8; реализовано в `server/classroom/src/spaces.ts`, `apps/classroom/src/*Space.tsx`, `packages/divo-wasm`).

Status: implemented (originally proposed 2026-10-21). Owner: devin-d.

## Context

«Saitory Урок» lessons today deliver video + quiz. Queue 5 adds **learning
spaces** — hands-on environments a course can embed per lesson so students
practice, not just watch: a text workspace, a code workspace, an AI-playground
workspace, a 3D workspace, and (research-only) game engines.

Hard constraints inherited from prior ADRs:

- licenses: runtime deps only MIT/Apache-2.0/BSD/ISC, recorded in DONORS.md;
- minors: no external service calls without consent + budget (BC-8 model);
- DIVO core is consumed **only** as a dependency (`stanlauck/divo`, branch
  `base`) through the IPC contract — the contract is not modified;
- engines: no engine runtimes ship in the product — only the documented
  `divo-engine/v1` integration boundary (no Unity/Unreal binaries, no keys);
- synthetic data only; English product language.

## Decisions

### D1 — Space model

A `Space` is a course-scoped interactive surface attached to a lesson:

```ts
type SpaceKind = "text" | "code" | "ai" | "3d" | "engine";
interface Space {
  id, courseId, lessonId?, kind: SpaceKind,
  title: string,
  state: object,            // per-user saved state (JSON), kind-specific
  createdBy: string,        // teacher who configured it
}
```

Each student gets a private `SpaceSession {spaceId, userId, state, updatedAt}`
— the student's own document/scene/prompt history. Teachers see aggregated
state for their course (SP dashboards come per-space).

### D2 — Text space (SP-1)

Rich-text editor in the browser. Rendering/editing uses the **DIVO WASM text
component** (dependency, IPC contract) when available; fallback is a plain
`<textarea>`-grade markdown buffer — the space ships without the WASM blob.
A **script-doctor** helper validates an author's `.lesson` fountain (beats,
PRESENTER, sidecars) inside the space; a **mentor mode** gives inline guidance
generated from the document's own structure (no external calls).

### D3 — Code space (SP-2)

- Editor: **Monaco** (MIT).
- Execution: JS snippets in a **sandboxed iframe** (`sandbox="allow-scripts"`,
  no network, no DOM escape) with a wall-clock timeout; results are console
  lines, not arbitrary page DOM.
- Autotests: teachers attach a `spec` (JS function list `it`-style or simple
  assert file); the space runs spec vs student code in the same sandbox and
  reports pass/fail per test.

### D4 — AI space (SP-4)

Prompt playground: compare N prompts against the same input, keep history.

- Models resolved through the **BC-8 author-model boundary** (key by
  `SAITORY_`-namespaced env ref, `EndpointModel`/`SyntheticModel`); no keys in
  the repo, no silent synthetic.
- **Class budget**: every call decrements the course's `aiBudgetAcu`
  (teacher-set, PUT endpoint) — same reserve-before-call discipline as BC-8.
- **Consent**: minors may only invoke after `ai_usage` parental consent —
  same consent framework as `parental`/`data_processing`.
- History persists per student session; teacher sees aggregate cost, not
  prompts (privacy default).

### D5 — 3D space (SP-3)

- **three.js** (MIT) viewer + **glTF/VRM** loading (VRM via `@pixiv/three-vrm`
  MIT, already used by the avatar package).
- Scene primitives (box/sphere/plane/lights) + glTF import + Excalidraw
  (MIT) embedded sketcher for annotations; scenes save as glTF export.

### D6 — Engines (SP-5)

- **Godot web export**: research lane only — document feasibility (WebGL2
  export, threading/CORS headers requirement, license MIT) in a research note.
- **Unity/Unreal**: **never embedded**. Integration is exclusively through
  the `divo-engine/v1` boundary — an external engine-side client that talks
  IPC; lessons reference engine work by URI, Classroom displays status.
  Shipping editor builds, marketplaces, or account automation are non-goals.

### D7 — Persistence & access

New tables: `spaces`, `space_sessions`, `ai_space_calls` (budget accounting),
`ai_budget` (per course). API: spaces read = enrolled student / teacher-owner;
write = teacher-owner. Space state writes are owner-of-session only; a
classmate cannot open another student's session.

## Non-goals

- No real model keys ship; dev runs on `SyntheticModel`.
- No external CDN-hosted engines, no telemetry beacons from spaces.
- DIVO core stays a dependency: WASM artefacts are fetched at build time
  from the divo repo, never vendored here.
