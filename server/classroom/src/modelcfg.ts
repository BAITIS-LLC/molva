/**
 * BC-8 — real models for "Курс из книги" (ADR-BC D8 model policy):
 * external LLMs run ONLY under the author's own key, with explicit consent
 * to send book text, under a per-run budget. Key material is never stored —
 * `keyEnv` names an env var resolved at call time; without it the pipeline
 * refuses (KEY_MISSING), it does not silently fall back to synthetic agents.
 */
import type { BookChapter } from "./books";
import type { ChapterNotes, UnitDraft, Reader, Writer, Gatekeeper } from "./bookpipe";
import { syntheticGate } from "./bookpipe";

// ---------- author model config (one row per owner) ----------

export interface AuthorModel {
  ownerUserId: string;
  provider: "openai-compatible";     // extensible: anthropic-compatible later
  endpoint: string;                  // e.g. https://api.openai.com/v1 or a local llama server
  model: string;                     // e.g. gpt-4o-mini, llama3.1
  keyEnv: string;                    // NAME of the env var holding the key — value never stored
  textSendConsent: boolean;          // explicit: book text may leave the server
  consentedAt: number | null;
  maxCallsPerRun: number;            // budget caps
  maxCharsPerRun: number;            // prompt+completion chars per run
  updatedAt: number;
}

export class Meter {
  calls = 0;
  chars = 0;
  constructor(private maxCalls: number, private maxChars: number) {}
  /** Reserve one call + prompt chars BEFORE contacting the provider — the
   *  capped call must never go out on the author's billed key. */
  reserve(charsIn: number) {
    if (this.calls + 1 > this.maxCalls || this.chars + charsIn > this.maxChars) throw new Error("BUDGET_EXCEEDED");
    this.calls++;
    this.chars += charsIn;
  }
  /** Charge completion chars after the call (may still exceed the cap → run fails). */
  settle(charsOut: number) {
    this.chars += charsOut;
    if (this.chars > this.maxChars) throw new Error("BUDGET_EXCEEDED");
  }
  get costAcu() { return Math.max(1, Math.ceil(this.chars / 2000)); } // cheap proxy unit
}

export interface LlmProvider {
  name(): string;
  /** One chat completion; the provider itself must NOT meter — call `meter` in the caller. */
  chat(system: string, user: string): Promise<string>;
}

/** OpenAI-compatible POST {endpoint}/chat/completions. Works for hosted APIs
 *  and local servers (llama.cpp/ollama /v1). apiKey may be "" for local. */
export function openAiCompatible(cfg: { endpoint: string; model: string; apiKey: string }): LlmProvider {
  const base = cfg.endpoint.replace(/\/+$/, "");
  return {
    name: () => `openai-compatible:${cfg.model}@${new URL(base).hostname}`,
    chat: async (system, user) => {
      const r = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}) },
        body: JSON.stringify({
          model: cfg.model, temperature: 0.2,
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
          response_format: { type: "json_object" },
        }),
        signal: AbortSignal.timeout(60_000),
      });
      if (!r.ok) throw new Error(`MODEL_HTTP_${r.status}`);
      const data = (await r.json()) as { choices?: { message?: { content?: string } }[] };
      const content = data.choices?.[0]?.message?.content;
      if (!content) throw new Error("MODEL_EMPTY");
      return content;
    },
  };
}

// ---------- real agents behind the same interfaces ----------

const JSON_ONLY = "You are a curriculum reader. Reply with a single JSON object only — no prose, no markdown fences.";

/** Real reader: sees the chapter text, emits telegraphic notes (claims ≤12 words, locators). */
export function llmReader(provider: LlmProvider, meter: Meter): Reader {
  return async (chapter: BookChapter): Promise<ChapterNotes> => {
    const user = `Extract study notes from this chapter as JSON:
{"claims":[{"text":"≤12-word claim","locator":"${chapter.id}.s<sentence index>"}], "authorStance":"...", "quoted":[{"text":"literal quote ≤25 words","locator":"..."}], "notInBook":["term not actually in the text"]}

CHAPTER:
${chapter.content.slice(0, 16000)}`;
    meter.reserve(user.length);
    const out = await provider.chat(JSON_ONLY, user);
    meter.settle(out.length);
    const j = JSON.parse(out) as Partial<ChapterNotes>;
    return {
      chapterId: chapter.id,
      claims: (j.claims ?? []).slice(0, 16).map((c) => ({ text: String(c.text ?? "").split(/\s+/).slice(0, 12).join(" "), ...(c.locator ? { locator: String(c.locator) } : {}) })),
      authorStance: String(j.authorStance ?? "neutral"),
      quoted: (j.quoted ?? []).map((q) => ({ text: String(q.text ?? "").split(/\s+/).slice(0, 25).join(" "), ...(q.locator ? { locator: String(q.locator) } : {}) })),
      notInBook: (j.notInBook ?? []).map(String),
    };
  };
}

/** Real writer: clean room — input is WriterNotes only (claims + stance, NO book text). */
export function llmWriter(provider: LlmProvider, meter: Meter): Writer {
  return async (notes): Promise<UnitDraft[]> => {
    const user = `You are a course writer. You have ONLY the notes below — never the source text. Write original learning units as JSON:
{"units":[{"title":"...","summary":"...","objective":"Bloom-verb outcome","prerequisites":[],"related":[],"level":1..6,"estMinutes":N,"mistakes":["common misconception"],"examples":[{"text":"fresh, invented example"}],"sources":[{"bookId":"","locator":"<reuse note locator>"}]}]}

NOTES: ${JSON.stringify(notes)}`;
    meter.reserve(user.length);
    const out = await provider.chat(JSON_ONLY, user);
    meter.settle(out.length);
    const j = JSON.parse(out) as { units?: Partial<UnitDraft>[] };
    return (j.units ?? []).map((u, i) => ({
      title: String(u.title ?? `Unit ${i + 1}`).slice(0, 200),
      summary: String(u.summary ?? "").slice(0, 1000),
      objective: String(u.objective ?? "understand"),
      prerequisites: (u.prerequisites ?? []).map(String),
      related: (u.related ?? []).map(String),
      level: Math.min(6, Math.max(1, Number(u.level ?? 1) || 1)),
      estMinutes: Math.min(30, Math.max(1, Number(u.estMinutes ?? 5) || 5)),
      mistakes: (u.mistakes ?? []).map(String),
      examples: (u.examples ?? []).map((e) => ({ text: String(e.text ?? "").slice(0, 500) })),
      sources: (u.sources ?? []).map((s) => ({ bookId: "", ...(s.locator ? { locator: String(s.locator) } : {}) })),
    }));
  };
}

// ---------- resolution ----------

export type BookStoreWithModels = {
  authorModelOf(ownerUserId: string): AuthorModel | undefined;
};

/** Which agents the pipeline runs for this owner:
 *  - no config → synthetic (dev)
 *  - config without consent → CONSENT_REQUIRED
 *  - config + consent + missing key env → KEY_MISSING (unless endpoint is localhost)
 *  - config + consent + key → real LLM reader/writer + deterministic gate */
export function resolveAgents(
  store: BookStoreWithModels, ownerUserId: string, env: NodeJS.ProcessEnv = process.env,
): { agents: { reader?: Reader; writer?: Writer; gate?: Gatekeeper }; labels: { reader: string; writer: string; gate: string }; meter?: Meter; real: boolean } {
  const cfg = store.authorModelOf(ownerUserId);
  if (!cfg)
    return { agents: {}, labels: { reader: "synthetic-reader", writer: "synthetic-writer", gate: "synthetic-gate" }, real: false };
  if (!cfg.textSendConsent) throw new Error("CONSENT_REQUIRED");
  // defense in depth: a config written before the namespace rule could still
  // point keyEnv at a server secret — refuse it before env is ever read
  if (!KEY_ENV_RE.test(cfg.keyEnv)) throw new Error("BAD_KEY_ENV");
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(cfg.endpoint);
  const apiKey = isLocal ? "" : (env[cfg.keyEnv] ?? "");
  if (!isLocal && !apiKey) throw new Error("KEY_MISSING");
  if (cfg.provider !== "openai-compatible") throw new Error("PROVIDER_UNSUPPORTED");
  const provider = openAiCompatible({ endpoint: cfg.endpoint, model: cfg.model, apiKey });
  const meter = new Meter(cfg.maxCallsPerRun, cfg.maxCharsPerRun);
  const name = provider.name();
  return {
    agents: { reader: llmReader(provider, meter), writer: llmWriter(provider, meter), gate: syntheticGate },
    labels: { reader: name, writer: name, gate: "synthetic-gate" },
    meter, real: true,
  };
}

/** keyEnv must live in the SAITORY_ namespace — otherwise a teacher could name
 *  any server env var (DATABASE_URL, SESSION_SECRET, …) and have its value sent
 *  as a Bearer token to an endpoint they control. The prefix is the boundary. */
export const KEY_ENV_RE = /^SAITORY_[A-Z0-9_]{3,58}$/;
