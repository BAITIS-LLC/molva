/** Minimal PCM16-mono WAV helpers — no deps. */

import { readFileSync } from "node:fs";

export const SAMPLE_RATE = 22050;

export function wavBytes(samples: ArrayLike<number>, sampleRate = SAMPLE_RATE): Buffer {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  return buf;
}

export function readWavDuration(wavPath: string): number {
  const buf = readFileSync(wavPath);
  const rate = buf.readUInt32LE(24);
  const bytes = buf.readUInt32LE(40);
  return bytes / 2 / rate;
}

export interface WavInfo {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  durationSec: number;
}

export class BadWavError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BadWavError";
  }
}

/**
 * Validate a PCM16 WAV header and return its facts. Accepts PCM16 mono or
 * stereo (stereo is down-mixed by callers if needed); rejects everything
 * else. Used by V-3 teacher-recording ingestion — a non-audio upload must
 * never reach rhubarb or the render.
 */
export function inspectWav(buf: Buffer): WavInfo {
  if (buf.length < 44) throw new BadWavError("BAD_AUDIO: too short for a WAV header");
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE")
    throw new BadWavError("BAD_AUDIO: not a RIFF/WAVE file");
  const fmt = buf.readUInt16LE(20);
  if (fmt !== 1) throw new BadWavError(`BAD_AUDIO: unsupported encoding ${fmt} (PCM16 only)`);
  const channels = buf.readUInt16LE(22);
  if (channels !== 1 && channels !== 2)
    throw new BadWavError(`BAD_AUDIO: ${channels} channels unsupported (mono/stereo only)`);
  const sampleRate = buf.readUInt32LE(24);
  const bits = buf.readUInt16LE(34);
  if (bits !== 16) throw new BadWavError(`BAD_AUDIO: ${bits}-bit samples unsupported (PCM16 only)`);
  const dataBytes = buf.readUInt32LE(40);
  if (44 + dataBytes > buf.length) throw new BadWavError("BAD_AUDIO: data chunk truncated");
  const durationSec = dataBytes / (channels * 2) / sampleRate;
  if (!(durationSec > 0)) throw new BadWavError("BAD_AUDIO: empty audio");
  return { sampleRate, channels, bitsPerSample: bits, durationSec };
}

/**
 * Place per-segment PCM tracks at their timeline offsets over silence and
 * return the mixed signal. Segments may overlap — later samples win by
 * simple addition clamped to [-1, 1] (speech segments never overlap in
 * practice; beats are contiguous).
 */
export function mixdown(
  segments: ReadonlyArray<{ startSec: number; pcm: Float32Array }>,
  durationSec: number,
  sampleRate = SAMPLE_RATE,
): Float32Array {
  const n = Math.ceil(durationSec * sampleRate);
  const out = new Float32Array(n);
  for (const seg of segments) {
    const off = Math.floor(seg.startSec * sampleRate);
    for (let i = 0; i < seg.pcm.length && off + i < n; i++) {
      out[off + i] = Math.max(-1, Math.min(1, out[off + i]! + seg.pcm[i]!));
    }
  }
  return out;
}
