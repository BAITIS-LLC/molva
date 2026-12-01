/**
 * UP-2 — signal collection for the course radar (ADR-UP D3).
 * Scheduled agents emit normalized `Signal`s; ingest drops uncited signals and
 * dedupes on (objectId, type, summary-hash). Real fetchers come with the
 * author-key flow (dec. 243) — a synthetic fetcher is shipped for dev/tests.
 */
import type { TrackedObject, TrackedStore, Source } from "./tracked";
import { createHash } from "node:crypto";

export type SignalType = "new_version" | "deprecation" | "shutdown" | "license_change" | "new_tool" | "trend";
export type Confidence = "low" | "medium" | "high";
export interface Evidence { url: string; quote?: string; fetchedAt: number }
export interface Signal {
  id: string;
  courseId: string;
  objectId: string;
  type: SignalType;
  summary: string;
  evidence: Evidence[];           // ≥1 whitelist citation required (D3)
  confidence: Confidence;
  dedupKey: string;               // (objectId, type, summaryHash)
  detectedAt: number;
}

export interface SignalStore {
  put(s: Signal): void;
  signalsOf(courseId: string): Signal[];
  byDedupKey(k: string): Signal | undefined;
}
export function memSignalStore(): SignalStore {
  const m = new Map<string, Signal>(); // key = dedupKey
  return {
    put: (s) => void m.set(s.dedupKey, s),
    signalsOf: (cid) => [...m.values()].filter((s) => s.courseId === cid).sort((a, b) => b.detectedAt - a.detectedAt),
    byDedupKey: (k) => m.get(k),
  };
}

const uuid = () => crypto.randomUUID();
export const dedupKeyOf = (objectId: string, type: string, summary: string) =>
  `${objectId}|${type}|${createHash("sha256").update(summary.trim().toLowerCase()).digest("hex").slice(0, 16)}`;

/**
 * Ingest normalized signals: a signal with no evidence or no whitelist-shaped
 * citation is dropped (D3). Duplicates on dedupKey collapse to one (latest
 * wins — the evidence set is refreshed).
 */
export function ingestSignals(ss: SignalStore, courseId: string,
  raws: Omit<Signal, "id" | "courseId" | "dedupKey" | "detectedAt">[]): Signal[] {
  const kept: Signal[] = [];
  for (const r of raws) {
    const evidence = (r.evidence ?? []).filter((e) => /^https?:\/\//.test(e.url));
    if (evidence.length === 0 || !r.summary.trim()) continue; // dropped at ingest
    const s: Signal = {
      ...r, evidence,
      id: ss.byDedupKey(dedupKeyOf(r.objectId, r.type, r.summary))?.id ?? uuid(),
      courseId, dedupKey: dedupKeyOf(r.objectId, r.type, r.summary),
      detectedAt: Date.now(),
    };
    ss.put(s);
    kept.push(s);
  }
  return kept;
}

/** Pluggable fetcher — the scheduled-agent interface. Returns raw signals (pre-dedup). */
export type SignalFetcher = (o: TrackedObject, s: Source) => Promise<Omit<Signal, "id" | "courseId" | "objectId" | "dedupKey" | "detectedAt">[]>;

/** Synthetic fetcher for dev/tests until the author-key agent flow lands (dec. 243). */
export const syntheticFetcher: SignalFetcher = async (o) =>
  o.name === "Unreal Engine" ? [{
    type: "new_version" as const, summary: "Unreal Engine 5.6 released",
    evidence: [{ url: "https://dev.epicgames.com/documentation/en-us/unreal-engine", fetchedAt: Date.now() }],
    confidence: "high" as const,
  }] : [];

/**
 * One radar sweep: for every enabled TrackedObject of the course, run the
 * fetcher over its whitelisted sources and ingest what comes back.
 * Scheduling (monthly cron / agent dispatch) is a deployment concern — the
 * sweep itself is invoked via API or the scheduler harness.
 */
export async function runRadarSweep(
  tracked: TrackedStore, ss: SignalStore, courseId: string,
  fetcher: SignalFetcher = syntheticFetcher,
): Promise<{ checked: number; emitted: number; kept: Signal[] }> {
  const raws: Omit<Signal, "id" | "courseId" | "dedupKey" | "detectedAt">[] = [];
  let checked = 0;
  for (const o of tracked.objectsOf(courseId).filter((x) => x.enabled)) {
    for (const s of o.sources) {
      checked++;
      for (const r of await fetcher(o, s)) raws.push({ ...r, objectId: o.id });
    }
  }
  const kept = ingestSignals(ss, courseId, raws);
  return { checked, emitted: raws.length, kept };
}

// ---------- UP-5: sweep cost + monthly budget (ADR-UP D6) ----------

export interface SweepRun {
  id: string;
  courseId: string;
  period: string;             // "2026-10"
  checked: number;            // enabled objects × whitelisted sources actually queried
  emitted: number;            // raw signals returned by fetchers
  kept: number;               // after uncited-drop + dedup
  acuCost: number;            // synthetic cost of UP-2/UP-3 agent work
  at: number;
}

export interface RunStore {
  putRun(r: SweepRun): void;
  runsOf(courseId: string, period?: string): SweepRun[];
}
export function memRunStore(): RunStore {
  const m = new Map<string, SweepRun>();
  return {
    putRun: (r) => void m.set(r.id, r),
    runsOf: (cid, period) => [...m.values()]
      .filter((r) => r.courseId === cid && (!period || r.period === period)),
  };
}

/** Synthetic cost model: 1 ACU per source check + 2 per kept signal analysis. */
export const sweepCost = (checked: number, kept: number) => checked + kept * 2;

export const periodOf = (d = new Date()) => d.toISOString().slice(0, 7);

/**
 * Sweep with an ACU budget: sources beyond the budget are skipped (the sweep
 * stops at the cap — cheap objects first by store order). Records a SweepRun.
 */
export async function runRadarSweepBudgeted(
  tracked: TrackedStore, ss: SignalStore, runs: RunStore, courseId: string,
  fetcher: SignalFetcher = syntheticFetcher, budgetAcu = 50,
): Promise<{ checked: number; emitted: number; kept: Signal[]; skipped: number; run: SweepRun }> {
  const raws: Omit<Signal, "id" | "courseId" | "dedupKey" | "detectedAt">[] = [];
  let checked = 0, skipped = 0, emitted = 0;
  const kept: Signal[] = [];
  for (const o of tracked.objectsOf(courseId).filter((x) => x.enabled)) {
    for (const s of o.sources) {
      if (sweepCost(checked + 1, kept.length) > budgetAcu) { skipped++; continue; }
      checked++;
      for (const r of await fetcher(o, s)) raws.push({ ...r, objectId: o.id });
      emitted += raws.length;
      // ingest incrementally so kept-cost stays inside the budget loop
      kept.push(...ingestSignals(ss, courseId, raws.splice(0)));
    }
  }
  const run: SweepRun = {
    id: uuid(), courseId, period: periodOf(), checked, emitted,
    kept: kept.length, acuCost: sweepCost(checked, kept.length), at: Date.now(),
  };
  runs.putRun(run);
  return { checked, emitted: run.emitted, kept, skipped, run };
}
