/**
 * Rhubarb Lip Sync (MIT) output parsing.
 *
 * `rhubarb` emits a mouth-shape timeline (TSV / XML / JSON); we consume the
 * JSON form: `{ "mouthCues": [{ "start": 0.0, "end": 0.05, "value": "X" }] }`.
 * Output data belongs to us per the MIT license summary — no attribution
 * needed for generated timelines.
 */

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import type { TimedShape } from "./types";

const execFileP = promisify(execFile);

export const RHUBARB_SHAPES = ["X", "A", "B", "C", "D", "E", "F", "G", "H"] as const;
export type RhubarbShape = (typeof RHUBARB_SHAPES)[number];

export function parseRhubarbJson(text: string): TimedShape[] {
  const doc = JSON.parse(text) as { mouthCues?: { start: number; end: number; value: string }[] };
  const cues = doc.mouthCues ?? [];
  return cues
    .filter((c) => RHUBARB_SHAPES.includes(c.value as RhubarbShape))
    .map((c) => ({ t: c.start, dur: Math.max(0, c.end - c.start), shape: c.value }));
}

/** TSV fallback: `0.00\tX` lines (dur derived to next cue's start). */
export function parseRhubarbTsv(text: string): TimedShape[] {
  const rows = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [t, v] = l.split("\t");
      return { t: Number(t), shape: String(v) };
    })
    .filter((r) => Number.isFinite(r.t) && RHUBARB_SHAPES.includes(r.shape as RhubarbShape));
  return rows.map((r, i) => ({
    t: r.t,
    dur: Math.max(0, (rows[i + 1]?.t ?? r.t) - r.t),
    shape: r.shape,
  }));
}

export class RhubarbError extends Error {
  constructor(
    public readonly code: "RHUBARB_MISSING" | "RHUBARB_FAILED",
    message: string,
  ) {
    super(message);
    this.name = "RhubarbError";
  }
}

/**
 * Run rhubarb (MIT) on a wav and return its mouth-shape track. This is the
 * V-3 path: the teacher's *recorded* audio is analyzed for visemes — the
 * voice itself is never cloned or resynthesized.
 */
export async function rhubarbAnalyze(
  wavPath: string,
  rhubarbBin: string | undefined,
  timeoutMs = 60_000,
): Promise<TimedShape[]> {
  if (!rhubarbBin) throw new RhubarbError("RHUBARB_MISSING", "no rhubarb binary configured");
  let stdout: string;
  try {
    const isWinSh = process.platform === "win32" && rhubarbBin.endsWith(".sh");
    const gitSh = "C:\\Program Files\\Git\\bin\\sh.exe";
    const bin = isWinSh ? (existsSync(gitSh) ? gitSh : "sh") : rhubarbBin;
    const args = isWinSh ? [rhubarbBin, "-f", "json", wavPath] : ["-f", "json", wavPath];
    ({ stdout } = await execFileP(bin, args, {
      timeout: timeoutMs,
      maxBuffer: 32 * 1024 * 1024,
    }));
  } catch (e) {
    throw new RhubarbError(
      "RHUBARB_FAILED",
      `rhubarb exited nonzero: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
  return parseRhubarbJson(stdout);
}
