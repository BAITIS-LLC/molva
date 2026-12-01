# ADR-BC — «Course from a book» module (BC-0)

> **Статус:** Реализовано в `main` (историческая запись архитектурного решения очереди BC-0…BC-10; реализовано в `server/classroom/src/books.ts` и `apps/classroom`).

Status: implemented (originally proposed for BC-0). Product language: English.
Decisions referenced: divo-team DECISIONS.md #243 (course-from-book module,
Slava 20.10) + amendments (topic-course mode for third-party books; external AI
agents via user keys + platform API/MCP), PLAN.md § «Курс из книги», milestones
BC-0…BC-7. Starts after L1 (Studio MVP — done) and L3 (Classroom MVP — done);
BC-0…BC-2 may run parallel to L2 (done).

## Context

A course author uploads a book and the platform drafts a course: learning
units → FSRS cards → modules and lessons → tests; the author adds comments
and own examples, then approves. The logic is the team's clean-room
`BOOK-PIPELINE` (reader → writer → gatekeeper) moved into the product.

Hard constraints carried over: **synthetic texts and public-domain books only**
for development; owner books and `knowledge/library/` never enter the
platform; user book text is never used to train models; nothing publishes
without the author's approval; «чужая книга» mode stays disabled in the
public build pending legal review — the approved replacement is the
**topic-course** mode (below).

## Decisions

### D1 — Learning unit format (the core entity)

```
LearningUnit {
  id, bookId?, courseId,
  title,                     // own words, not the book's phrasing
  summary,                   // telegraphic content, own words
  objective,                 // Bloom-verb outcome ("explain…", "compare…")
  prerequisites: string[],   // unit ids
  related: string[],
  level: 1..6,               // revised Bloom level
  estMinutes: number,
  mistakes: string[],        // typical errors → test distractors
  examples: Example[],       // generated fresh, never the book's wrapped
  sources: Source[],         // {bookId, locator} — several books merge into one unit
  provenance: "ai-draft" | "author", // everything is labelled
  status: "draft" | "approved",
}
Book {
  id, ownerUserId, title, author,
  format: "epub" | "pdf" | "docx" | "fb2" | "txt",
  rights: "mine" | "licensed" | "public_domain" | "other",
  topicId?,                  // groups books into a topic-course package
  status: "uploaded" | "processing" | "ready" | "gated",
}
```

### D2 — Rights modes

- **mine / licensed / public_domain** — quotes allowed in cards and lessons
  with locator; still capped at 25 words per quote.
- **other** — *topic-course only* (popravka 20.10): the author names a topic,
  uploads ≥3 books; clean-room units are extracted per book, deduped/merged
  (`sources[]` per unit), and the course structure is built from the unit
  graph — never one book's TOC. A course from a single third-party book
  requires a rightsholder license; until legal review the mode is off for
  public users (enabled in dev for synthetic data).

### D3 — Clean-room pipeline (per chapter, server-side)

1. **Reader** — chapter → telegraphic notes (`claims`, `locator`,
   `author_stance`, `quoted`, `not_in_book`) per BOOK-PIPELINE §3.
2. **Writer** — separate run, no access to book text: notes → LearningUnits
   (schema + teaching fields).
3. **Gatekeeper** — checked against the book: factual fidelity, author-stance
   strength, locator exists in text, example is original, n-gram overlap
   score vs the book. Fail → revision; the gate report is visible to the
   author.
4. **Graph & order** — `prerequisites`/`related` → modules via topological
   sort + topic clusters; multi-book merge records where authors
   agree/disagree (school-map style).
5. **Cards** — per unit: term↔essence, "why it works", "spot the mistake"
   (from `mistakes`), cloze; reviewed with ts-fsrs in Classroom.
6. **Course** — module = cluster; lesson = 3–7 min covering 1–3 units;
   draft two-column Studio script (presenter / on-screen) → VRM-presenter
   video later.
7. **Tests** — per-lesson question, module test, final; each question binds
   {unit, objective, Bloom level, answer explanation, book locator};
   distractors come from the unit's `mistakes`.
8. **Author layer** — comments on units/lessons, own examples, edit any
   unit, reorder lessons; all marked `author` / `ai-draft`. **Nothing
   publishes without author approval.**

### D4 — Anti-derivative check (automatic, pre-publish)

- ≤40% of a course's units sourced from any one book;
- module order must not match any source book's TOC (sequence-similarity
  threshold);
- no book-specific method names/trademarks in module titles;
- quotes ≤25 words, cited, only where needed;
- re-run after every author edit. Thresholds are defaults pending legal.

### D5 — Structure schemes

The author picks a course-structure scheme (own structure, not a book's):
UbD backward design (goals → evidence → activities), revised Bloom
taxonomy, Gagné's nine events, Merrill's principles, 4C/ID for complex
skills; development cycle ADDIE/SAM. Default: Bloom + topological order.

### D6 — Models & external agents

- Default: open models on our servers in the user's region (dec. 240).
- External AI agents per stage: user/school keys (OpenAI-compatible,
  Anthropic, Google, OpenRouter, self-hosted Ollama/vLLM); role→model
  configurable; per-course budget + limits.
- Platform API/MCP: external agents (Claude, Codex, custom) pick stage
  jobs and submit results — same gate and same anti-derivative check as
  built-in models.
- Book text leaves to an external agent **only with the course author's
  consent and only under the author's own key**; reader and writer are
  always separate runs; a provenance journal records which model did
  what; keys stored encrypted, never in logs or chat.

### D7 — Storage

`books`, `book_chapters`, `learning_units` (sources jsonb, provenance,
status), `unit_edges` (prerequisites/related), `unit_cards`, `gate_reports`
(per chapter: ngram score, fidelity, verdict), `pipeline_jobs` (stage, model,
status, cost_acu), `courses.book_course jsonb` provenance summary. Same
Postgres/mem duality as the rest of `server/classroom`.

## Non-goals (BC-0)

No real model calls in this milestone — pipeline stages run synthetic agents
returning deterministic units; no EPUB/PDF parsing yet (BC-1 does ingestion);
no quote extraction beyond synthetic locators; no public "topic marketplace";
no publisher-partnership flow (single-other-book stays license-gated).
