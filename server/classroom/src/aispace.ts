/** SP-4 AI space (ADR-SP D4): prompt playground behind consent + class budget.
 *  - Consent: `ai_usage` must be active on the caller (parent grants for
 *    minors via the same /consents path).
 *  - Budget: `space.config.aiBudgetAcu` is the per-course cap; every call
 *    costs 1 ACU (synthetic model). Exhausted => AI_BUDGET_EXHAUSTED.
 *  - Privacy: the teacher sees only aggregate spend — never prompts. */
import { randomUUID } from "node:crypto";
import type { Space } from "./spaces";
import type { Store, User } from "./store";

/** Adult self-consent to ai_usage (реш. 246: all users are 18+; disabled
 *  accounts can't consent either). */
export function selfConsent(store: Store, user: User): void {
  if (user.status !== "active") throw new Error("ACCOUNT_DISABLED");
  store.putConsent({
    id: randomUUID(), subjectUserId: user.id, grantedByUserId: user.id,
    kind: "ai_usage", grantedAt: Date.now(), revokedAt: null,
  });
}

export interface AiCall {
  id: string; spaceId: string; courseId: string; userId: string;
  prompt: string; reply: string; acuCost: number; at: number;
}
export interface AiCallStore {
  add: (c: AiCall) => void;
  callsOf: (courseId: string) => AiCall[];
  spentOn: (courseId: string) => number;
}
let seq = 0;
export function memAiCallStore(): AiCallStore {
  const calls: AiCall[] = [];
  return {
    add: (c) => void calls.push(c),
    callsOf: (c) => calls.filter((x) => x.courseId === c),
    spentOn: (c) => calls.filter((x) => x.courseId === c).reduce((a, x) => a + x.acuCost, 0),
  };
}

export const AI_CALL_COST = 1;
export const AI_DEFAULT_BUDGET = 25;

/** Synthetic playground reply — deterministic, no external calls ever. */
export function syntheticReply(prompt: string): string {
  const p = prompt.trim().slice(0, 120);
  return `[synthetic] ${p.split("").reverse().join("")}`;
}

export interface HttpAiSpaceOptions {
  url?: string | undefined;
  model?: string | undefined;
  apiKey?: string | undefined;
  timeoutMs?: number | undefined;
  env?: NodeJS.ProcessEnv | undefined;
}

function resolveAiSpaceEndpoint(rawUrl: string): string {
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

/**
 * Calls an OpenAI-compatible HTTP sidecar (`AISPACE_LLM_URL`) and gracefully
 * falls back to `syntheticReply(prompt)` if unset or unreachable.
 */
export async function httpAiSpaceReply(
  prompt: string,
  optionsOrUrl?: HttpAiSpaceOptions | string,
): Promise<string> {
  const opts: HttpAiSpaceOptions =
    typeof optionsOrUrl === "string" ? { url: optionsOrUrl } : (optionsOrUrl ?? {});
  const env = opts.env ?? process.env;
  const rawUrl = opts.url ?? env.AISPACE_LLM_URL ?? "";
  const endpoint = resolveAiSpaceEndpoint(rawUrl);
  if (!endpoint) return syntheticReply(prompt);

  const model = opts.model ?? env.AISPACE_LLM_MODEL ?? "aispace-local";
  const apiKey = opts.apiKey ?? env.SAITORY_AISPACE_API_KEY ?? env.AISPACE_API_KEY;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (apiKey) headers.authorization = `Bearer ${apiKey}`;

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
    });
    if (!res.ok) return syntheticReply(prompt);
    const body = (await res.json()) as {
      choices?: Array<{ message?: { content?: string }; text?: string }>;
      reply?: string;
    };
    const text = (
      body.choices?.[0]?.message?.content ??
      body.choices?.[0]?.text ??
      body.reply ??
      ""
    ).trim();
    return text.length > 0 ? text : syntheticReply(prompt);
  } catch {
    return syntheticReply(prompt);
  }
}

export function aiSpaceCall(space: Space, calls: AiCallStore, userId: string, hasAiConsent: boolean, prompt: string): { reply: string; budgetLeft: number } {
  if (space.kind !== "ai") throw new Error("BAD_KIND");
  if (!hasAiConsent) throw new Error("CONSENT_REQUIRED");
  const budget = Number(space.config.aiBudgetAcu ?? AI_DEFAULT_BUDGET);
  const spent = calls.spentOn(space.courseId); // class budget — all students share the course pool
  if (spent + AI_CALL_COST > budget) throw new Error("AI_BUDGET_EXHAUSTED");
  const reply = syntheticReply(prompt);
  calls.add({ id: `aic-${Date.now().toString(36)}-${++seq}`, spaceId: space.id, courseId: space.courseId, userId, prompt, reply, acuCost: AI_CALL_COST, at: Date.now() });
  return { reply, budgetLeft: budget - spent - AI_CALL_COST };
}

/**
 * Async variant of `aiSpaceCall` supporting `AISPACE_LLM_URL` (or `space.config.llmUrl`)
 * with automatic graceful fallback to `syntheticReply(prompt)`.
 */
export async function aiSpaceCallAsync(
  space: Space,
  calls: AiCallStore,
  userId: string,
  hasAiConsent: boolean,
  prompt: string,
  opts?: HttpAiSpaceOptions,
): Promise<{ reply: string; budgetLeft: number }> {
  if (space.kind !== "ai") throw new Error("BAD_KIND");
  if (!hasAiConsent) throw new Error("CONSENT_REQUIRED");
  const budget = Number(space.config.aiBudgetAcu ?? AI_DEFAULT_BUDGET);
  const spent = calls.spentOn(space.courseId);
  if (spent + AI_CALL_COST > budget) throw new Error("AI_BUDGET_EXHAUSTED");

  const env = opts?.env ?? process.env;
  const cfgUrl =
    opts?.url ??
    (typeof space.config.llmUrl === "string" ? space.config.llmUrl : undefined) ??
    env.AISPACE_LLM_URL;
  const reply = cfgUrl
    ? await httpAiSpaceReply(prompt, { ...opts, url: cfgUrl })
    : syntheticReply(prompt);

  calls.add({
    id: `aic-${Date.now().toString(36)}-${++seq}`,
    spaceId: space.id,
    courseId: space.courseId,
    userId,
    prompt,
    reply,
    acuCost: AI_CALL_COST,
    at: Date.now(),
  });
  return { reply, budgetLeft: budget - spent - AI_CALL_COST };
}
