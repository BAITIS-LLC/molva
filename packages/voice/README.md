# @saitory/voice — presenter voice (V-2)

TTS as a separate service + local providers, cache by text hash, and
phoneme timing tracks that drive visemes in `packages/render`.

## Pieces

- `service.ts` — `node:http` service (`GET /health`, `POST /synthesize`,
  `GET /audio/<key>.wav`, `GET /timings/<key>.json`). Runs standalone via
  `npm run serve` (env: `VOICE_PORT`, `VOICE_ENGINE`, `VOICE_CMD`,
  `VOICE_CACHE_DIR`, `RHUBARB_BIN`) and is the unit Docker/compose wraps.
- `provider.ts` — `VoiceProvider` interface + implementations:
  - `syntheticProvider` — deterministic PCM tones + timing track, zero
    deps, the dev/CI default;
  - `cliProvider` — wraps an engine binary (`VOICE_ENGINE=cli:<name>`,
    `VOICE_CMD` template with `{text}`/`{wav}`); optional Rhubarb pass
    (`RHUBARB_BIN`) turns the wav into a timing track;
  - `httpProvider` — calls a self-hosted or remote HTTP TTS endpoint
    (`VOICE_PROVIDER_URL` or `VOICE_ENGINE=http:<name>`, `VOICE_API_KEY`,
    `VOICE_MODEL`, `VOICE_TIMEOUT_MS`), accepting either JSON
    (`{audioBase64, shapes}`) or raw `audio/wav` (OpenAI-compatible
    `/v1/audio/speech`) with an optional `RHUBARB_BIN` lip-sync pass;
  - `providerFromEnv()` — picks by `VOICE_ENGINE` / `VOICE_PROVIDER_URL`.
- `cache.ts` — `sha256(engine|voice|lang|text)` → `<key>.wav` + `<key>.json`;
  identical lines are synthesized once.
- `client.ts` — render-side HTTP client (`voiceHealth`, `synthesizeViaService`).
- `speech.ts` — `speakBeats(texts, {serviceUrl, outDir, provider})`: service
  first, local provider on failure; per-beat `failed` flag so one bad beat
  degrades to the text estimate instead of killing the render.
- `rhubarb.ts` — parses Rhubarb JSON/TSV mouth-cue output into `TimedShape[]`.
- `wav.ts` — minimal PCM16 wav writer/reader + `mixdown`.

## Contract with render

`speakBeats` returns `BeatSpeech[]` (`index`, `src`, `durationSec`,
`shapes`, `failed?`). `buildTimeline` uses real audio durations
(+0.3 s tail) and maps shapes through `rhubarbToViseme` (raw Rhubarb
alphabet X/A–H) into the render viseme set A/I/U/E/O/M/X. Voice knows
nothing about VRM; render owns the viseme vocabulary.

## Engine

Per V-1 (`docs/research/2026-10-21-tts-self-hosted.md`), the target
self-hosted TTS stack is **Kokoro-82M** (Apache-2.0, `misaki` G2P) with
**MeloTTS** (MIT) as fallback and **Rhubarb Lip Sync** (MIT) for phoneme
timing cues. Connect a running Kokoro/MeloTTS container via `httpProvider`
(`VOICE_PROVIDER_URL`) or a local binary via `cliProvider` (`VOICE_CMD` +
`RHUBARB_BIN`); `syntheticProvider` remains the zero-dependency default for
local dev and CI.
