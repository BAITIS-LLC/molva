import { describe, expect, it, afterAll } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "node:http";
import {
  ingestRecordings, inspectWav, BadWavError, wavBytes, syntheticProvider,
  createVoiceServer, type TimedShape,
} from "../src/index";

const dir = mkdtempSync(join(tmpdir(), "v3-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const fakeShapes: TimedShape[] = [{ t: 0, dur: 0.1, shape: "D" }, { t: 0.1, dur: 0.1, shape: "X" }];
// what the fake-rhubarb script below echoes back
const svcShapes: TimedShape[] = [{ t: 0, dur: 0.2, shape: "D" }, { t: 0.2, dur: 0.2, shape: "X" }];

function teacherWav(name: string, seconds = 0.5): string {
  const p = join(dir, name);
  writeFileSync(p, wavBytes(new Float32Array(Math.round(22050 * seconds)).fill(0.1)));
  return p;
}

describe("inspectWav", () => {
  it("accepts PCM16 mono; rejects text, truncated, non-PCM", () => {
    const p = teacherWav("ok.wav", 0.5);
    const info = inspectWav(readFileSync(p));
    expect(info.sampleRate).toBe(22050);
    expect(info.durationSec).toBeCloseTo(0.5, 1);
    expect(() => inspectWav(Buffer.from("not audio at all"))).toThrow(BadWavError);
    const trunc = readFileSync(p).subarray(0, 60); // header lies about data length
    expect(() => inspectWav(Buffer.concat([trunc]))).toThrow(BadWavError);
    const f32 = wavBytes(new Float32Array(100));
    f32.writeUInt16LE(3, 20); // IEEE float encoding
    expect(() => inspectWav(f32)).toThrow(BadWavError);
  });
});

describe("ingestRecordings (V-3)", () => {
  it("recorded wav → BeatSpeech with real duration + analyzed shapes", async () => {
    const out = join(dir, "out1");
    const beats = await ingestRecordings(
      [{ index: 0, wavPath: teacherWav("t0.wav", 1) }, { index: 1, wavPath: teacherWav("t1.wav", 2) }],
      { outDir: out, analyze: async () => fakeShapes },
    );
    expect(beats[0]!.durationSec).toBeCloseTo(1, 1);
    expect(beats[1]!.durationSec).toBeCloseTo(2, 1);
    expect(beats[0]!.shapes).toEqual(fakeShapes);
    expect(readFileSync(join(out, "speech-0.wav"))).toEqual(readFileSync(join(dir, "t0.wav"))); // verbatim
  });

  it("non-audio → failed beat; timing failure → audio kept, shapes []", async () => {
    const bad = join(dir, "bad.wav");
    writeFileSync(bad, "definitely not a wav");
    const out = join(dir, "out2");
    const beats = await ingestRecordings(
      [
        { index: 0, wavPath: bad },
        { index: 1, wavPath: teacherWav("ok2.wav") },
      ],
      { outDir: out, analyze: async () => { throw new Error("rhubarb crashed"); } },
    );
    expect(beats[0]!.failed).toBe(true);
    expect(beats[1]!.failed).toBeUndefined();
    expect(beats[1]!.durationSec).toBeGreaterThan(0);
    expect(beats[1]!.shapes).toEqual([]); // degrade to text estimate
    // missing file → failed, not thrown
    const missing = await ingestRecordings([{ index: 2, wavPath: join(dir, "nope.wav") }], { outDir: out });
    expect(missing[0]!.failed).toBe(true);
  });
});

describe("service /analyze (V-3)", () => {
  let srv: Server, port: number;
  afterAll(() => srv?.close());

  it("no RHUBARB_BIN → 503; non-wav → 400; valid → 200 with shapes", async () => {
    // no rhubarb configured
    srv = createVoiceServer(syntheticProvider(), join(dir, "svc-cache")).listen(0);
    await new Promise((r) => srv.once("listening", r));
    port = (srv.address() as { port: number }).port;
    const r1 = await fetch(`http://localhost:${port}/analyze`, { method: "POST", body: new Uint8Array(wavBytes(new Float32Array(100))) });
    expect(r1.status).toBe(503);
    srv.close();

    // fake rhubarb: a tiny shell that echoes canned JSON
    const fakeBin = join(dir, "fake-rhubarb.sh");
    writeFileSync(fakeBin, '#!/bin/sh\necho \'{"mouthCues":[{"start":0,"end":0.2,"value":"D"},{"start":0.2,"end":0.4,"value":"X"}]}\'\n');
    const { chmodSync } = await import("node:fs");
    chmodSync(fakeBin, 0o755);
    srv = createVoiceServer(syntheticProvider(), join(dir, "svc-cache2"), { rhubarbBin: fakeBin }).listen(0);
    await new Promise((r) => srv.once("listening", r));
    port = (srv.address() as { port: number }).port;

    const bad = await fetch(`http://localhost:${port}/analyze`, { method: "POST", body: Buffer.from("garbage") });
    expect(bad.status).toBe(400);
    const ok = await fetch(`http://localhost:${port}/analyze`, {
      method: "POST",
      headers: { "content-type": "audio/wav" },
      body: new Uint8Array(wavBytes(new Float32Array(22050))),
    });
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { durationSec: number; shapes: TimedShape[] };
    expect(body.durationSec).toBeCloseTo(1, 1);
    expect(body.shapes).toEqual(svcShapes);
    const health = (await (await fetch(`http://localhost:${port}/health`)).json()) as { rhubarb: boolean };
    expect(health.rhubarb).toBe(true);
  });
});
