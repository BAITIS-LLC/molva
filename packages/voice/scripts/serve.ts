/**
 * `node serve.mjs` — runs the voice service. Env:
 *   VOICE_PORT (default 8789)
 *   VOICE_ENGINE = synthetic | cli:<name>   (default synthetic)
 *   VOICE_CMD = engine command template with {text}/{wav} placeholders
 *   VOICE_CACHE_DIR = wav+meta cache dir   (default ./voice-cache)
 *   RHUBARB_BIN = path to rhubarb binary for cli-provider timing tracks
 */
import { createVoiceServer } from "../src/service";
import { providerFromEnv } from "../src/provider";

const port = Number(process.env.VOICE_PORT ?? 8789);
const cacheDir = process.env.VOICE_CACHE_DIR ?? "voice-cache";
const provider = providerFromEnv();

createVoiceServer(provider, cacheDir, {
  ...(process.env.RHUBARB_BIN ? { rhubarbBin: process.env.RHUBARB_BIN } : {}),
}).listen(port, () => {
  console.log(`voice service :${port} engine=${provider.name} cache=${cacheDir}`);
});
