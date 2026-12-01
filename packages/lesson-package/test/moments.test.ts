import { describe, expect, it } from "vitest";
import { evaluateMechanicAnswer, momentsFromManifest, parseMomentArgs } from "../src/index";

const Q = { question: "Why is the sunset red?", options: [{ id: "a", text: "Red scatters most" }, { id: "b", text: "Blue is scattered away" }], correct: "b", explanation: "" };
const seg = (startFrame: number, args: string) => ({ startFrame, screen: { kind: "quiz", args } });

describe("V-6d moments from the render manifest", () => {
  it("parses name/kind/card", () => {
    expect(parseMomentArgs('"sunset_red"')).toEqual({ name: "sunset_red", kind: "question" });
    expect(parseMomentArgs("boss kind=creature card=naale-baa")).toEqual({ name: "boss", kind: "creature", card: "naale-baa" });
  });
  it("a quiz screen becomes a moment at its start second; the answer index comes from the option id", () => {
    const r = momentsFromManifest({ fps: 30, durationFrames: 9000, quizzes: { sunset_red: Q },
      segments: [{ startFrame: 0, screen: { kind: "text", args: "x" } }, seg(1500, "sunset_red")] });
    expect(r.errors).toEqual([]);
    expect(r.moments).toEqual([{ id: "sunset_red", atSec: 50, kind: "question", prompt: Q.question, options: ["Red scatters most", "Blue is scattered away"], correct: 1 }]);
  });
  it("missing quiz / bad kind / bad correct are errors; closer than 2 min is a warning", () => {
    const r = momentsFromManifest({ fps: 30, durationFrames: 9000, quizzes: { a: Q, b: Q, bad: { ...Q, correct: "z" } },
      segments: [seg(0, "a"), seg(1800, "b kind=creature card=c1"), seg(2000, "nope"), seg(2100, "a kind=dance"), seg(2200, "bad")] });
    expect(r.errors.map((e) => e.code)).toEqual(["QUIZ_MISSING", "BAD_KIND", "BAD_CORRECT"]);
    expect(r.moments.map((m) => [m.id, m.atSec, m.kind])).toEqual([["a", 0, "question"], ["b", 60, "creature"]]);
    expect(r.moments[1]!.creatureCardId).toBe("c1");
    expect(r.warnings).toEqual([{ code: "MOMENTS_DENSE", name: "b", atSec: 60, prevAtSec: 0 }]);
  });
  it("more than 12 moments is an error, like the classroom server (400)", () => {
    const quizzes = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`q${i}`, Q]));
    const r = momentsFromManifest({ fps: 30, durationFrames: 30 * 3600, quizzes,
      segments: Array.from({ length: 13 }, (_, i) => seg(i * 30 * 150, `q${i}`)) });
    expect(r.errors.map((e) => e.code)).toEqual(["MOMENTS_TOO_MANY"]);
    expect(r.warnings).toEqual([]);
  });
  it("the same quiz in two beats gets unique ids (the classroom rejects duplicates) + a warning", () => {
    const r = momentsFromManifest({ fps: 30, durationFrames: 30 * 900, quizzes: { recap: Q },
      segments: [seg(30 * 60, "recap"), seg(30 * 300, "recap"), seg(30 * 600, "recap")] });
    expect(r.errors).toEqual([]);
    expect(r.moments.map((m) => m.id)).toEqual(["recap", "recap~2", "recap~3"]);
    expect(r.warnings.map((w) => w.code)).toEqual(["QUIZ_REPEATED", "QUIZ_REPEATED"]);
  });
  it("avoids id collisions when another quiz is already named recap~2", () => {
    const r = momentsFromManifest({ fps: 30, durationFrames: 30 * 900, quizzes: { recap: Q, "recap~2": Q },
      segments: [seg(30 * 60, "recap"), seg(30 * 300, "recap"), seg(30 * 600, "recap~2")] });
    expect(r.errors).toEqual([]);
    expect(r.moments.map((m) => m.id)).toEqual(["recap", "recap~2", "recap~2~2"]);
    expect(r.warnings.map((w) => w.code)).toEqual(["QUIZ_REPEATED"]);
  });
  it("supports interactive mechanics (matching, order, cloze, explorable) and evaluates answers", () => {
    const matchingMech = { type: "matching" as const, left: ["1/2", "3/4"], right: ["0.75", "0.5"], pairs: [1, 0] };
    const orderMech = { type: "order" as const, items: ["Step B", "Step A"], solutionOrder: [1, 0] };
    const clozeMech = { type: "cloze" as const, template: "1/2 + [___] = [___]", tokens: ["1/4", "3/4", "1"], blankIndices: [0, 1] };
    const explorableMech = {
      type: "explorable" as const,
      paramLabel: "Light",
      outputLabel: "Glucose",
      min: 0,
      max: 100,
      step: 5,
      initial: 20,
      target: 75,
      tolerance: 5,
    };
    const r = momentsFromManifest({
      fps: 30,
      durationFrames: 30 * 900,
      quizzes: {
        m_match: { ...Q, mechanic: matchingMech },
        m_order: { ...Q, mechanic: orderMech },
        m_cloze: { ...Q, mechanic: clozeMech },
        m_exp: { ...Q, mechanic: explorableMech },
      },
      segments: [
        seg(30 * 60, "m_match kind=matching"),
        seg(30 * 200, "m_order kind=order"),
        seg(30 * 360, "m_cloze kind=cloze"),
        seg(30 * 520, "m_exp kind=explorable"),
      ],
    });
    expect(r.errors).toEqual([]);
    expect(r.moments.map((m) => m.kind)).toEqual(["matching", "order", "cloze", "explorable"]);
    expect(r.moments[0]!.mechanic).toEqual(matchingMech);
    expect(evaluateMechanicAnswer(matchingMech, [1, 0])).toBe(true);
    expect(evaluateMechanicAnswer(matchingMech, [0, 1])).toBe(false);
    expect(evaluateMechanicAnswer(orderMech, [1, 0])).toBe(true);
    expect(evaluateMechanicAnswer(orderMech, [0, 1])).toBe(false);
    expect(evaluateMechanicAnswer(clozeMech, [0, 1])).toBe(true);
    expect(evaluateMechanicAnswer(clozeMech, [1, 0])).toBe(false);
    expect(evaluateMechanicAnswer(explorableMech, 75)).toBe(true);
    expect(evaluateMechanicAnswer(explorableMech, 70)).toBe(true);
    expect(evaluateMechanicAnswer(explorableMech, 40)).toBe(false);
  });
});
