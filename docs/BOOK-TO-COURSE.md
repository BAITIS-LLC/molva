# Book → Course module

Status: planned (milestones BC-0…BC-7). An author uploads a book; the platform drafts a full course — learning units, flashcards, modules and lessons, tests — and the author adds comments and examples and approves it. Nothing is published without the author's approval.

## Pipeline (server-side, chapter by chapter, progress visible in the UI)

| Stage | What happens | Output |
|---|---|---|
| 0. Upload and rights | EPUB, PDF, DOCX, FB2, TXT. The author declares rights: own book / licensed / public domain / third-party. | Book text, rights mode |
| 1. Reader | Reads one chapter at a time and writes short abstract notes: claims, location, the author's stance, who is quoted, what the book does *not* say. | Notes (internal) |
| 2. Writer | A separate run that never sees the book text. Turns notes into learning units in its own words. | Learning units |
| 3. Checker (gate) | Compares units with the book: fidelity, strength of claims, location found, examples are original, automatic phrase-overlap check. | Gate report, fixes |
| 4. Graph and order | Prerequisites and relations → modules and lesson order; several books → merged units and "where authors disagree". | Course outline |
| 5. Flashcards | Term ↔ meaning, "why it works", "spot the mistake", cloze. Spaced repetition with FSRS. | Card decks |
| 6. Lessons | A lesson = 3–7 minutes on 1–3 units; a draft two-column script for Studio → video with the VRM presenter. | Lesson scripts |
| 7. Tests | Per lesson, per module, final. Each question links to its unit, learning objective (Bloom level), explanation and "where in the book". Distractors come from typical mistakes. | Question bank |
| 8. Author layer | Comments, own examples, edits, reordering. Every item is marked "author" or "AI draft". | Approved course |

## Learning unit (core fields)

`id`, `kind` (concept, technique, rule, mistake, question, exercise), `term`, `summary` (≤ 80 words, own words), `why`, `apply` (steps), `diagnostic_questions`, `mistakes`, `example` (original), `source.locator` (chapter and section), `objective` (Bloom verb), `prerequisites`, `related`, `level`, `est_minutes`.

## Rights modes

- **Own book, licensed, public domain:** a course may follow the book; quotes allowed with the location.
- **Purchased third-party books — topic course, not book course:**
  1. The author sets a topic and uploads several books on it (3+ recommended); clean-room units are extracted from each.
  2. Units are merged across books, each keeping its list of sources; a map shows where authors agree and disagree.
  3. The course gets its own structure from a well-known instructional framework of the author's choice: Understanding by Design (backward design), revised Bloom's taxonomy, Gagné's nine events, Merrill's first principles, 4C/ID for complex skills. Order comes from the prerequisite graph, never from a book's table of contents.
  4. Exercises, examples, tables, case breakdowns are created fresh; the gate rejects a book's exercise or example in new clothes.
  5. Derivative-work check before publishing (and after every edit): at most 40% of units from one book; module order not similar to any book's table of contents; no author-coined method names or trademarks in titles; quotes of 25 words or less, sourced, only where needed. Thresholds are defaults pending legal review.
  6. A course based on a single third-party book requires a license from the rights holder (publisher and author partnerships).

## AI agents via API

Any pipeline stage (reader, writer, checker, course assembly, exercises, tests) can be run by a connected agent:
- the user's or school's own keys for model providers (OpenAI-compatible, Anthropic, Google, OpenRouter, self-hosted Ollama/vLLM), with a model per role and a budget per course;
- the platform's own API and MCP server, so external agents can take stage jobs and return results — through the same gate and derivative-work check.
Book text goes to an external agent only with the course author's consent and key; reader and writer are always separate runs; course provenance records which model did what; keys are stored encrypted.

## Models and data

- Default: open-weight models on our own servers in the user's region. External APIs only with the author's explicit consent.
- Reader and writer are separate runs with clean context; the checker is preferably a different model family.
- Users' book texts are never used to train models.
- Development and tests use synthetic texts and public-domain books only.

## Milestones

BC-0 ADR (unit format, course package, models) → BC-1 upload and rights → BC-2 reader / writer / gate per chapter → BC-3 flashcards + FSRS → BC-4 course and lesson scripts → BC-5 tests → BC-6 author layer and approval → BC-7 multiple books. Starts after L1 (Studio MVP) and L3 (Classroom MVP); BC-0…BC-2 can run alongside L2.
