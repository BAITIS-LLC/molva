/**
 * IN-11 «Голосовой ввод» — speech recognition ON the class-server / device
 * (очередь 9, реш. 247). For weak readers: the student speaks, the server
 * answers with recognized text they can reuse as ordinary input.
 *
 * Privacy contract (hard rules):
 *  - Audio arrives in the request body and lives only in memory for the
 *    duration of recognition — it is NEVER persisted: no file, no store row,
 *    no audit payload. Only the recognized text leaves this module.
 *  - The feature is enabled only in accessibility mode
 *    (`user.accessibility === true`, set via the audited PUT /me/accessibility).
 *  - The recognizer is a pluggable LOCAL slot (env VOICE_MODEL_PATH → a
 *    bundled on-server model; candidate engine: Vosk, Apache-2.0 —
 *    docs/DONORS.md). With no model loaded the built-in recognizer is
 *    deterministic and honest: it reports silence and refuses to invent text
 *    rather than hallucinating a transcript.
 */
import { inspectWav, BadWavError, SAMPLE_RATE } from "@saitory/voice";

export type Recognized = { text: string; confidence: number };
export type VoiceRecognizer = (pcm: Buffer, sampleRate: number, lang: string) => Recognized | null;

/** pluggable recognizer slot — set by the class-server when a local ASR
 *  model is installed; tests may inject a fake. */
let recognizer: VoiceRecognizer | null = null;
export function setVoiceRecognizer(fn: VoiceRecognizer | null): void {
  recognizer = fn;
}

/**
 * recognizeSpeech — in-memory only; returns null when nothing reliable was
 * recognized (silence or no model). Never throws on bad audio.
 */
export function recognizeSpeech(wav: Buffer, lang = "en"): Recognized | null {
  let info;
  try {
    info = inspectWav(wav);
  } catch (e) {
    if (e instanceof BadWavError) return null;
    throw e;
  }
  if (info.durationSec <= 0 || info.durationSec > 120) return null; // sane bounds
  if (recognizer) return recognizer(wav, info.sampleRate || SAMPLE_RATE, lang);
  // built-in deterministic stub: measures PCM16 peak energy, invents nothing.
  const pcm = wav.subarray(44); // after the canonical PCM16 header
  let peak = 0;
  for (let i = 0; i + 1 < pcm.length; i += 2) {
    const s = Math.abs(pcm.readInt16LE(i)) / 32768;
    if (s > peak) peak = s;
  }
  if (peak < 0.01) return { text: "", confidence: 0 }; // silence → empty text
  return null; // speech present but no model → honest "unrecognized"
}
