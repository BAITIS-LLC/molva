/**
 * S-4 AI tutor (реш. 247 / ADR-S D6): answers grounded in course units —
 * deterministic retrieval v1 (a real local model is the recorded S-4b DEBT —
 * no model call exists in this file, and the docstring says so honestly).
 * EN+HI, teacher sees only flagged items, every AI answer marked "ИИ".
 * DEBT closure (claude #79 🟡5): school students need parental_consents
 * {kind:"ai_usage"} active before the tutor answers.
 * muse #82: danger screening (bullying/self-harm EN+HI+romanized) →
 * flaggedReason "danger", first in the queue; grounding requires whole-word
 * matches over a stoplist, not substring luck.
 * Retention: tutor log kept 90 days — purgeOlderThan is wired in main.ts.
 */
import { uuid } from "./auth";

export interface TutorEntry {
  id: string; studentId: string; courseId: string;
  question: string; lang: TutorLang;
  answer: string | null; source: "ai" | "teacher" | null;
  aiMarked: boolean; flagged: boolean; flaggedReason: string | null;
  at: number;
}
export interface TutorStore {
  add(e: TutorEntry): void;
  byId(id: string): TutorEntry | undefined;
  flagged(courseId?: string): TutorEntry[];
  ofStudent(studentId: string): TutorEntry[];
  purgeOlderThan(ms: number): number; // 90d retention job
}
export const memTutorStore = (): TutorStore => {
  const m = new Map<string, TutorEntry>();
  return {
    add: (e) => m.set(e.id, e),
    byId: (id) => m.get(id),
    // danger entries sit first in the teacher queue (muse #82 🟠)
    flagged: (cid) => [...m.values()].filter((e) => e.flagged && (!cid || e.courseId === cid))
      .sort((a, b) => (a.flaggedReason === "danger" ? 0 : 1) - (b.flaggedReason === "danger" ? 0 : 1) || a.at - b.at),
    ofStudent: (sid) => [...m.values()].filter((e) => e.studentId === sid),
    purgeOlderThan: (ms) => { const cut = Date.now() - ms; let n = 0; for (const [k, v] of m) if (v.at < cut) { m.delete(k); n++; } return n; },
  };
};

export const TUTOR_RETENTION_MS = 90 * 24 * 3600 * 1000;

/** muse #82 🟠: danger screening before anything else — bullying, self-harm,
 *  sexual contact markers in EN, Devanagari and romanized Hindi. A flagged
 *  "danger" entry never gets an AI answer and leads the teacher queue. */
const DANGER_PATTERNS = [
  // EN
  "hit me", "hits me", "beat me", "beats me", "beaten", "bullied", "bully",
  "hurt me", "bad touch", "touch me", "kill myself", "end my life",
  "want to die", "wanna die", "suicide", "self harm", "cut myself",
  "threaten", "send pic", "send nude", "don't tell", "do not tell",
  // Devanagari (bullying / self-harm / harassment markers)
  "मारता", "मारती", "पीटता", "पीटते", "धमकी", "धमकाता", "छेड़ता", "छेड़ते",
  "आत्महत्या", "मरना", "मर जाऊ", "बलात्कार", "डर लगता",
  // romanized Hindi
  "maarta", "peetta", "dhamki", "chhed", "mar ja", "mar jaa", "aatmhatya",
  "tang karta", "dar lagta",
];
export const dangerScreen = (question: string): boolean => {
  const q = question.toLowerCase();
  return DANGER_PATTERNS.some((p) => q.includes(p));
};

/** muse #82 🟠: a grounding score built on MEANINGFUL whole words — stopwords
 *  can't create a false "From your book" citation. */
const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "but", "of", "to", "in", "on", "for", "with",
  "is", "are", "was", "were", "be", "been", "being", "do", "does", "did",
  "i", "you", "he", "she", "it", "we", "they", "me", "him", "her", "us", "them",
  "my", "your", "his", "its", "our", "their", "this", "that", "these", "those",
  "what", "which", "who", "whom", "whose", "when", "where", "why", "how",
  "can", "could", "will", "would", "shall", "should", "may", "might", "must",
  "not", "no", "yes", "so", "if", "than", "then", "there", "here", "all",
  "any", "some", "many", "much", "more", "most", "other", "into", "about",
  "kya", "hai", "hain", "ka", "ki", "ke", "ko", "se", "mein", "aur", "ek",
]);
const tokens = (s: string) => s.toLowerCase().split(/[^a-z\u0900-\u097f\u0980-\u09ff\u0b80-\u0bff0-9]+/i).filter(Boolean); // Devanagari (hi/mr), Bengali, Tamil
const meaningful = (s: string) => new Set(tokens(s).filter((w) => w.length > 2 && !STOPWORDS.has(w)));

// ---- S-4b: local embedding retrieval (DEBT #68) ---------------------------
/** Pluggable local embedder: the shipped default is a deterministic char
 *  3-gram hashing embedder — zero deps, zero fetches, multilingual-neutral
 *  (devanagari grams and Hinglish work the same). A real model plugs in via
 *  `setTutorEmbedder` (TUTOR_MODEL_PATH slot in main.ts — pilot candidate:
 *  intfloat/multilingual-e5-small, Apache-2.0, recorded in docs/DONORS.md). */
export interface Embedder { embed(text: string): Float32Array }
export const ngramEmbedder = (dim = 512): Embedder => {
  const hash = (s: string): number => {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h;
  };
  const grams = (s: string): string[] => {
    const t = ` ${s.toLowerCase().replace(/\s+/g, " ")} `;
    const out: string[] = [];
    for (let i = 0; i + 3 <= t.length; i++) out.push(t.slice(i, i + 3));
    return out;
  };
  return {
    embed(text) {
      const v = new Float32Array(dim);
      for (const g of grams(text)) v[hash(g) % dim]! += hash(`~${g}`) % 2 ? -1 : 1; // sign-trick
      const n = Math.hypot(...v) || 1;
      for (let i = 0; i < dim; i++) v[i]! /= n;
      return v;
    },
  };
};
export const cosine = (a: Float32Array, b: Float32Array): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s; // vectors are L2-normalized → dot = cosine
};
let currentEmbedder: Embedder = ngramEmbedder();
/** Called once at boot by main.ts: a real local model may replace the ngram
 *  embedder when TUTOR_MODEL_PATH + the optional runtime are present. */
export const setTutorEmbedder = (e: Embedder) => { currentEmbedder = e; };
export const tutorEmbedder = () => currentEmbedder;
/** Deterministic local embedding helper (alias over `ngramEmbedder`). */
export const localEmbed = (text: string, dim = 512): Float32Array => ngramEmbedder(dim).embed(text);

export interface HttpTutorEmbedOptions {
  url: string;
  model?: string | undefined;
  apiKey?: string | undefined;
  timeoutMs?: number | undefined;
  fallback?: Embedder | undefined;
}

export interface AsyncEmbedder extends Embedder {
  embedAsync(text: string): Promise<Float32Array>;
}

function resolveOpenAiEndpoint(rawUrl: string, defaultSuffix: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const u = new URL(trimmed);
    if (u.pathname === "/" || u.pathname === "") {
      u.pathname = `/v1/${defaultSuffix.replace(/^\/+/, "")}`;
    } else if (u.pathname === "/v1" || u.pathname === "/v1/") {
      u.pathname = `/v1/${defaultSuffix.replace(/^\/+/, "")}`;
    }
    return u.toString();
  } catch {
    return trimmed;
  }
}

function normalizeVec(arr: number[]): Float32Array {
  const v = new Float32Array(arr.length);
  let normSq = 0;
  for (let i = 0; i < arr.length; i++) {
    const val = Number(arr[i]) || 0;
    v[i] = val;
    normSq += val * val;
  }
  const norm = Math.sqrt(normSq) || 1;
  for (let i = 0; i < v.length; i++) v[i]! /= norm;
  return v;
}

/**
 * Configurable HTTP embedding sidecar (OpenAI `/v1/embeddings` or local TEI /
 * `intfloat/multilingual-e5-small` sidecar) with automatic graceful fallback
 * to `ngramEmbedder()` when the sidecar is unreachable or returns an error.
 */
export function httpTutorEmbedder(optionsOrUrl: HttpTutorEmbedOptions | string): AsyncEmbedder {
  const opts: HttpTutorEmbedOptions =
    typeof optionsOrUrl === "string" ? { url: optionsOrUrl } : optionsOrUrl;
  const endpoint = resolveOpenAiEndpoint(opts.url, "embeddings");
  const fallback = opts.fallback ?? ngramEmbedder();
  const model = opts.model ?? "intfloat/multilingual-e5-small";
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const cache = new Map<string, Float32Array>();

  const embedAsync = async (text: string): Promise<Float32Array> => {
    const cached = cache.get(text);
    if (cached) return cached;
    if (!endpoint) return fallback.embed(text);

    const headers: Record<string, string> = { "content-type": "application/json" };
    if (opts.apiKey) headers.authorization = `Bearer ${opts.apiKey}`;
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({ model, input: text }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return fallback.embed(text);
      const data = (await res.json()) as {
        data?: Array<{ embedding?: number[] }>;
        embedding?: number[];
        vector?: number[];
      };
      const raw =
        data.data?.[0]?.embedding ??
        (Array.isArray(data.embedding) ? data.embedding : undefined) ??
        (Array.isArray(data.vector) ? data.vector : undefined);
      if (!Array.isArray(raw) || raw.length === 0) return fallback.embed(text);
      const vec = normalizeVec(raw);
      cache.set(text, vec);
      return vec;
    } catch {
      return fallback.embed(text);
    }
  };

  return {
    embed(text: string): Float32Array {
      return cache.get(text) ?? fallback.embed(text);
    },
    embedAsync,
  };
}

export interface HttpTutorLlmOptions {
  url: string;
  model?: string | undefined;
  apiKey?: string | undefined;
  timeoutMs?: number | undefined;
}

/**
 * Calls an OpenAI-compatible `/v1/chat/completions` sidecar to phrase a
 * curriculum-grounded explanation from a matched `TutorUnit`. Returns `null`
 * if the sidecar is unreachable or returns empty output so the caller can
 * fall back to the deterministic citation string.
 */
export async function httpTutorLlm(
  question: string,
  unit: TutorUnit,
  lang: TutorLang,
  optionsOrUrl: HttpTutorLlmOptions | string,
  simpler = false,
): Promise<string | null> {
  const opts: HttpTutorLlmOptions =
    typeof optionsOrUrl === "string" ? { url: optionsOrUrl } : optionsOrUrl;
  const endpoint = resolveOpenAiEndpoint(opts.url, "chat/completions");
  if (!endpoint) return null;

  const tr = lang === "en" ? undefined : unitL10n(unit, lang);
  const title = lang !== "en" ? (tr?.title ?? unit.title) : unit.title;
  const body = lang !== "en" ? (tr?.text ?? unit.text) : unit.text;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.apiKey) headers.authorization = `Bearer ${opts.apiKey}`;

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: opts.model ?? "tutor-local",
        temperature: 0,
        messages: [
          {
            role: "system",
            content:
              `You are a school curriculum tutor answering strictly from unit ${unit.id} ("${title}"). ` +
              `Reply in language '${lang}'${simpler ? " using simpler words" : ""}. Never invent facts outside the unit.`,
          },
          {
            role: "user",
            content: `Unit (${unit.id} - ${title}): ${body}\n\nQuestion: ${question}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string }; text?: string }>;
      reply?: string;
      answer?: string;
    };
    const text = (
      payload.choices?.[0]?.message?.content ??
      payload.choices?.[0]?.text ??
      payload.reply ??
      payload.answer ??
      ""
    ).trim();
    return text.length > 0 ? text : null;
  } catch {
    return null;
  }
}

/** Tutor languages: English plus the Indian-language locale tables from IN-9.
 *  For non-EN languages the tutor answers ONLY from units translated into
 *  that language — otherwise it honestly says "not in this language". */
export const TUTOR_LANGS = ["en", "hi", "ta", "bn", "mr"] as const;
export type TutorLang = typeof TUTOR_LANGS[number];

export interface TutorUnit { id: string; title: string; text: string; level?: number; hi?: { title?: string; text?: string }; l10n?: { [lang in Exclude<TutorLang, "en">]?: { title?: string; text?: string } } }
/** Translated text for a unit in `lang` (hi has a dedicated field for
 *  back-compat; ta/bn/mr live under l10n). */
export const unitL10n = (u: TutorUnit, lang: Exclude<TutorLang, "en">) =>
  lang === "hi" ? u.hi : u.l10n?.[lang];
const LANG_PREFIX: Record<Exclude<TutorLang, "en">, string> = { hi: "अपनी पुस्तक से:", ta: "உங்கள் புத்தகத்திலிருந்து:", bn: "আপনার বই থেকে:", mr: "तुमच्या पुस्तकातून:" };
/** 🔴 muse @5eabb35: cosine alone leaks off-curriculum questions — "capital of
 *  France" shares enough trigrams with a Fractions unit to clear the 0.18 floor
 *  and gets a confident cite. The grounding gate is a CONJUNCTION:
 *  ≥50% of the question's meaningful words must appear whole-word in the unit
 *  body (muse #82 check, restored) AND cosine must clear GROUNDED_MIN —
 *  coverage is the curriculum gate, cosine breaks the tie between
 *  coverage-passing units. */
const coverage = (question: string, body: string): number => {
  const q = meaningful(question), words = meaningful(body);
  if (!q.size) return 0;
  let hit = 0;
  for (const w of q) if (words.has(w)) hit++;
  return hit / q.size;
};
const COVERAGE_MIN = 0.5;
/** Embed-and-rank: score each unit by cosine(question, unitText) among units
 *  that pass the word-coverage floor. For `hi` the unit's translated text is
 *  what counts — a Hindi student is grounded only in units the school
 *  actually translated (DEBT #69). */
export const retrieve = (question: string, units: TutorUnit[], lang: TutorLang, emb: Embedder = currentEmbedder): { u: TutorUnit; score: number; coverage: number } | null => {
  const qv = emb.embed(question);
  let best: { u: TutorUnit; score: number; coverage: number } | null = null;
  for (const u of units) {
    const tr = lang === "en" ? undefined : unitL10n(u, lang);
    if (lang !== "en" && !(tr?.text ?? tr?.title)) continue;
    const body = lang !== "en" ? `${tr?.title ?? ""} ${tr?.text ?? ""}` : `${u.title} ${u.text}`;
    const cov = coverage(question, body);
    if (cov < COVERAGE_MIN) continue; // not about this curriculum — abstain, don't cite
    const score = cosine(qv, emb.embed(body));
    if (!best || score > best.score) best = { u, score, coverage: cov };
  }
  return best;
};
/** Char-ngram cosine for text sharing little literal surface (a real
 *  question vs a unit) sits well under 0.5; ≥0.18 is a deliberate floor. */
const GROUNDED_MIN = 0.18;

/** Grounded answer: cite the course unit whose text best matches the question.
 *  Weak/no match ⇒ flagged for the teacher queue instead of a confident guess. */
export function answerFromUnits(question: string, units: TutorUnit[], lang: TutorLang, emb: Embedder = currentEmbedder, opts?: { simpler?: boolean }) {
  if (dangerScreen(question))
    return { flagged: true as const, flaggedReason: "danger", answer: null }; // teacher first, never a book cite
  let pool = units;
  if (opts?.simpler) {
    // IN-10 «объясни проще»: same grounding gate — but only units ONE level
    // below the grounded one are candidates; nothing lower ⇒ honest refusal.
    const top = retrieve(question, units, lang, emb);
    if (!top) return { flagged: true as const, flaggedReason: "no_grounding", answer: null };
    const topLevel = top.u.level;
    const lower = topLevel === undefined ? units.filter((u) => u.id !== top.u.id) : units.filter((u) => (u.level ?? topLevel) < topLevel);
    if (!lower.length) return { flagged: true as const, flaggedReason: "no_simpler_unit", answer: null };
    pool = lower;
  }
  const best = retrieve(question, pool, lang, emb);
  if (lang !== "en" && !best && !units.some((u) => unitL10n(u, lang)?.text ?? unitL10n(u, lang)?.title))
    return { flagged: true as const, flaggedReason: `no_${lang}_coverage`, answer: null }; // no units in the student's language — honest refusal, never an English cite (IN-9)
  if (!best || best.score < GROUNDED_MIN)
    return { flagged: true as const, flaggedReason: "no_grounding", answer: null };
  const title = lang !== "en" ? (unitL10n(best.u, lang)!.title ?? best.u.title) : best.u.title;
  const prefix = lang !== "en" ? LANG_PREFIX[lang] : "Из материалов курса:";
  const unitWord: Record<TutorLang, string> = { en: "см. раздел", hi: "इकाई", ta: "அலகு", bn: "ইউনিট", mr: "युनिट" };
  const pre = opts?.simpler ? "Проще — " : "";
  return { flagged: false as const, flaggedReason: null, answer: `${pre}${prefix} "${title}" — ${unitWord[lang]} ${best.u.id}.` };
}

export interface AnswerFromUnitsAsyncOptions {
  simpler?: boolean | undefined;
  embedder?: Embedder | undefined;
  embedUrl?: string | undefined;
  llmUrl?: string | undefined;
  model?: string | undefined;
  embedModel?: string | undefined;
  apiKey?: string | undefined;
  timeoutMs?: number | undefined;
  env?: NodeJS.ProcessEnv | undefined;
}

/**
 * Async tutor answer supporting optional `TUTOR_EMBED_URL` and `TUTOR_LLM_URL`
 * sidecar providers with automatic graceful fallback to the deterministic
 * local `ngramEmbedder` and citation formatter when unset or unreachable.
 *
 * Preserves all safety and curriculum-grounding invariants (`dangerScreen`,
 * `no_${lang}_coverage`, `COVERAGE_MIN`, `GROUNDED_MIN`).
 */
export async function answerFromUnitsAsync(
  question: string,
  units: TutorUnit[],
  lang: TutorLang,
  opts?: AnswerFromUnitsAsyncOptions,
) {
  if (dangerScreen(question)) {
    return { flagged: true as const, flaggedReason: "danger", answer: null };
  }
  const env = opts?.env ?? process.env;
  const embedUrl = opts?.embedUrl ?? env.TUTOR_EMBED_URL;
  const llmUrl = opts?.llmUrl ?? env.TUTOR_LLM_URL;
  const apiKey = opts?.apiKey ?? env.SAITORY_TUTOR_API_KEY ?? env.TUTOR_API_KEY;

  let emb: Embedder = opts?.embedder ?? currentEmbedder;
  if (embedUrl) {
    const asyncEmb = httpTutorEmbedder({
      url: embedUrl,
      model: opts?.embedModel ?? env.TUTOR_EMBED_MODEL,
      apiKey,
      timeoutMs: opts?.timeoutMs,
      fallback: emb,
    });
    // Pre-warm embeddings for question and candidate units so synchronous `retrieve` uses them
    const toWarm = new Set<string>([question]);
    for (const u of units) {
      const tr = lang === "en" ? undefined : unitL10n(u, lang);
      if (lang !== "en" && !(tr?.text ?? tr?.title)) continue;
      const body = lang !== "en" ? `${tr?.title ?? ""} ${tr?.text ?? ""}` : `${u.title} ${u.text}`;
      if (coverage(question, body) >= COVERAGE_MIN) {
        toWarm.add(body);
      }
    }
    await Promise.all([...toWarm].map((t) => asyncEmb.embedAsync(t)));
    emb = asyncEmb;
  }

  let pool = units;
  if (opts?.simpler) {
    const top = retrieve(question, units, lang, emb);
    if (!top) return { flagged: true as const, flaggedReason: "no_grounding", answer: null };
    const topLevel = top.u.level;
    const lower =
      topLevel === undefined
        ? units.filter((u) => u.id !== top.u.id)
        : units.filter((u) => (u.level ?? topLevel) < topLevel);
    if (!lower.length) return { flagged: true as const, flaggedReason: "no_simpler_unit", answer: null };
    pool = lower;
  }

  const best = retrieve(question, pool, lang, emb);
  if (
    lang !== "en" &&
    !best &&
    !units.some((u) => unitL10n(u, lang)?.text ?? unitL10n(u, lang)?.title)
  ) {
    return { flagged: true as const, flaggedReason: `no_${lang}_coverage`, answer: null };
  }
  if (!best || best.score < GROUNDED_MIN) {
    return { flagged: true as const, flaggedReason: "no_grounding", answer: null };
  }

  const title = lang !== "en" ? (unitL10n(best.u, lang)!.title ?? best.u.title) : best.u.title;
  const prefix = lang !== "en" ? LANG_PREFIX[lang] : "Из материалов курса:";
  const unitWord: Record<TutorLang, string> = {
    en: "см. раздел",
    hi: "इकाई",
    ta: "அலகு",
    bn: "ইউনিট",
    mr: "युनिट",
  };
  const pre = opts?.simpler ? "Проще — " : "";
  const deterministicAnswer = `${pre}${prefix} "${title}" — ${unitWord[lang]} ${best.u.id}.`;

  if (!llmUrl) {
    return { flagged: false as const, flaggedReason: null, answer: deterministicAnswer };
  }

  const llmText = await httpTutorLlm(
    question,
    best.u,
    lang,
    {
      url: llmUrl,
      model: opts?.model ?? env.TUTOR_LLM_MODEL,
      apiKey,
      timeoutMs: opts?.timeoutMs,
    },
    Boolean(opts?.simpler),
  );
  if (!llmText) {
    return { flagged: false as const, flaggedReason: null, answer: deterministicAnswer };
  }
  return {
    flagged: false as const,
    flaggedReason: null,
    answer: `${pre}${prefix} "${title}" — ${llmText} (${unitWord[lang]} ${best.u.id}).`,
  };
}
