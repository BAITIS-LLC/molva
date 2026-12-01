/**
 * HTTP client for the voice service — used by the render script and later by
 * Studio preview. Fails fast (5s) so a downed service degrades gracefully to
 * the local synthetic provider.
 */

import type { SpeechResult, SpeechRequest, TimedShape } from "./types";

interface SynthesizeResponse {
  key: string;
  wav: string;
  durationSec: number;
  shapes: TimedShape[];
  engine: string;
}

export async function voiceHealth(baseUrl: string): Promise<boolean> {
  try {
    const r = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(3000) });
    return r.ok;
  } catch {
    return false;
  }
}

/**
 * Synthesize via the service: POST the text, then fetch the wav into
 * `outWav`. Throws on any failure — callers catch and fall back.
 */
export async function synthesizeViaService(
  baseUrl: string,
  req: SpeechRequest,
  outWav: string,
): Promise<SpeechResult> {
  const r = await fetch(`${baseUrl}/synthesize`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: req.text, ...(req.voice ? { voice: req.voice } : {}), ...(req.lang ? { lang: req.lang } : {}), ...(req.engine ? { engine: req.engine } : {}) }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!r.ok) throw new Error(`VOICE_SERVICE_${r.status}`);
  const meta = (await r.json()) as SynthesizeResponse;
  const wav = await fetch(`${baseUrl}${meta.wav}`, { signal: AbortSignal.timeout(30_000) });
  if (!wav.ok) throw new Error(`VOICE_AUDIO_${wav.status}`);
  const { writeFileSync } = await import("node:fs");
  writeFileSync(outWav, Buffer.from(await wav.arrayBuffer()));
  return { key: meta.key, wavPath: outWav, durationSec: meta.durationSec, shapes: meta.shapes, engine: meta.engine };
}
