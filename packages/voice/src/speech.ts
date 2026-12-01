/**
 * Lesson narration orchestration: per-beat text → wav + timing track.
 *
 * Order: voice service (VOICE_SERVICE_URL) → local provider (cli engine when
 * VOICE_ENGINE=cli:* configured, else synthetic). A beat whose synthesis fails
 * is marked `failed` so the render falls back to the text estimate for it —
 * one bad beat never kills the render.
 */

import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { TimedShape, VoiceProvider } from "./types";
import { cachedSynthesize } from "./cache";
import { synthesizeViaService, voiceHealth } from "./client";
import { readWavDuration, inspectWav, BadWavError } from "./wav";
import { rhubarbAnalyze, RhubarbError } from "./rhubarb";

export interface BeatSpeech {
  /** Beat index (matches manifest segment order). */
  index: number;
  /** Wav filename relative to the public dir, e.g. `speech-0.wav`. */
  src: string;
  durationSec: number;
  /** Rhubarb-alphabet timing track; empty → render falls back to estimate. */
  shapes: TimedShape[];
  /** True when this beat could not be synthesized at all. */
  failed?: boolean;
}

export interface SpeakOptions {
  serviceUrl?: string;
  outDir: string;
  cacheDir?: string;
  provider?: VoiceProvider;
  voice?: string;
  lang?: string;
  log?: (msg: string) => void;
}

export async function speakBeats(
  texts: ReadonlyArray<{ index: number; text: string }>,
  opts: SpeakOptions,
): Promise<BeatSpeech[]> {
  const log = opts.log ?? (() => {});
  const useService = opts.serviceUrl ? await voiceHealth(opts.serviceUrl) : false;
  if (opts.serviceUrl) log(`voice service ${opts.serviceUrl}: ${useService ? "up" : "down — local provider"}`);
  // Cache lives beside outDir, not inside it: outDir is usually a web-served
  // asset dir (Remotion public/), and the cache is a runtime artifact.
  const cacheDir = opts.cacheDir ?? join(opts.outDir, "..", "voice-cache");
  const out: BeatSpeech[] = [];
  for (const { index, text } of texts) {
    const src = `speech-${index}.wav`;
    const wavPath = join(opts.outDir, src);
    if (!text.trim()) {
      out.push({ index, src, durationSec: 0, shapes: [], failed: true });
      continue;
    }
    try {
      if (useService && opts.serviceUrl) {
        const r = await synthesizeViaService(opts.serviceUrl, {
          text,
          ...(opts.voice ? { voice: opts.voice } : {}),
          ...(opts.lang ? { lang: opts.lang } : {}),
        }, wavPath);
        out.push({ index, src, durationSec: r.durationSec, shapes: r.shapes });
      } else if (opts.provider) {
        const r = await cachedSynthesize(opts.provider, {
          text,
          ...(opts.voice ? { voice: opts.voice } : {}),
          ...(opts.lang ? { lang: opts.lang } : {}),
        }, cacheDir);
        // copy cached wav beside the render's public dir under the beat name
        const { copyFileSync } = await import("node:fs");
        copyFileSync(r.wavPath, wavPath);
        out.push({ index, src, durationSec: readWavDuration(wavPath), shapes: r.shapes });
      } else {
        out.push({ index, src, durationSec: 0, shapes: [], failed: true });
      }
    } catch (e) {
      log(`beat ${index}: synthesis failed (${(e as Error).message}) — estimate fallback`);
      out.push({ index, src, durationSec: 0, shapes: [], failed: true });
    }
  }
  return out;
}

export interface RecordOptions {
  outDir: string;
  /** Rhubarb binary for the timing track; absent/failed → audio still used,
   * visemes degrade to the text estimate (shapes: []). */
  rhubarbBin?: string;
  /** Injectable for tests — defaults to rhubarbAnalyze. */
  analyze?: (wavPath: string) => Promise<TimedShape[]>;
  log?: (msg: string) => void;
}

/**
 * V-3: teacher-recorded audio per beat → BeatSpeech.
 *
 * The teacher's own voice is used as-is — there is intentionally NO voice
 * cloning anywhere in this pipeline: the wav is validated, copied beside the
 * render assets, and analyzed by Rhubarb (MIT) into a mouth-shape track.
 * Failure modes per beat: unreadable/non-PCM16 file → `failed` (beat falls
 * back to TTS-or-estimate upstream); timing failure → audio kept,
 * `shapes: []`.
 */
export async function ingestRecordings(
  inputs: ReadonlyArray<{ index: number; wavPath: string }>,
  opts: RecordOptions,
): Promise<BeatSpeech[]> {
  const log = opts.log ?? (() => {});
  const analyze = opts.analyze ?? ((p: string) => rhubarbAnalyze(p, opts.rhubarbBin));
  mkdirSync(opts.outDir, { recursive: true });
  const out: BeatSpeech[] = [];
  for (const { index, wavPath } of inputs) {
    const src = `speech-${index}.wav`;
    try {
      const buf = readFileSync(wavPath);
      const info = inspectWav(buf); // rejects non-PCM16 / truncated / empty
      const dest = join(opts.outDir, src);
      copyFileSync(wavPath, dest);
      let shapes: TimedShape[] = [];
      try {
        shapes = await analyze(dest);
      } catch (e) {
        const why = e instanceof RhubarbError ? e.code : "ANALYZE_FAILED";
        log(`beat ${index}: timing failed (${why}) — audio kept, estimate visemes`);
      }
      out.push({ index, src, durationSec: info.durationSec, shapes });
    } catch (e) {
      if (!(e instanceof BadWavError)) log(`beat ${index}: ${(e as Error).message}`);
      else log(`beat ${index}: ${e.message}`);
      out.push({ index, src, durationSec: 0, shapes: [], failed: true });
    }
  }
  return out;
}
