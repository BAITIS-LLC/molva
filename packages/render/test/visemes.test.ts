import { describe, expect, it } from "vitest";
import { parseLesson } from "@saitory/lesson-format";
import {
  blinkEvents,
  gestureMarks,
  graphemeViseme,
  seedFrom,
  visemeTimeline,
} from "../src/visemes";

const FPS = 30;

describe("graphemeViseme", () => {
  it("maps vowels and bilabials, others to rest", () => {
    expect(graphemeViseme("a")).toBe("A");
    expect(graphemeViseme("О")).toBe("O");
    expect(graphemeViseme("у")).toBe("U");
    expect(graphemeViseme("и")).toBe("I");
    expect(graphemeViseme("m")).toBe("M");
    expect(graphemeViseme("п")).toBe("M");
    expect(graphemeViseme("k")).toBe("X");
    expect(graphemeViseme("!")).toBe("X");
  });
});

describe("visemeTimeline", () => {
  it("spans the given window and ends on a rest viseme", () => {
    const ev = visemeTimeline("Water is wet", 0, 10, FPS);
    expect(ev.length).toBeGreaterThan(8);
    expect(ev[0]!.frame).toBe(0);
    expect(ev[ev.length - 1]!.v).toBe("X");
    expect(ev[ev.length - 1]!.frame).toBe(Math.round(10 * FPS));
    // monotonically non-decreasing frames
    for (let i = 1; i < ev.length; i++) expect(ev[i]!.frame).toBeGreaterThanOrEqual(ev[i - 1]!.frame);
  });

  it("compresses or stretches to fit the speech window", () => {
    // "amiu" natural ≈ 0.36s — a 0.2s window compresses, 2s stretches (clamped 3×).
    const tight = visemeTimeline("amiu", 0, 0.2, FPS);
    const wide = visemeTimeline("amiu", 0, 2, FPS);
    expect(wide[1]!.frame).toBeGreaterThan(tight[1]!.frame);
    // Rest marker lands exactly at the window edge in both cases.
    expect(tight[tight.length - 1]!.frame).toBe(Math.round(0.2 * FPS));
    expect(wide[wide.length - 1]!.frame).toBe(Math.round(2 * FPS));
  });

  it("empty text → empty timeline", () => {
    expect(visemeTimeline("  ", 0, 5, FPS)).toEqual([]);
  });
});

describe("blinkEvents", () => {
  it("is deterministic per seed and spaced 2.4–4.6s apart", () => {
    const a = blinkEvents(0, 60, FPS, 42);
    const b = blinkEvents(0, 60, FPS, 42);
    expect(a).toEqual(b);
    for (let i = 1; i < a.length; i++) {
      const gap = (a[i]! - a[i - 1]!) / FPS;
      expect(gap).toBeGreaterThanOrEqual(2.4);
      expect(gap).toBeLessThanOrEqual(4.7);
    }
  });
  it("different seeds produce different schedules", () => {
    expect(blinkEvents(0, 60, FPS, 1)).not.toEqual(blinkEvents(0, 60, FPS, 999));
  });
});

describe("seedFrom", () => {
  it("hashes strings stably", () => {
    expect(seedFrom("Sky")).toBe(seedFrom("Sky"));
    expect(seedFrom("Sky")).not.toBe(seedFrom("Sea"));
  });
});

describe("gestureMarks", () => {
  const beat = parseLesson(
    "Title: T\nObjective: X\nLang: en\nTemplate: lesson-default\n\n.LESSON B\n\nPRESENTER\nhi\n[GESTURE point]\n[GESTURE nod]\n",
  ).doc.beats[0]!;

  it("spreads marks inside the beat with a fixed duration", () => {
    const marks = gestureMarks(beat, 10, 20, FPS);
    expect(marks).toHaveLength(2);
    expect(marks[0]!.name).toBe("point");
    expect(marks[1]!.name).toBe("nod");
    expect(marks[0]!.durationFrames).toBe(48); // 1.6s * 30
    // inside the beat window
    for (const m of marks) {
      expect(m.frame).toBeGreaterThanOrEqual(0);
      expect(m.frame).toBeLessThan((10 + 20) * FPS);
    }
    // distinct slots
    expect(marks[1]!.frame).toBeGreaterThan(marks[0]!.frame);
  });
});
