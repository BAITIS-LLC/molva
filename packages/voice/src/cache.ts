/**
 * Content-addressed speech cache: sha256(engine|voice|lang|text) → wav+meta.
 * Same request never synthesizes twice — V-2's cache-by-text-hash rule.
 */

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { SpeechResult, TimedShape, VoiceProvider } from "./types";

export function speechKey(engine: string, voice: string, lang: string, text: string): string {
  return createHash("sha256").update(`${engine}|${voice}|${lang}|${text}`).digest("hex").slice(0, 24);
}

export async function cachedSynthesize(
  provider: VoiceProvider,
  req: { text: string; voice?: string; lang?: string },
  cacheDir: string,
): Promise<SpeechResult> {
  const voice = req.voice ?? "default";
  const lang = req.lang ?? "en";
  const key = speechKey(provider.name, voice, lang, req.text);
  mkdirSync(cacheDir, { recursive: true });
  const wavPath = join(cacheDir, `${key}.wav`);
  const metaPath = join(cacheDir, `${key}.json`);
  if (existsSync(wavPath) && existsSync(metaPath)) {
    const meta = JSON.parse(readFileSync(metaPath, "utf8")) as {
      durationSec: number;
      shapes: TimedShape[];
    };
    return { key, wavPath, durationSec: meta.durationSec, shapes: meta.shapes, engine: provider.name };
  }
  const { durationSec, shapes } = await provider.synthesize(req.text, {
    ...(req.voice ? { voice: req.voice } : {}),
    ...(req.lang ? { lang: req.lang } : {}),
    outWav: wavPath,
  });
  writeFileSync(metaPath, JSON.stringify({ durationSec, shapes }));
  return { key, wavPath, durationSec, shapes, engine: provider.name };
}
