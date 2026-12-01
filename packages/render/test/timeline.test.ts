import { describe, expect, it } from "vitest";
import { parseLesson } from "@saitory/lesson-format";
import {
  blinkEvents,
  buildTimeline,
  computeBeatTimings,
  gestureMarks,
  graphemeViseme,
  musicVolumeAt,
  quizPhase,
  resolveQuiz,
  seedFrom,
  visemeTimeline,
  FPS,
} from "../src/index";

const HEADER = "Title: T\nObjective: One clear goal\nLang: en\nTemplate: lesson-default\n\n";

function doc(src: string) {
  return parseLesson(HEADER + src).doc;
}

describe("buildTimeline", () => {
  it("honors declared [BEAT] start times and derives durations from gaps", () => {
    const d = doc(
      `.LESSON Hook\n\nPRESENTER\nhi there\n[BEAT 0:00]\n\n` +
        `.LESSON Why\n\nPRESENTER\nmore words here\n[SCREEN text "x"]\n[BEAT 0:30]\n\n` +
        `.LESSON Demo\n\nPRESENTER\nend\n[BEAT 1:00]\n`,
    );
    const m = buildTimeline(d);
    expect(m.segments.map((s) => s.startFrame)).toEqual([0, 30 * FPS, 60 * FPS]);
    // Hook: gap to next declared start = 30s; Why: 30s; Demo: estimate.
    expect(m.segments[0]!.durationFrames).toBe(30 * FPS);
    expect(m.segments[1]!.durationFrames).toBe(30 * FPS);
    expect(m.segments[2]!.durationFrames).toBeGreaterThan(0);
    expect(m.durationFrames).toBe(
      m.segments[2]!.startFrame + m.segments[2]!.durationFrames,
    );
  });

  it("lays beats sequentially at speech pace when no [BEAT] tags exist", () => {
    const words = Array.from({ length: 30 }, (_, i) => `w${i}`).join(" ");
    const d = doc(`.LESSON A\n\nPRESENTER\n${words}\n\n.LESSON B\n\nPRESENTER\n${words}\n`);
    const timings = computeBeatTimings(d.beats);
    // 30 words @150wpm = 12s
    expect(timings[0]!.startSec).toBe(0);
    expect(timings[0]!.durationSec).toBeCloseTo(12, 1);
    expect(timings[1]!.startSec).toBeCloseTo(12, 1);
  });

  it("enforces the minimum segment duration for silent beats", () => {
    const d = doc(`.LESSON A\n\n[SCREEN text "x"]\n\n.LESSON B\n\nPRESENTER\nhi\n`);
    const m = buildTimeline(d);
    expect(m.segments[0]!.durationFrames).toBe(2 * FPS);
  });

  it("picks the last visual directive and presenter mode per beat", () => {
    const d = doc(
      `.LESSON A\n\nPRESENTER\nhi\n[SCREEN text "first"]\n[SCREEN infographic scheme foo]\n[SCREEN presenter full]\n`,
    );
    const m = buildTimeline(d);
    expect(m.segments[0]!.screen).toEqual({ kind: "infographic", args: "scheme foo" });
    expect(m.segments[0]!.presenter).toBe("full");
  });

  it("maps [AI-DEMO] onto the ai-demo screen", () => {
    const d = doc(`.LESSON A\n\nPRESENTER\nhi\n[AI-DEMO clip1]\n`);
    expect(buildTimeline(d).segments[0]!.screen?.kind).toBe("ai-demo");
  });

  it("defaults presenter to corner and off when declared", () => {
    const d = doc(
      `.LESSON A\n\nPRESENTER\nhi\n\n.LESSON B\n\nPRESENTER\nhi\n[SCREEN presenter off]\n`,
    );
    const m = buildTimeline(d);
    expect(m.segments.map((s) => s.presenter)).toEqual(["corner", "off"]);
  });

  it("emits one subtitle cue per says line covering the whole segment", () => {
    const d = doc(`.LESSON A\n\nPRESENTER\nshort\nthis one is quite a bit longer\n\n`);
    const m = buildTimeline(d);
    const cues = m.subtitles;
    expect(cues).toHaveLength(2);
    expect(cues[0]!.startFrame).toBe(0);
    expect(cues[1]!.endFrame).toBe(m.segments[0]!.durationFrames);
    expect(cues[1]!.startFrame).toBeLessThan(cues[1]!.endFrame);
    expect(cues[0]!.text).toBe("short");
  });

  it("collects chapters and speech windows", () => {
    const d = doc(
      `.LESSON A\n\nPRESENTER\nhi\n[CHAPTER "Intro"]\n[BEAT 0:05]\n\n` +
        `.LESSON B\n\n[SCREEN text "x"]\n[CHAPTER "Quiet"]\n[BEAT 0:20]\n`,
    );
    const m = buildTimeline(d);
    expect(m.chapters).toEqual([
      { frame: 5 * FPS, title: "Intro" },
      { frame: 20 * FPS, title: "Quiet" },
    ]);
    // Beat B has no says → no speech window for it.
    expect(m.speechWindows).toHaveLength(1);
    expect(m.speechWindows[0]![0]).toBeCloseTo(5);
  });

  it("opens a chapter per beat from structure, [CHAPTER] overrides the title", () => {
    const d = doc(
      `.LESSON Hook\n\nPRESENTER\nhi\n\n.LESSON Middle\n\nPRESENTER\nyo\n[CHAPTER "Halfway"]\n\n.LESSON End\n\nPRESENTER\nbye\n`,
    );
    const m = buildTimeline(d);
    expect(m.chapters.map((c) => c.title)).toEqual(["Hook", "Halfway", "End"]);
  });

  it("skips a truly empty preamble but keeps one with content", () => {
    const withPreamble = doc(`Some stray action line\n\n.LESSON A\n\nPRESENTER\nhi\n`);
    // Action lines are ignored, so preamble is empty → dropped.
    expect(buildTimeline(withPreamble).segments).toHaveLength(1);
  });

  it("gives interactive screens a dwell-time floor", () => {
    const d = doc(`.LESSON Q\n\nPRESENTER\nquick question\n[SCREEN quiz "q?"]\n`);
    const m = buildTimeline(d);
    expect(m.segments[0]!.durationFrames).toBe(15 * FPS);
  });

  it("embeds quizzes into the manifest and resolves named + inline forms", () => {
    const map = {
      q1: {
        question: "Pick one",
        options: [{ id: "a", text: "A" }],
        correct: "a",
        explanation: "because",
      },
    };
    const d = doc(`.LESSON Q\n\nPRESENTER\nthink\n[SCREEN quiz q1]\n`);
    const m = buildTimeline(d, { quizzes: map });
    expect(m.quizzes).toEqual(map);
    expect(resolveQuiz("q1", map)?.question).toBe("Pick one");
    const inline = resolveQuiz('"Inline question?"', map);
    expect(inline?.question).toBe("Inline question?");
    expect(inline?.options).toEqual([]);
    expect(resolveQuiz("unknown_name", map)).toBeNull();
  });

  it("quizPhase splits the segment at the reveal share", () => {
    expect(quizPhase(0, 100)).toBe("question");
    expect(quizPhase(54, 100)).toBe("question");
    expect(quizPhase(55, 100)).toBe("reveal");
    expect(quizPhase(99, 100)).toBe("reveal");
  });

  it("emits viseme/blink/gesture presenter data (L2)", () => {
    const d = doc(
      `.LESSON Talk\n\nPRESENTER\nWater is wet.\n\n.LESSON Move\n\nPRESENTER\nLook!\n[GESTURE point]\n`,
    );
    const m = buildTimeline(d);
    expect(m.visemes!.length).toBeGreaterThan(10);
    expect(m.visemes![0]!.frame).toBe(0);
    expect(m.visemes!.some((e) => e.v === "A" || e.v === "E")).toBe(true);
    expect(m.gestures).toHaveLength(1);
    expect(m.gestures![0]!.name).toBe("point");
    expect(m.blinks!.length).toBeGreaterThan(0);
    // Same input → byte-identical animation data (determinism check).
    expect(buildTimeline(d).visemes).toEqual(m.visemes);
    expect(buildTimeline(d).blinks).toEqual(m.blinks);
  });

  it("attaches music/narration specs only when sources are given", () => {
    const d = doc(`.LESSON A\n\nPRESENTER\nhi\n`);
    const plain = buildTimeline(d);
    expect(plain.music).toBeUndefined();
    expect(plain.narration).toBeUndefined();
    const full = buildTimeline(d, { musicSrc: "music.wav", narrationSrc: "n.wav" });
    expect(full.music!.baseVolume).toBeCloseTo(0.1);
    expect(full.music!.duckVolume).toBeLessThan(full.music!.baseVolume);
    expect(full.narration!.src).toBe("n.wav");
  });
});

describe("musicVolumeAt", () => {
  const W: Array<[number, number]> = [[10, 20]];

  it("holds base volume outside speech", () => {
    expect(musicVolumeAt(0, W)).toBe(0.1);
    expect(musicVolumeAt(30, W)).toBe(0.1);
  });

  it("ducks to the floor deep inside a window", () => {
    expect(musicVolumeAt(15, W)).toBe(0.025);
  });

  it("ramps down and back up at window edges", () => {
    const ramp = 0.3;
    const mid = musicVolumeAt(10 + ramp / 2, W);
    expect(mid).toBeGreaterThan(0.025);
    expect(mid).toBeLessThan(0.1);
    const up = musicVolumeAt(20 - ramp / 2, W);
    expect(up).toBeGreaterThan(0.025);
    expect(up).toBeLessThan(0.1);
  });
});

describe("a beat written as rows", () => {
  const words = (n: number, w = "light") => Array.from({ length: n }, () => w).join(" ");
  const rows = `.LESSON Concept\n\nPRESENTER\n[SCREEN text "Key light"]\n${words(20)}\n[SCREEN infographic "fill added"]\n${words(10)}\n[SCREEN image "rim added"]\n${words(10)}\n`;

  it("becomes one segment per picture, each held for its share of the speech", () => {
    const m = buildTimeline(doc(rows));
    expect(m.segments.map((s) => s.screen?.args)).toEqual(['"Key light"', '"fill added"', '"rim added"']);
    expect(m.segments.map((s) => s.index)).toEqual([0, 1, 2]);
    expect(m.segments.every((s) => s.beatIndex === 0 && s.beat === "Concept")).toBe(true);
    // 40 words = 16 s; 20/10/10 words → 8 s, 4 s, 4 s
    expect(m.segments.map((s) => s.durationFrames)).toEqual([8 * FPS, 4 * FPS, 4 * FPS]);
    // contiguous, and the beat is exactly as long as before
    expect(m.segments[1]!.startFrame).toBe(m.segments[0]!.startFrame + m.segments[0]!.durationFrames);
    expect(m.segments[2]!.startFrame + m.segments[2]!.durationFrames).toBe(m.durationFrames);
    expect(m.durationFrames).toBe(16 * FPS);
    // chapters and speech stay per beat
    expect(m.chapters).toHaveLength(1);
    expect(m.speechWindows).toHaveLength(1);
  });

  it("speech before the first picture belongs to it; a picture with no speech still gets time", () => {
    const m = buildTimeline(doc(`.LESSON A\n\nPRESENTER\n${words(15)}\n[SCREEN text "one"]\n${words(15)}\n[SCREEN text "two"]\n`));
    expect(m.segments.map((s) => s.screen?.args)).toEqual(['"one"', '"two"']);
    expect(m.segments[0]!.startFrame).toBe(0);
    expect(m.segments[1]!.durationFrames).toBeGreaterThanOrEqual(1 * FPS);
    expect(m.segments[0]!.durationFrames).toBeGreaterThan(m.segments[1]!.durationFrames * 3);
  });

  it("stacked directives with no speech between them still mean: the last one wins", () => {
    const stacked = buildTimeline(doc(`.LESSON A\n\nPRESENTER\nhi\n[SCREEN text "first"]\n[SCREEN infographic scheme foo]\n`));
    expect(stacked.segments).toHaveLength(1);
    expect(stacked.segments[0]!.screen).toEqual({ kind: "infographic", args: "scheme foo" });
    const mixed = buildTimeline(doc(`.LESSON A\n\nPRESENTER\n[SCREEN text "a"]\n[SCREEN text "b"]\n${words(10)}\n[SCREEN text "c"]\n${words(10)}\n`));
    expect(mixed.segments.map((s) => s.screen?.args)).toEqual(['"b"', '"c"']);
  });

  it("several beats: segment indexes run on, beat indexes do not", () => {
    const m = buildTimeline(doc(`.LESSON Hook\n\nPRESENTER\n${words(10)}\n[SCREEN text "q"]\n\n` + rows));
    expect(m.segments.map((s) => [s.index, s.beatIndex])).toEqual([[0, 0], [1, 1], [2, 1], [3, 1]]);
    expect(m.segments[1]!.startFrame).toBe(m.segments[0]!.durationFrames);
  });

  it("a quiz picture inside a beat keeps time to answer", () => {
    const m = buildTimeline(doc(`.LESSON Recap\n\nPRESENTER\n[SCREEN text "recap"]\n${words(100)}\n[SCREEN quiz q1]\n${words(5)}\n`));
    const quiz = m.segments.find((s) => s.screen?.kind === "quiz")!;
    expect(quiz.durationFrames).toBeGreaterThanOrEqual(10 * FPS);
  });
});
