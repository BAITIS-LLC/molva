# @saitory/lesson-format

The «Урок» (Lesson) format on top of Fountain — grammar, default template,
deterministic checks, and the parser producing `lesson-IR` (see `src/ir.ts`).

The document stays valid Fountain:

- Title page keys carry metadata: `Title:`, `Objective:` (exactly one),
  `Lang: en`, `Template: lesson-default`, `Presenter:`.
- The "says" column is ordinary dialogue under the presenter cue
  (`PRESENTER` by default).
- The "on screen" column is tagged action lines, one directive per line:
  `[SCREEN text "…"]`, `[SCREEN image ref "cap"]`, `[SCREEN infographic
  chart|scheme|steps ref]`, `[SCREEN demo ref]`, `[SCREEN quiz ref]`,
  `[SCREEN presenter full|corner|off]`; plus `[BEAT mm:ss]`, `[CHAPTER "…"]`,
  `[GESTURE name]` (L2), `[AI-DEMO ref]` (auto "AI illustration" label).

`@` is deliberately not used — it is the forced-character marker in the core
Fountain model. Fallback if tags must not appear in rendered scripts:
`[[SCREEN: …]]` Fountain notes.

Checks: `LESSON_OBJECTIVE_MISSING`, `LESSON_PACING_GAP` (>10 s without a
visual change), `LESSON_DURATION_RANGE` (outside 6–10 min),
`LESSON_SILENT_TEST` (beat with no `[SCREEN]`), `LESSON_TEMPLATE_ORDER`
(warning), `LESSON_SCREEN_SYNTAX`.

See `testdata/lesson-demo.fountain` for a synthetic example.
