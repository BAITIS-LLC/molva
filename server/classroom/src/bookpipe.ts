/**
 * BC-2 — per-chapter clean-room pipeline (ADR-BC D3): reader → writer → gate.
 * Synthetic agents only in dev (deterministic); real models slot in behind
 * the same interfaces via the author-key flow (dec. 243 / D6).
 *
 * The writer NEVER sees book text — it works from the reader's telegraphic
 * notes. The gate scores the writer's units against the chapter.
 */
import { uuid } from "./auth";
import type { BookStore, BookChapter } from "./books";

// ---------- entities ----------

export interface ChapterNotes {
  chapterId: string;
  claims: { text: string; locator?: string }[];   // telegraphic claims w/ anchors
  authorStance: string;                            // the book author's position
  quoted: { text: string; locator?: string }[];    // literal quotes (≤25 words)
  notInBook: string[];                             // reader flagged these as external
}

export interface LearningUnit {
  id: string;
  bookId: string;
  ownerUserId: string;
  title: string;
  summary: string;
  objective: string;              // Bloom-verb outcome
  prerequisites: string[];        // unit ids (filled at graph stage, BC-4)
  related: string[];
  level: number;                  // Bloom 1..6
  estMinutes: number;
  mistakes: string[];
  examples: { text: string }[];   // generated fresh — never the book's wrapped
  sources: { bookId: string; locator?: string }[];
  provenance: "ai-draft" | "author";
  status: "draft" | "approved";
  /** DEBT S-4b #69: pre-translated Hindi, filled by the pipeline's translation
   *  stage (author-verified, never machine-asserted at answer time). */
  hi?: { title?: string; summary?: string; objective?: string };
  /** IN-9: author-local translations for ta/bn/mr — same rule as `hi`:
   *  written by authors/local pipeline only; the tutor answers in that
   *  language only when a translation exists, else it honestly abstains. */
  l10n?: { [lang in "ta" | "bn" | "mr"]?: { title?: string; summary?: string; objective?: string } };
  createdAt: number;
}

export interface GateReport {
  id: string;
  bookId: string;
  chapterId: string;
  verdict: "pass" | "fail";
  ngramScore: number;             // 0..1 — max 8-gram overlap of any unit vs chapter
  perUnit: {
    unitIndex: number;
    locatorFound: boolean;
    exampleOriginal: boolean;
    ngramScore: number;
    issues: string[];
  }[];
  at: number;
}

export interface PipelineJob {
  id: string;
  bookId: string;
  chapterId: string;
  stage: "reader" | "writer" | "gate";
  model: string;                  // which agent did the work (provenance)
  status: "ok" | "failed";
  costAcu: number;
  at: number;
}

export interface UnitStore {
  putUnit(u: LearningUnit): void;
  unitById(id: string): LearningUnit | undefined;
  unitsOfBook(bookId: string): LearningUnit[];
  unitsOfOwner(ownerUserId: string): LearningUnit[];
  updateUnit(u: LearningUnit): void;
  putGate(r: GateReport): void;
  gatesOfBook(bookId: string): GateReport[];
  putJob(j: PipelineJob): void;
  jobsOfBook(bookId: string): PipelineJob[];
}
export function memUnitStore(): UnitStore {
  const units = new Map<string, LearningUnit>();
  const gates = new Map<string, GateReport>();
  const jobs = new Map<string, PipelineJob>();
  return {
    putUnit: (u) => void units.set(u.id, u),
    unitById: (id) => units.get(id),
    unitsOfBook: (b) => [...units.values()].filter((u) => u.bookId === b),
    unitsOfOwner: (o) => [...units.values()].filter((u) => u.ownerUserId === o),
    updateUnit: (u) => void units.set(u.id, u),
    putGate: (r) => void gates.set(r.id, r),
    gatesOfBook: (b) => [...gates.values()].filter((g) => g.bookId === b)
      .sort((a, b) => b.at - a.at),
    putJob: (j) => void jobs.set(j.id, j),
    jobsOfBook: (b) => [...jobs.values()].filter((j) => j.bookId === b),
  };
}

// ---------- agent interfaces (pluggable) ----------

export type UnitDraft = Omit<LearningUnit, "id" | "bookId" | "ownerUserId" | "provenance" | "status" | "createdAt">;
export type Reader = (chapter: BookChapter) => Promise<ChapterNotes>;
/** Clean-room contract: the writer sees ONLY telegraphic claims + stance —
 *  never `quoted` (literal book text) or `notInBook`. The type itself
 *  enforces it; runChapter also passes a freshly-built object. */
export type WriterNotes = Pick<ChapterNotes, "chapterId" | "claims" | "authorStance">;
export type Writer = (notes: WriterNotes, chapterId: string) => Promise<UnitDraft[]>;
export type Gatekeeper = (chapter: BookChapter, drafts: UnitDraft[], notes: ChapterNotes) => Promise<GateReport>;

// ---------- synthetic agents ----------

const sentences = (t: string) => t.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);

/** Reader: sentences → telegraphic claims (compressed ≤10 words) with locators.
 *  Claims are not verbatim sentences — the writer never sees book text (clean room). */
export const syntheticReader: Reader = async (chapter) => ({
  chapterId: chapter.id,
  claims: sentences(chapter.content).slice(0, 8).map((s, i) => ({
    text: s.split(/\s+/).slice(0, 10).join(" "),
    locator: `${chapter.id}.s${i}`,
  })),
  authorStance: "neutral-expository",
  quoted: [],
  notInBook: [],
});

/** Dirty reader (dev fixture, DEBT lessons#50): a leaky reader that puts the
 *  chapter's verbatim sentences into claims — the writer then transcribes them
 *  and the gate flags OVERLAP_HIGH. Exists so gate-failure badges are reachable
 *  e2e without mocking. Never a default: only when the request opts in. */
export const syntheticDirtyReader: Reader = async (chapter) => ({
  chapterId: chapter.id,
  claims: [{ text: chapter.content, locator: `${chapter.id}.s0` }], // wholesale verbatim leak — the gate exists to catch exactly this
  authorStance: "neutral-expository",
  quoted: [],
  notInBook: [],
});

/** Writer: claims → units, strictly from notes (no book text in context). */
export const syntheticWriter: Writer = async (notes) =>
  notes.claims.map((c, i) => ({
    title: c.text.split(/\s+/).slice(0, 6).join(" "),
    summary: c.text,
    objective: `explain: ${c.text.split(/\s+/).slice(0, 8).join(" ")}`,
    prerequisites: i === 0 ? [] : [`draft-${i - 1}`], // resolved to real ids at graph stage
    related: [],
    level: Math.min(6, 1 + Math.floor(c.text.length / 60)),
    estMinutes: 3 + Math.ceil(c.text.length / 200),
    mistakes: [],
    examples: [{ text: `own example for: ${c.text.split(/\s+/).slice(0, 5).join(" ")}` }],
    sources: [{ bookId: "", ...(c.locator ? { locator: c.locator } : {}) }],
  }));

// 8-gram overlap of a candidate text against the chapter
function ngramScore(candidate: string, chapterText: string, n = 8): number {
  const grams = (s: string) => {
    const w = s.toLowerCase().split(/\s+/).filter(Boolean);
    const out = new Set<string>();
    for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(" "));
    return out;
  };
  const cw = grams(chapterText);
  const dw = grams(candidate);
  if (dw.size === 0) return 0;
  let hit = 0;
  for (const g of dw) if (cw.has(g)) hit++;
  return hit / dw.size;
}

/** Gate: locator exists in chapter, examples are original, ≤40% 8-gram reuse. */
export const syntheticGate: Gatekeeper = async (chapter, drafts) => {
  const perUnit = drafts.map((d, i) => {
    const issues: string[] = [];
    const loc = d.sources[0]?.locator;
    const sentIdx = loc?.match(/\.s(\d+)$/)?.[1];
    const locatorFound = sentIdx === undefined ? false : Number(sentIdx) < sentences(chapter.content).length;
    if (!locatorFound) issues.push("LOCATOR_NOT_FOUND");
    const exampleOriginal = !chapter.content.includes(d.examples[0]?.text ?? "");
    if (!exampleOriginal) issues.push("EXAMPLE_FROM_BOOK");
    const score = ngramScore(`${d.title} ${d.summary}`, chapter.content);
    if (score > 0.4) issues.push("OVERLAP_HIGH");
    return { unitIndex: i, locatorFound, exampleOriginal, ngramScore: score, issues };
  });
  return {
    id: uuid(), bookId: "", chapterId: chapter.id,
    verdict: perUnit.every((u) => u.issues.length === 0) ? "pass" : "fail",
    ngramScore: Math.max(0, ...perUnit.map((u) => u.ngramScore)),
    perUnit, at: Date.now(),
  };
};

export const defaultReader: Reader = syntheticReader;
export const defaultWriter: Writer = syntheticWriter;
export const defaultGate: Gatekeeper = syntheticGate;

export interface HttpBookpipeOptions {
  url?: string | undefined;
  model?: string | undefined;
  apiKey?: string | undefined;
  timeoutMs?: number | undefined;
  env?: NodeJS.ProcessEnv | undefined;
}

function resolveBookpipeEndpoint(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const u = new URL(trimmed);
    if (u.pathname === "/" || u.pathname === "") {
      u.pathname = "/v1/chat/completions";
    } else if (u.pathname === "/v1" || u.pathname === "/v1/") {
      u.pathname = "/v1/chat/completions";
    }
    return u.toString();
  } catch {
    return trimmed;
  }
}

function stripJsonFence(s: string): string {
  return s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
}

/**
 * HTTP sidecar Reader (`BOOKPIPE_LLM_URL`) with automatic graceful fallback
 * to `syntheticReader` when the sidecar is unset, unreachable, or returns
 * malformed output.
 */
export function httpReader(optionsOrUrl?: HttpBookpipeOptions | string): Reader {
  const opts: HttpBookpipeOptions =
    typeof optionsOrUrl === "string" ? { url: optionsOrUrl } : (optionsOrUrl ?? {});
  return async (chapter) => {
    const env = opts.env ?? process.env;
    const rawUrl = opts.url ?? env.BOOKPIPE_LLM_URL ?? "";
    const endpoint = resolveBookpipeEndpoint(rawUrl);
    if (!endpoint) return syntheticReader(chapter);

    const model = opts.model ?? env.BOOKPIPE_LLM_MODEL ?? "bookpipe-local";
    const apiKey = opts.apiKey ?? env.SAITORY_BOOKPIPE_API_KEY ?? env.BOOKPIPE_API_KEY;
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (apiKey) headers.authorization = `Bearer ${apiKey}`;

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model,
          temperature: 0,
          stage: "reader",
          chapterId: chapter.id,
          messages: [
            {
              role: "system",
              content:
                "Extract telegraphic chapter notes as JSON: " +
                '{"claims":[{"text":"<=10 words","locator":"<chapterId>.s0"}],"authorStance":"string","quoted":[],"notInBook":[]}',
            },
            {
              role: "user",
              content: `chapterId=${chapter.id}\n\n${chapter.content}`,
            },
          ],
        }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
      });
      if (!res.ok) return syntheticReader(chapter);
      const body = (await res.json()) as {
        choices?: Array<{ message?: { content?: string }; text?: string }>;
        claims?: Array<{ text?: string; locator?: string }>;
        authorStance?: string;
        quoted?: Array<{ text?: string; locator?: string }>;
        notInBook?: string[];
      };
      const parsed = Array.isArray(body.claims)
        ? body
        : (JSON.parse(
            stripJsonFence(
              body.choices?.[0]?.message?.content ?? body.choices?.[0]?.text ?? "{}",
            ),
          ) as {
            claims?: Array<{ text?: string; locator?: string }>;
            authorStance?: string;
            quoted?: Array<{ text?: string; locator?: string }>;
            notInBook?: string[];
          });
      if (!Array.isArray(parsed.claims) || parsed.claims.length === 0) {
        return syntheticReader(chapter);
      }
      return {
        chapterId: chapter.id,
        claims: parsed.claims.slice(0, 12).map((c, i) => ({
          text: String(c.text ?? "").split(/\s+/).slice(0, 12).join(" "),
          locator: c.locator ? String(c.locator) : `${chapter.id}.s${i}`,
        })),
        authorStance: String(parsed.authorStance ?? "neutral-expository"),
        quoted: Array.isArray(parsed.quoted)
          ? parsed.quoted.map((q) => ({
              text: String(q.text ?? "").split(/\s+/).slice(0, 25).join(" "),
              ...(q.locator ? { locator: String(q.locator) } : {}),
            }))
          : [],
        notInBook: Array.isArray(parsed.notInBook) ? parsed.notInBook.map(String) : [],
      };
    } catch {
      return syntheticReader(chapter);
    }
  };
}

/**
 * Clean-room HTTP sidecar Writer (`BOOKPIPE_LLM_URL`) receiving ONLY
 * `WriterNotes` (never book text) with automatic graceful fallback to
 * `syntheticWriter` when the sidecar is unset, unreachable, or returns
 * malformed output.
 */
export function httpWriter(optionsOrUrl?: HttpBookpipeOptions | string): Writer {
  const opts: HttpBookpipeOptions =
    typeof optionsOrUrl === "string" ? { url: optionsOrUrl } : (optionsOrUrl ?? {});
  return async (notes, chapterId) => {
    const env = opts.env ?? process.env;
    const rawUrl = opts.url ?? env.BOOKPIPE_LLM_URL ?? "";
    const endpoint = resolveBookpipeEndpoint(rawUrl);
    if (!endpoint) return syntheticWriter(notes, chapterId);

    const model = opts.model ?? env.BOOKPIPE_LLM_MODEL ?? "bookpipe-local";
    const apiKey = opts.apiKey ?? env.SAITORY_BOOKPIPE_API_KEY ?? env.BOOKPIPE_API_KEY;
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (apiKey) headers.authorization = `Bearer ${apiKey}`;

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model,
          temperature: 0.2,
          stage: "writer",
          chapterId,
          notes,
          messages: [
            {
              role: "system",
              content:
                "Clean-room pedagogical writer: from telegraphic claims ONLY, emit a JSON array of UnitDraft objects " +
                '[{"title":"...","summary":"...","objective":"...","level":2,"estMinutes":4,"mistakes":[],"examples":[{"text":"..."}],"locator":"..."}]',
            },
            {
              role: "user",
              content: JSON.stringify(notes),
            },
          ],
        }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
      });
      if (!res.ok) return syntheticWriter(notes, chapterId);
      const body = (await res.json()) as {
        choices?: Array<{ message?: { content?: string }; text?: string }>;
        units?: unknown[];
      };
      const rawArr: unknown = Array.isArray(body)
        ? body
        : Array.isArray(body.units)
          ? body.units
          : JSON.parse(
              stripJsonFence(
                body.choices?.[0]?.message?.content ?? body.choices?.[0]?.text ?? "[]",
              ),
            );
      if (!Array.isArray(rawArr) || rawArr.length === 0) {
        return syntheticWriter(notes, chapterId);
      }
      return rawArr.map((item, i) => {
        const u = (item ?? {}) as Record<string, unknown>;
        const fallbackLoc = notes.claims[i]?.locator ?? `${chapterId}.s0`;
        const loc = typeof u.locator === "string" ? u.locator : fallbackLoc;
        const rawExamples = Array.isArray(u.examples) ? u.examples : [];
        const examples =
          rawExamples.length > 0
            ? rawExamples.map((e) =>
                typeof e === "string"
                  ? { text: e }
                  : { text: String((e as { text?: unknown })?.text ?? "") },
              )
            : [{ text: `own example for: ${String(u.title ?? `Unit ${i + 1}`)}` }];
        return {
          title: String(u.title ?? `Unit ${i + 1}`),
          summary: String(u.summary ?? notes.claims[i]?.text ?? ""),
          objective: String(u.objective ?? `explain: ${String(u.title ?? "")}`),
          prerequisites: i === 0 ? [] : [`draft-${i - 1}`],
          related: [],
          level: Math.min(6, Math.max(1, Number(u.level) || 2)),
          estMinutes: Math.max(1, Number(u.estMinutes) || 4),
          mistakes: Array.isArray(u.mistakes) ? u.mistakes.map(String) : [],
          examples,
          sources: [{ bookId: "", ...(loc ? { locator: loc } : {}) }],
        };
      });
    } catch {
      return syntheticWriter(notes, chapterId);
    }
  };
}

// ---------- orchestration ----------

export interface PipelineAgents {
  reader?: Reader; writer?: Writer; gate?: Gatekeeper;
  /** BC-8: provenance labels recorded in pipeline_jobs (default synthetic-*). */
  labels?: { reader: string; writer: string; gate: string };
  /** BC-8: external cost meter — its accrued costAcu is charged onto job rows. */
  meter?: { costAcu: number };
}

export async function runChapter(
  books: BookStore, us: UnitStore, bookId: string, chapterId: string,
  agents: PipelineAgents = {},
): Promise<{ notes: ChapterNotes; units: LearningUnit[]; report: GateReport }> {
  const book = books.bookById(bookId);
  if (!book) throw new Error("NOT_FOUND");
  const chapter = books.chaptersOf(bookId).find((c) => c.id === chapterId);
  if (!chapter) throw new Error("NOT_FOUND");
  const sidecarUrl = process.env.BOOKPIPE_LLM_URL;
  const reader = agents.reader ?? (sidecarUrl ? httpReader({ url: sidecarUrl }) : syntheticReader);
  const writer = agents.writer ?? (sidecarUrl ? httpWriter({ url: sidecarUrl }) : syntheticWriter);
  const gate = agents.gate ?? syntheticGate;
  const defaultModelLabel = sidecarUrl ? (process.env.BOOKPIPE_LLM_MODEL ?? "http-sidecar") : null;
  const labels = agents.labels ?? {
    reader: defaultModelLabel ? `${defaultModelLabel}-reader` : "synthetic-reader",
    writer: defaultModelLabel ? `${defaultModelLabel}-writer` : "synthetic-writer",
    gate: "synthetic-gate",
  };

  const job = (stage: PipelineJob["stage"], model: string, cost: number): PipelineJob =>
    ({ id: uuid(), bookId, chapterId, stage, model, status: "ok", costAcu: cost, at: Date.now() });
  let meterSeen = agents.meter ? agents.meter.costAcu : 0;
  // charge each job only what its own stage spent — the meter's costAcu is a
  // running total, so charging it verbatim would inflate cost quadratically
  const charge = (fallback: number) => {
    if (!agents.meter) return fallback;
    const now = agents.meter.costAcu;
    const delta = now - meterSeen;
    meterSeen = now;
    return delta;
  };

  const notes = await reader(chapter);
  us.putJob(job("reader", labels.reader, charge(1) || 1));
  // clean room: build a restricted view — quoted/notInBook never reach the writer
  const writerNotes: WriterNotes = {
    chapterId: notes.chapterId, claims: notes.claims, authorStance: notes.authorStance,
  };
  const drafts = await writer(writerNotes, chapter.id);
  us.putJob(job("writer", labels.writer, charge(2) || 2));
  const report = await gate(chapter, drafts, notes);
  report.bookId = bookId;
  us.putJob(job("gate", labels.gate, charge(1) || 1));
  us.putGate(report);

  const units: LearningUnit[] = drafts.map((d) => ({
    ...d, id: uuid(), bookId, ownerUserId: book.ownerUserId,
    sources: d.sources.map((s) => ({ ...s, bookId })),
    provenance: "ai-draft", status: "draft", createdAt: Date.now(),
  }));
  // resolve placeholder prerequisites to real ids in order
  units.forEach((u, i) => {
    u.prerequisites = i === 0 ? [] : [units[i - 1]!.id];
    us.putUnit(u);
  });
  return { notes, units, report };
}

/** All chapters of a book that have no gate report yet. */
export async function runBook(
  books: BookStore, us: UnitStore, bookId: string,
  agents: PipelineAgents = {},
): Promise<{ chapters: number; units: number; gates: number }> {
  const book = books.bookById(bookId);
  if (!book) throw new Error("NOT_FOUND");
  const gated = new Set(us.gatesOfBook(bookId).map((g) => g.chapterId));
  let units = 0, gates = 0;
  for (const ch of books.chaptersOf(bookId)) {
    if (gated.has(ch.id)) continue;
    const r = await runChapter(books, us, bookId, ch.id, agents);
    units += r.units.length;
    gates++;
  }
  book.status = "ready";
  books.updateBook(book);
  return { chapters: gated.size + gates, units, gates };
}
