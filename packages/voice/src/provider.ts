/**
 * Voice providers.
 *
 * - `syntheticProvider` — always-available deterministic tone voice: shaped
 *   per grapheme class so the waveform itself differs per viseme class and
 *   emits a Rhubarb-alphabet timing track derived from the text. This is the
 *   dev/test default; it needs no model, no network, no license.
 * - `cliProvider` — shells out to an engine command template (Kokoro, MeloTTS,
 *   ...). Activated via env config; the engine itself is never vendored.
 */

import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { TimedShape, VoiceProvider } from "./types";
import { inspectWav, SAMPLE_RATE, wavBytes } from "./wav";
import { parseRhubarbJson, parseRhubarbTsv, RHUBARB_SHAPES } from "./rhubarb";

const execFileP = promisify(execFile);

/** Per-class phoneme durations (seconds) mirroring the render estimate. */
const DUR = { vowel: 0.09, bilabial: 0.06, consonant: 0.045, space: 0.03, punct: 0.06 };

/** Grapheme class → Rhubarb mouth shape (the synthetic track's alphabet). */
function graphemeShape(ch: string): string {
  const c = ch.toLowerCase();
  if ("aáàä".includes(c)) return "D"; // wide open
  if ("eéèё".includes(c)) return "C"; // eh
  if ("iíy".includes(c)) return "B"; // teeth
  if ("oóò".includes(c)) return "E"; // rounded
  if ("uú".includes(c)) return "F"; // puckered
  if ("mbpмбпфvfw".includes(c)) return "A"; // lip contact
  return "H"; // other consonants (L/TH-ish)
}

const isLetter = (ch: string) => /[a-zа-яё]/i.test(ch);

/** Deterministic per-class frequency so vowels/consonants sound distinct. */
function shapeFreq(shape: string): number {
  switch (shape) {
    case "D": return 220; // a — low open
    case "C": return 262; // e
    case "B": return 330; // i
    case "E": return 196; // o
    case "F": return 165; // u
    case "A": return 0;   // closed — silence burst
    default: return 392;  // consonants
  }
}

export function syntheticProvider(sampleRate = SAMPLE_RATE): VoiceProvider {
  return {
    name: "synthetic",
    async synthesize(text, opts) {
      const shapes: TimedShape[] = [];
      const segs: { shape: string; dur: number }[] = [];
      let t = 0;
      for (const ch of text) {
        if (!isLetter(ch)) {
          segs.push({ shape: "X", dur: ch === " " ? DUR.space : DUR.punct });
          continue;
        }
        const shape = graphemeShape(ch);
        segs.push({ shape, dur: shape === "A" ? DUR.bilabial : shape === "H" ? DUR.consonant : DUR.vowel });
      }
      // Merge same-shape runs into one timed shape.
      for (const s of segs) {
        const last = shapes[shapes.length - 1];
        if (last && last.shape === s.shape) {
          last.dur += s.dur;
        } else {
          shapes.push({ t, dur: s.dur, shape: s.shape });
        }
        t += s.dur;
      }
      const total = Math.max(0.05, t);
      const n = Math.ceil(total * sampleRate);
      const pcm = new Float32Array(n);
      for (const s of shapes) {
        const i0 = Math.floor(s.t * sampleRate);
        const i1 = Math.min(n, Math.ceil((s.t + s.dur) * sampleRate));
        const f = shapeFreq(s.shape);
        for (let i = i0; i < i1; i++) {
          const u = i / sampleRate - s.t;
          const edge = Math.min(1, Math.min(u, s.t + s.dur - u) / 0.02);
          // voiced-ish: carrier + light AM texture, deterministic
          pcm[i] =
            f === 0
              ? Math.sin(2 * Math.PI * 120 * u) * 0.12 * edge
              : Math.sin(2 * Math.PI * f * u) * 0.28 * edge +
                Math.sin(2 * Math.PI * f * 1.005 * u) * 0.08 * edge;
        }
      }
      writeFileSync(opts.outWav, wavBytes(pcm, sampleRate));
      return { durationSec: total, shapes };
    },
  };
}

/**
 * CLI engine adapter. `cmdTpl` is a whitespace template where `{text}` is the
 * text file path and `{wav}` the output wav path, e.g.
 *   `python -m kokoro_tts --text {text} --out {wav} --voice af_heart`
 * or  `melo-cli --text {text} --out {wav}`
 * When `rhubarbBin` is set the wav is post-processed into a timing track;
 * without it the engine is expected to emit `<wav>.shapes.json|tsv` itself
 * (or timings stay empty and the render falls back to the text estimate).
 */
export function cliProvider(name: string, cmdTpl: string, rhubarbBin?: string | undefined): VoiceProvider {
  const argv = cmdTpl.trim().split(/\s+/);
  return {
    name,
    async synthesize(text, opts) {
      const dir = mkdtempSync(join(tmpdir(), "saitory-voice-"));
      try {
        const textFile = join(dir, "input.txt");
        writeFileSync(textFile, text, "utf8");
        const args = argv.map((a) => a.replaceAll("{text}", textFile).replaceAll("{wav}", opts.outWav));
        const [bin, ...rest] = args;
        if (!bin) throw new Error("ENGINE_UNAVAILABLE: empty command template");
        try {
          if (process.platform === "win32" && bin.endsWith(".sh")) {
            const gitSh = "C:\\Program Files\\Git\\bin\\sh.exe";
            const shBin = existsSync(gitSh) ? gitSh : "sh";
            await execFileP(shBin, [bin, ...rest], { timeout: 120_000, maxBuffer: 4 * 1024 * 1024 });
          } else {
            await execFileP(bin, rest, { timeout: 120_000, maxBuffer: 4 * 1024 * 1024 });
          }
        } catch (e) {
          throw new Error(`ENGINE_UNAVAILABLE: ${(e as Error).message}`);
        }
        if (!existsSync(opts.outWav)) {
          throw new Error(`ENGINE_UNAVAILABLE: engine wrote no wav to ${opts.outWav}`);
        }
        const { readWavDuration } = await import("./wav");
        const durationSec = readWavDuration(opts.outWav);
        let shapes: TimedShape[] = [];
        if (rhubarbBin && existsSync(rhubarbBin)) {
          const { rhubarbAnalyze } = await import("./rhubarb");
          try {
            shapes = await rhubarbAnalyze(opts.outWav, rhubarbBin);
          } catch {
            shapes = []; // timing failure → empty track → estimate fallback
          }
        } else if (existsSync(`${opts.outWav}.shapes.json`)) {
          const { readFileSync } = await import("node:fs");
          shapes = parseRhubarbJson(readFileSync(`${opts.outWav}.shapes.json`, "utf8"));
        } else if (existsSync(`${opts.outWav}.shapes.tsv`)) {
          const { readFileSync } = await import("node:fs");
          shapes = parseRhubarbTsv(readFileSync(`${opts.outWav}.shapes.tsv`, "utf8"));
        }
        return { durationSec, shapes };
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}

/**
 * Compute Rhubarb-alphabet (`A..H`, `X`) viseme cues directly from a PCM16 WAV
 * buffer and optional source text when a sidecar returns raw WAV bytes without
 * precomputed mouth cues and Rhubarb is not installed.
 */
export function computeVisemeCues(wavBuf: Buffer, text = ""): TimedShape[] {
  const info = inspectWav(wavBuf);
  const { sampleRate, channels, durationSec } = info;
  const totalFrames = Math.floor((wavBuf.length - 44) / (channels * 2));
  if (totalFrames <= 0 || durationSec <= 0) return [];

  const frameRms = (t0: number, t1: number): number => {
    const f0 = Math.max(0, Math.min(totalFrames - 1, Math.floor(t0 * sampleRate)));
    const f1 = Math.max(f0 + 1, Math.min(totalFrames, Math.ceil(t1 * sampleRate)));
    let sumSq = 0;
    let count = 0;
    for (let f = f0; f < f1; f++) {
      let s = 0;
      for (let c = 0; c < channels; c++) {
        const off = 44 + (f * channels + c) * 2;
        if (off + 2 <= wavBuf.length) {
          s += wavBuf.readInt16LE(off) / 32768;
        }
      }
      s /= channels;
      sumSq += s * s;
      count++;
    }
    return count > 0 ? Math.sqrt(sumSq / count) : 0;
  };

  const rawSegs: { shape: string; weight: number }[] = [];
  for (const ch of text) {
    if (!isLetter(ch)) {
      rawSegs.push({ shape: "X", weight: ch === " " ? DUR.space : DUR.punct });
    } else {
      const shape = graphemeShape(ch);
      const weight =
        shape === "A" ? DUR.bilabial : shape === "H" ? DUR.consonant : DUR.vowel;
      rawSegs.push({ shape, weight });
    }
  }

  const shapes: TimedShape[] = [];
  const pushMerged = (t: number, dur: number, shape: string) => {
    if (dur <= 0) return;
    const last = shapes[shapes.length - 1];
    if (last && last.shape === shape) {
      last.dur = +(last.dur + dur).toFixed(4);
    } else {
      shapes.push({ t: +t.toFixed(4), dur: +dur.toFixed(4), shape });
    }
  };

  if (rawSegs.some((s) => s.shape !== "X")) {
    const totalWeight = rawSegs.reduce((acc, s) => acc + s.weight, 0) || 1;
    let cursor = 0;
    for (const seg of rawSegs) {
      const dur = (seg.weight / totalWeight) * durationSec;
      const rms = frameRms(cursor, cursor + dur);
      const effectiveShape = rms < 0.005 ? "X" : seg.shape;
      pushMerged(cursor, dur, effectiveShape);
      cursor += dur;
    }
    return shapes;
  }

  // Pure-amplitude envelope fallback when text has no letters.
  const winSec = 0.04;
  for (let t = 0; t < durationSec; t += winSec) {
    const dur = Math.min(winSec, durationSec - t);
    const rms = frameRms(t, t + dur);
    const shape =
      rms < 0.01 ? "X" : rms < 0.06 ? "A" : rms < 0.14 ? "C" : rms < 0.25 ? "E" : "D";
    pushMerged(t, dur, shape);
  }
  return shapes;
}

export interface HttpTtsOptions {
  /** Base URL or full endpoint URL of the HTTP TTS sidecar (Kokoro-82M, MeloTTS, OpenAI `/v1/audio/speech`). */
  url: string;
  /** Provider name for cache keying (default `"http-tts"` or `"http:<model>"`). */
  name?: string | undefined;
  /** Model identifier sent in request payload (default `"kokoro"`). */
  model?: string | undefined;
  /** Default voice id (default `"af_heart"`). */
  defaultVoice?: string | undefined;
  /** Optional Bearer API key for authenticated endpoints. */
  apiKey?: string | undefined;
  /** Optional path to Rhubarb binary for post-processing WAV responses. */
  rhubarbBin?: string | undefined;
  /** Request timeout in milliseconds (default `30_000`). */
  timeoutMs?: number | undefined;
  /** When `true`, falls back to `syntheticProvider()` if the sidecar is unreachable or fails. */
  fallbackToSynthetic?: boolean | undefined;
}

function resolveTtsEndpoint(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const u = new URL(trimmed);
    if (u.pathname === "/" || u.pathname === "") {
      u.pathname = "/v1/audio/speech";
    } else if (u.pathname === "/v1" || u.pathname === "/v1/") {
      u.pathname = "/v1/audio/speech";
    }
    return u.toString();
  } catch {
    return trimmed;
  }
}

const VALID_SHAPES = new Set<string>(RHUBARB_SHAPES);

function parseSidecarCues(payload: unknown): TimedShape[] {
  if (!payload || typeof payload !== "object") return [];
  const obj = payload as Record<string, unknown>;

  if (Array.isArray(obj.shapes)) {
    const out: TimedShape[] = [];
    for (const item of obj.shapes) {
      if (!item || typeof item !== "object") continue;
      const s = item as Record<string, unknown>;
      const t = Number(s.t);
      const dur = Number(s.dur);
      const shape = String(s.shape ?? "");
      if (Number.isFinite(t) && Number.isFinite(dur) && dur > 0 && VALID_SHAPES.has(shape)) {
        out.push({ t, dur, shape });
      }
    }
    if (out.length > 0) return out;
  }

  if (Array.isArray(obj.mouthCues)) {
    try {
      const parsed = parseRhubarbJson(JSON.stringify({ mouthCues: obj.mouthCues }));
      if (parsed.length > 0) return parsed;
    } catch {
      // fall through
    }
  }

  const timedTokens = Array.isArray(obj.timestamps)
    ? obj.timestamps
    : Array.isArray(obj.phonemes)
      ? obj.phonemes
      : Array.isArray(obj.words)
        ? obj.words
        : null;
  if (timedTokens) {
    const out: TimedShape[] = [];
    for (const item of timedTokens) {
      if (!item || typeof item !== "object") continue;
      const tok = item as Record<string, unknown>;
      const start = Number(tok.start ?? tok.start_time ?? tok.t);
      const end = Number(tok.end ?? tok.end_time ?? (Number.isFinite(start) ? start + Number(tok.dur ?? 0) : NaN));
      const label = String(tok.phoneme ?? tok.word ?? tok.text ?? "").trim();
      if (Number.isFinite(start) && Number.isFinite(end) && end > start && label.length > 0) {
        const firstLetter = [...label].find(isLetter);
        const shape = firstLetter ? graphemeShape(firstLetter) : "X";
        out.push({ t: +start.toFixed(4), dur: +(end - start).toFixed(4), shape });
      }
    }
    if (out.length > 0) return out;
  }

  return [];
}

/**
 * HTTP TTS sidecar provider supporting self-hosted Kokoro-82M, MeloTTS, and
 * OpenAI-compatible `/v1/audio/speech` endpoints.
 *
 * Accepts either a binary `audio/wav` response (with optional `x-mouth-cues` /
 * `x-visemes` header) or a JSON envelope (`{ audio_base64 | wav_base64 | audio, mouthCues?, shapes?, timestamps? }`),
 * and computes viseme cues from sidecar metadata, Rhubarb (`rhubarbBin`), or
 * WAV amplitude+grapheme alignment (`computeVisemeCues`).
 */
export function httpTtsProvider(optionsOrUrl: HttpTtsOptions | string): VoiceProvider {
  const opts: HttpTtsOptions =
    typeof optionsOrUrl === "string" ? { url: optionsOrUrl } : optionsOrUrl;
  const endpoint = resolveTtsEndpoint(opts.url);
  const model = opts.model ?? "kokoro";
  const providerName = opts.name ?? `http:${model}`;
  const timeoutMs = opts.timeoutMs ?? 30_000;

  return {
    name: providerName,
    async synthesize(text, callOpts) {
      const failOrFallback = async (reason: string) => {
        if (opts.fallbackToSynthetic) {
          return syntheticProvider().synthesize(text, callOpts);
        }
        throw new Error(`ENGINE_UNAVAILABLE: ${reason}`);
      };

      if (!endpoint) {
        return failOrFallback("empty HTTP TTS URL");
      }

      const headers: Record<string, string> = {
        "content-type": "application/json",
        accept: "audio/wav, application/json",
      };
      if (opts.apiKey) {
        headers.authorization = `Bearer ${opts.apiKey}`;
      }

      let res: Response;
      try {
        res = await fetch(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify({
            model,
            input: text,
            text,
            voice: callOpts.voice ?? opts.defaultVoice ?? "af_heart",
            lang: callOpts.lang ?? "en",
            response_format: "wav",
            return_timestamps: true,
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (e) {
        return failOrFallback(`HTTP TTS request failed: ${(e as Error).message}`);
      }

      if (!res.ok) {
        return failOrFallback(`HTTP TTS returned ${res.status}`);
      }

      let wavBuf: Buffer;
      let sidecarShapes: TimedShape[] = [];
      const contentType = (res.headers.get("content-type") ?? "").toLowerCase();

      try {
        if (contentType.includes("application/json")) {
          const body = (await res.json()) as Record<string, unknown>;
          const b64 =
            typeof body.audio_base64 === "string"
              ? body.audio_base64
              : typeof body.wav_base64 === "string"
                ? body.wav_base64
                : typeof body.audio === "string"
                  ? body.audio
                  : "";
          if (!b64) {
            return failOrFallback("HTTP TTS JSON response missing audio_base64/wav_base64/audio");
          }
          wavBuf = Buffer.from(b64, "base64");
          sidecarShapes = parseSidecarCues(body);
        } else {
          wavBuf = Buffer.from(await res.arrayBuffer());
          const headerCues = res.headers.get("x-mouth-cues") ?? res.headers.get("x-visemes");
          if (headerCues) {
            try {
              const parsed = JSON.parse(headerCues) as unknown;
              sidecarShapes = Array.isArray(parsed)
                ? parseSidecarCues({ shapes: parsed, mouthCues: parsed })
                : parseSidecarCues(parsed);
            } catch {
              // ignore malformed header cues
            }
          }
        }
      } catch (e) {
        return failOrFallback(`failed reading HTTP TTS response: ${(e as Error).message}`);
      }

      let durationSec: number;
      try {
        durationSec = inspectWav(wavBuf).durationSec;
      } catch (e) {
        return failOrFallback(`invalid WAV from HTTP TTS: ${(e as Error).message}`);
      }

      writeFileSync(callOpts.outWav, wavBuf);

      let shapes = sidecarShapes;
      if (shapes.length === 0 && opts.rhubarbBin && existsSync(opts.rhubarbBin)) {
        const { rhubarbAnalyze } = await import("./rhubarb");
        try {
          shapes = await rhubarbAnalyze(callOpts.outWav, opts.rhubarbBin);
        } catch {
          shapes = [];
        }
      }
      if (shapes.length === 0) {
        shapes = computeVisemeCues(wavBuf, text);
      }

      return { durationSec, shapes };
    },
  };
}

/** Provider selected by env: VOICE_ENGINE=synthetic|cli:<name>|http[:<name>] or VOICE_TTS_URL. */
export function providerFromEnv(env: NodeJS.ProcessEnv = process.env): VoiceProvider {
  const engine = env.VOICE_ENGINE ?? (env.VOICE_TTS_URL ? "http" : "synthetic");
  if (engine.startsWith("cli:")) {
    return cliProvider(engine.slice(4), env.VOICE_CMD ?? "", env.RHUBARB_BIN);
  }
  if (engine === "http" || engine.startsWith("http:")) {
    const model = env.VOICE_MODEL ?? (engine.startsWith("http:") ? engine.slice(5) : "kokoro");
    const url = env.VOICE_TTS_URL ?? env.TTS_HTTP_URL ?? env.VOICE_CMD ?? "";
    return httpTtsProvider({
      url,
      name: engine.startsWith("http:") ? engine : `http:${model}`,
      model,
      defaultVoice: env.VOICE_DEFAULT,
      apiKey: env.SAITORY_VOICE_API_KEY ?? env.VOICE_API_KEY,
      rhubarbBin: env.RHUBARB_BIN,
      fallbackToSynthetic:
        env.VOICE_FALLBACK_SYNTHETIC === "1" || env.VOICE_FALLBACK_SYNTHETIC === "true",
    });
  }
  return syntheticProvider();
}
