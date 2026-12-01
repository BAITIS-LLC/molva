import { describe, expect, it } from "vitest";
import { parseLesson } from "@saitory/lesson-format";
import { buildTimeline } from "../src/index";
import { rhubarbToViseme, shapesToVisemeEvents } from "../src/visemes";

const SRC = `Title: Test Lesson
Objective: learn

.LESSON Intro

PRESENTER
Hello class.

.LESSON Body

PRESENTER
More words here.
`;

const doc = () => parseLesson(SRC).doc;

describe("rhubarb→viseme mapping", () => {
  it("all nine shapes map; unknown → X", () => {
    expect(rhubarbToViseme("A")).toBe("M");
    expect(rhubarbToViseme("B")).toBe("X");
    expect(rhubarbToViseme("C")).toBe("E");
    expect(rhubarbToViseme("D")).toBe("A");
    expect(rhubarbToViseme("E")).toBe("O");
    expect(rhubarbToViseme("F")).toBe("U");
    expect(rhubarbToViseme("G")).toBe("M");
    expect(rhubarbToViseme("H")).toBe("I");
    expect(rhubarbToViseme("X")).toBe("X");
    expect(rhubarbToViseme("?")).toBe("X");
  });

  it("shapesToVisemeEvents offsets frames and ends at X", () => {
    const ev = shapesToVisemeEvents(
      [{ t: 0, dur: 0.1, shape: "D" }, { t: 0.1, dur: 0.1, shape: "F" }],
      5, 30,
    );
    expect(ev[0]).toEqual({ frame: 150, v: "A" });
    expect(ev[1]).toEqual({ frame: 153, v: "U" });
    expect(ev[ev.length - 1]!.v).toBe("X"); // mouth rests at track end
  });
});

describe("buildTimeline with speech (V-2)", () => {
  it("audio duration grounds beat length; shapes ground visemes", () => {
    // beat 0: 3s of audio; beat 1: fails → estimate
    const speech = [
      { index: 0, src: "speech-0.wav", durationSec: 3, shapes: [{ t: 0, dur: 0.5, shape: "D" }, { t: 0.5, dur: 0.5, shape: "F" }] },
      { index: 1, src: "speech-1.wav", durationSec: 0, shapes: [], failed: true },
    ];
    const m = buildTimeline(doc(), { speech, fps: 30 });
    // segment 0 duration = 3 + 0.3 tail
    expect(m.segments[0]!.durationFrames).toBe(Math.round(3.3 * 30));
    // visemes of beat 0 come from the track (A then U), not the text estimate
    const beat0 = m.visemes!.filter((v) => v.frame >= m.segments[0]!.startFrame && v.frame < m.segments[1]!.startFrame);
    expect(beat0.map((v) => v.v).slice(0, 2)).toEqual(["A", "U"]);
    // beat 1 falls back to estimate (non-empty, may vary)
    const beat1 = m.visemes!.filter((v) => v.frame >= m.segments[1]!.startFrame);
    expect(beat1.length).toBeGreaterThan(0);
  });

  it("no speech → identical to estimate path (regression)", () => {
    const a = buildTimeline(doc(), { fps: 30 });
    const b = buildTimeline(doc(), { fps: 30, speech: [] });
    expect(a).toEqual(b);
  });
});
