/**
 * Voice service — separate process per Queue-5 V-2.
 *
 *   POST /synthesize {text, voice?, lang?} → {key, wav, durationSec, shapes}
 *   POST /analyze    raw wav bytes         → {durationSec, shapes}   (V-3)
 *   GET  /audio/<key>.wav                  → wav bytes
 *   GET  /timings/<key>.json               → {shapes: TimedShape[]}
 *   GET  /health                           → {ok, engine, cached}
 *
 * Provider chosen by VOICE_ENGINE ("synthetic" default, or "cli:<name>" with
 * VOICE_CMD template). Cache dir VOICE_CACHE_DIR. Port VOICE_PORT (8789).
 * /analyze runs rhubarb (RHUBARB_BIN) on a teacher's *recorded* wav — the
 * service never clones or resynthesizes voices.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cachedSynthesize } from "./cache";
import type { VoiceProvider } from "./types";
import { inspectWav, BadWavError } from "./wav";
import { rhubarbAnalyze, RhubarbError } from "./rhubarb";

const BODY_CAP = 256 * 1024;
const AUDIO_CAP = 50 * 1024 * 1024; // teacher recordings up to ~7 min stereo

async function body(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > BODY_CAP) throw new Error("BODY_TOO_LARGE");
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function rawBody(req: IncomingMessage, cap: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > cap) throw new Error("BODY_TOO_LARGE");
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}

function json(res: ServerResponse, status: number, obj: unknown): void {
  const s = JSON.stringify(obj);
  res.writeHead(status, { "content-type": "application/json" }).end(s);
}

export interface VoiceServerOptions {
  rhubarbBin?: string;
}

export function createVoiceServer(
  provider: VoiceProvider,
  cacheDir: string,
  opts: VoiceServerOptions = {},
): Server {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://x");
      const path = url.pathname;
      if (req.method === "GET" && path === "/health") {
        const cached = existsSync(cacheDir) ? readdirSync(cacheDir).filter((f) => f.endsWith(".wav")).length : 0;
        return json(res, 200, { ok: true, engine: provider.name, cached, rhubarb: Boolean(opts.rhubarbBin) });
      }
      // V-3: teacher-recorded audio → rhubarb timing track. The upload is
      // validated as PCM16 WAV before rhubarb ever sees it; the voice itself
      // is passed through untouched (no cloning anywhere).
      if (req.method === "POST" && path === "/analyze") {
        if (!opts.rhubarbBin) return json(res, 503, { error: "RHUBARB_UNAVAILABLE" });
        const wav = await rawBody(req, AUDIO_CAP);
        const info = inspectWav(wav); // → BadWavError on non-PCM16/truncated
        const dir = mkdtempSync(join(tmpdir(), "voice-analyze-"));
        try {
          const p = join(dir, "rec.wav");
          writeFileSync(p, wav);
          const shapes = await rhubarbAnalyze(p, opts.rhubarbBin);
          return json(res, 200, { durationSec: info.durationSec, shapes });
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      }
      if (req.method === "POST" && path === "/synthesize") {
        const b = JSON.parse(await body(req)) as { text?: string; voice?: string; lang?: string };
        if (typeof b.text !== "string" || b.text.trim() === "") {
          return json(res, 400, { error: "TEXT_REQUIRED" });
        }
        const r = await cachedSynthesize(provider, { text: b.text, ...(b.voice ? { voice: b.voice } : {}), ...(b.lang ? { lang: b.lang } : {}) }, cacheDir);
        return json(res, 200, {
          key: r.key,
          wav: `/audio/${r.key}.wav`,
          durationSec: r.durationSec,
          shapes: r.shapes,
          engine: r.engine,
        });
      }
      const audio = /^\/audio\/([a-f0-9]{24})\.wav$/.exec(path);
      if (req.method === "GET" && audio) {
        const p = join(cacheDir, `${audio[1]}.wav`);
        if (!existsSync(p)) return json(res, 404, { error: "NOT_FOUND" });
        const buf = readFileSync(p);
        res.writeHead(200, { "content-type": "audio/wav", "content-length": buf.length }).end(buf);
        return;
      }
      const timings = /^\/timings\/([a-f0-9]{24})\.json$/.exec(path);
      if (req.method === "GET" && timings) {
        const p = join(cacheDir, `${timings[1]}.json`);
        if (!existsSync(p)) return json(res, 404, { error: "NOT_FOUND" });
        const meta = JSON.parse(readFileSync(p, "utf8")) as { shapes: unknown };
        return json(res, 200, { shapes: meta.shapes });
      }
      return json(res, 404, { error: "NOT_FOUND" });
    } catch (e) {
      const msg = (e as Error).message;
      if (msg === "BODY_TOO_LARGE") return json(res, 413, { error: msg });
      if (e instanceof BadWavError) return json(res, 400, { error: "BAD_AUDIO" });
      if (e instanceof RhubarbError) return json(res, e.code === "RHUBARB_MISSING" ? 503 : 422, { error: e.code });
      if (msg.startsWith("ENGINE_UNAVAILABLE")) return json(res, 503, { error: "ENGINE_UNAVAILABLE" });
      return json(res, 500, { error: "INTERNAL" });
    }
  });
}
