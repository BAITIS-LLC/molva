import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type Server } from "node:http";
import {
  parseRhubarbJson, parseRhubarbTsv, syntheticProvider, cliProvider,
  httpTtsProvider, computeVisemeCues, providerFromEnv,
  speechKey, cachedSynthesize, createVoiceServer, synthesizeViaService,
  voiceHealth, speakBeats, readWavDuration, mixdown, wavBytes,
} from "../src/index";

const dir = mkdtempSync(join(tmpdir(), "voice-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("rhubarb parsing", () => {
  it("JSON + TSV parse into TimedShape[]; unknown shapes dropped", () => {
    const j = parseRhubarbJson(`{"mouthCues":[{"start":0,"end":0.1,"value":"A"},{"start":0.1,"end":0.2,"value":"D"},{"start":0.2,"end":0.3,"value":"ZZ"}]}`);
    expect(j).toEqual([
      { t: 0, dur: 0.1, shape: "A" },
      { t: 0.1, dur: 0.1, shape: "D" },
    ]);
    const t = parseRhubarbTsv("0.00\tX\n0.05\tD\n0.10\tF\n");
    expect(t.map((s) => s.shape)).toEqual(["X", "D", "F"]);
    expect(t[0]!.dur).toBeCloseTo(0.05);
  });
});

describe("synthetic provider", () => {
  it("deterministic wav + timing track; vowels/consonants/silence differ", async () => {
    const p = syntheticProvider();
    const a = join(dir, "a.wav"), b = join(dir, "b.wav");
    const r1 = await p.synthesize("Hello, world!", { outWav: a });
    const r2 = await p.synthesize("Hello, world!", { outWav: b });
    expect(readFileSync(a)).toEqual(readFileSync(b)); // byte-identical
    expect(r1.durationSec).toBeCloseTo(r2.durationSec);
    expect(r1.shapes.length).toBeGreaterThan(3);
    expect(r1.shapes[0]!.shape).toBe("H"); // 'H' → consonant class
    expect(readWavDuration(a)).toBeCloseTo(r1.durationSec, 1);
    // silence shapes exist for the comma+space
    expect(r1.shapes.some((s) => s.shape === "X")).toBe(true);
  });
});

describe("cache", () => {
  it("same (engine,voice,lang,text) → one synthesis; voice changes key", async () => {
    let calls = 0;
    const p = { name: "count", async synthesize(_t: string, o: { outWav: string }) { calls++; await syntheticProvider().synthesize("x", { outWav: o.outWav }); return { durationSec: 1, shapes: [] }; } };
    const cdir = join(dir, "cache");
    await cachedSynthesize(p, { text: "same" }, cdir);
    await cachedSynthesize(p, { text: "same" }, cdir);
    expect(calls).toBe(1);
    await cachedSynthesize(p, { text: "same", voice: "v2" }, cdir);
    expect(calls).toBe(2);
    expect(speechKey("e", "v", "en", "t")).not.toBe(speechKey("e", "w", "en", "t"));
  });
});

describe("cli provider negatives", () => {
  it("missing command → ENGINE_UNAVAILABLE; no wav → ENGINE_UNAVAILABLE", async () => {
    const p = cliProvider("missing", "definitely-not-a-real-binary-xyz {text} {wav}");
    await expect(p.synthesize("hi", { outWav: join(dir, "x.wav") })).rejects.toThrow("ENGINE_UNAVAILABLE");
    const q = cliProvider("noop", "node -e \"console.log(1)\" {text} {wav}");
    await expect(q.synthesize("hi", { outWav: join(dir, "y.wav") })).rejects.toThrow("ENGINE_UNAVAILABLE");
  });
});

describe("service", () => {
  let srv: Server, port: number;
  beforeAll(async () => {
    srv = createVoiceServer(syntheticProvider(), join(dir, "svc-cache")).listen(0);
    await new Promise((r) => srv.once("listening", r));
    port = (srv.address() as { port: number }).port;
  });
  afterAll(() => srv.close());

  it("health + synthesize + audio + timings; empty text → 400; unknown → 404", async () => {
    expect(await voiceHealth(`http://localhost:${port}`)).toBe(true);
    const out = join(dir, "svc.wav");
    const r = await synthesizeViaService(`http://localhost:${port}`, { text: "Service speaks" }, out);
    expect(r.durationSec).toBeGreaterThan(0);
    expect(r.shapes.length).toBeGreaterThan(0);
    expect(readFileSync(out).toString("ascii", 0, 4)).toBe("RIFF");
    const again = await synthesizeViaService(`http://localhost:${port}`, { text: "Service speaks" }, join(dir, "svc2.wav"));
    expect(again.key).toBe(r.key); // cache dedup
    const bad = await fetch(`http://localhost:${port}/synthesize`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "  " }) });
    expect(bad.status).toBe(400);
    expect((await fetch(`http://localhost:${port}/audio/${"0".repeat(24)}.wav`)).status).toBe(404);
    expect((await fetch(`http://localhost:${port}/timings/${r.key}.json`)).status).toBe(200);
  });
});

describe("speakBeats", () => {
  it("service down → local provider; empty text → failed beat; mixdown sums", async () => {
    const beats = await speakBeats(
      [{ index: 0, text: "First" }, { index: 1, text: "" }, { index: 2, text: "Third" }],
      { serviceUrl: "http://localhost:1", outDir: dir, provider: syntheticProvider() },
    );
    expect(beats[0]!.durationSec).toBeGreaterThan(0);
    expect(beats[1]!.failed).toBe(true);
    expect(beats[2]!.shapes.length).toBeGreaterThan(0);
    const pcm = mixdown([{ startSec: 0.5, pcm: new Float32Array([1, 1, 1]) }], 1, 100);
    expect(pcm[50]).toBe(1);
    expect(pcm[0]).toBe(0);
    expect(wavBytes(pcm, 100).toString("ascii", 0, 4)).toBe("RIFF");
    expect(existsSync(join(dir, "speech-0.wav"))).toBe(true);
  });
});

describe("httpTtsProvider & computeVisemeCues", () => {
  let ttsServer: Server;
  let ttsPort: number;
  let lastAuthHeader = "";
  let lastPayload: Record<string, unknown> = {};

  beforeAll(async () => {
    const samplePcm = new Float32Array(22050 * 0.4);
    for (let i = 0; i < samplePcm.length; i++) {
      samplePcm[i] = Math.sin((2 * Math.PI * 220 * i) / 22050) * 0.35;
    }
    const sampleWav = wavBytes(samplePcm, 22050);

    ttsServer = createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        lastAuthHeader = String(req.headers.authorization ?? "");
        try {
          lastPayload = JSON.parse(raw);
        } catch {
          lastPayload = {};
        }

        if (req.url === "/v1/audio/speech") {
          res.writeHead(200, { "content-type": "audio/wav" });
          res.end(sampleWav);
          return;
        }
        if (req.url === "/json-cues") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(
            JSON.stringify({
              audio_base64: sampleWav.toString("base64"),
              mouthCues: [
                { start: 0, end: 0.2, value: "D" },
                { start: 0.2, end: 0.4, value: "B" },
              ],
            }),
          );
          return;
        }
        if (req.url === "/json-timestamps") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(
            JSON.stringify({
              wav_base64: sampleWav.toString("base64"),
              timestamps: [
                { word: "open", start: 0, end: 0.2 },
                { word: "mouth", start: 0.2, end: 0.4 },
              ],
            }),
          );
          return;
        }
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "boom" }));
      });
    });
    await new Promise<void>((r) => ttsServer.listen(0, "127.0.0.1", r));
    ttsPort = (ttsServer.address() as { port: number }).port;
  });

  afterAll(async () => {
    await new Promise<void>((r) => ttsServer.close(() => r()));
  });

  it("synthesizes via OpenAI-compatible /v1/audio/speech binary WAV and computes viseme cues", async () => {
    const provider = httpTtsProvider({
      url: `http://127.0.0.1:${ttsPort}`,
      model: "kokoro-82m",
      defaultVoice: "af_heart",
      apiKey: "secret-key",
    });
    expect(provider.name).toBe("http:kokoro-82m");

    const outWav = join(dir, "http-raw.wav");
    const res = await provider.synthesize("Hello world!", {
      outWav,
      voice: "af_bella",
      lang: "en",
    });
    expect(lastAuthHeader).toBe("Bearer secret-key");
    expect(lastPayload.model).toBe("kokoro-82m");
    expect(lastPayload.voice).toBe("af_bella");
    expect(lastPayload.input).toBe("Hello world!");
    expect(res.durationSec).toBeCloseTo(0.4, 2);
    expect(res.shapes.length).toBeGreaterThan(0);
    expect(readFileSync(outWav).toString("ascii", 0, 4)).toBe("RIFF");
  });

  it("parses sidecar JSON mouthCues and word/phoneme timestamps", async () => {
    const pCues = httpTtsProvider(`http://127.0.0.1:${ttsPort}/json-cues`);
    const rCues = await pCues.synthesize("Ah", { outWav: join(dir, "http-cues.wav") });
    expect(rCues.shapes).toEqual([
      { t: 0, dur: 0.2, shape: "D" },
      { t: 0.2, dur: 0.2, shape: "B" },
    ]);

    const pTs = httpTtsProvider(`http://127.0.0.1:${ttsPort}/json-timestamps`);
    const rTs = await pTs.synthesize("open mouth", { outWav: join(dir, "http-ts.wav") });
    expect(rTs.shapes).toEqual([
      { t: 0, dur: 0.2, shape: "E" }, // 'o' -> E
      { t: 0.2, dur: 0.2, shape: "A" }, // 'm' -> A
    ]);
  });

  it("throws ENGINE_UNAVAILABLE on unreachable sidecar unless fallbackToSynthetic is enabled", async () => {
    const strict = httpTtsProvider({
      url: "http://127.0.0.1:1/v1/audio/speech",
      timeoutMs: 500,
    });
    await expect(
      strict.synthesize("Fail", { outWav: join(dir, "http-fail.wav") }),
    ).rejects.toThrow(/ENGINE_UNAVAILABLE/);

    const resilient = httpTtsProvider({
      url: "http://127.0.0.1:1/v1/audio/speech",
      timeoutMs: 500,
      fallbackToSynthetic: true,
    });
    const ok = await resilient.synthesize("Resilient fallback", {
      outWav: join(dir, "http-fallback.wav"),
    });
    expect(ok.durationSec).toBeGreaterThan(0);
    expect(ok.shapes.length).toBeGreaterThan(0);
  });

  it("providerFromEnv selects httpTtsProvider when VOICE_ENGINE=http:* or VOICE_TTS_URL is set", () => {
    expect(providerFromEnv({}).name).toBe("synthetic");
    const p1 = providerFromEnv({
      VOICE_ENGINE: "http:melotts",
      VOICE_TTS_URL: `http://127.0.0.1:${ttsPort}`,
    });
    expect(p1.name).toBe("http:melotts");

    const p2 = providerFromEnv({
      VOICE_TTS_URL: `http://127.0.0.1:${ttsPort}`,
      VOICE_MODEL: "kokoro",
    });
    expect(p2.name).toBe("http:kokoro");

    const cues = computeVisemeCues(wavBytes(new Float32Array(2205), 22050), "");
    expect(cues).toEqual([{ t: 0, dur: 0.1, shape: "X" }]);
  });
});
