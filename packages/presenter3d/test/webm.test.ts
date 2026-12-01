import { describe, expect, it } from "vitest";
import { exportFrameTimes, fixWebmDuration, pickAlphaWebmMime, webmDurationMs } from "../src/webm";

// synthetic MediaRecorder-like WebM: EBML header, Segment of UNKNOWN size, Info without Duration, a Cluster
const EBML = [0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x82, 0x81, 0x77]; // DocType-ish child, 4 bytes
const INFO = [0x15, 0x49, 0xa9, 0x66, 0x87, 0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40]; // TimecodeScale = 1_000_000
const CLUSTER = [0x1f, 0x43, 0xb6, 0x75, 0x84, 0xe7, 0x81, 0x00, 0xa3];
const seg = (sizeBytes: number[]) => new Uint8Array([...EBML, 0x18, 0x53, 0x80, 0x67, ...sizeBytes, ...INFO, ...CLUSTER]);

describe("alpha webm", () => {
  it("prefers VP9, then VP8, for a transparent canvas recording", () => {
    expect(pickAlphaWebmMime((mime) => mime.includes("vp9"))).toBe("video/webm;codecs=vp9");
    expect(pickAlphaWebmMime((mime) => mime.includes("vp8"))).toBe("video/webm;codecs=vp8");
    expect(pickAlphaWebmMime(() => false)).toBe("video/webm");
  });
});

describe("exportFrameTimes", () => {
  it("covers the whole requested duration, not a 4 second cap", () => {
    const times = exportFrameTimes(12, 15);
    expect(times[0]).toBe(0);
    expect(times[times.length - 1]).toBe(12);
    expect(times.length).toBeGreaterThan(12 * 15);
  });
});

describe("fixWebmDuration", () => {
  it("inserts Duration into Info of an unknown-size Segment; the cluster survives", () => {
    const src = seg([0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
    expect(webmDurationMs(src)).toBeNull();
    const out = fixWebmDuration(src, 123456);
    expect(webmDurationMs(out)).toBeCloseTo(123456, 3);
    expect([...out.slice(-CLUSTER.length)]).toEqual(CLUSTER);
  });
  it("known Segment size grows by the inserted bytes", () => {
    const body = INFO.length + CLUSTER.length;
    const out = fixWebmDuration(seg([0x80 | body]), 5000);
    expect(webmDurationMs(out)).toBeCloseTo(5000, 3);
    expect([...out.slice(-CLUSTER.length)]).toEqual(CLUSTER);
  });
  it("existing Duration is overwritten in place; non-WebM is returned unchanged", () => {
    const once = fixWebmDuration(seg([0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]), 1000);
    const twice = fixWebmDuration(once, 2500);
    expect(twice.length).toBe(once.length);
    expect(webmDurationMs(twice)).toBeCloseTo(2500, 3);
    const junk = new Uint8Array([1, 2, 3]);
    expect(fixWebmDuration(junk, 10)).toBe(junk);
  });
});
