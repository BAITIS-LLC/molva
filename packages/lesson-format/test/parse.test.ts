import { describe, expect, it } from "vitest";
import { isScreenDirective, parseLesson } from "../src/index";

const DEMO = `Title: Why the Sky Is Blue
Objective: Explain why daylight sky appears blue using scattering of light
Lang: en
Template: lesson-default
Presenter: PRESENTER

.LESSON Hook

PRESENTER
Look up at the sky on a clear day. Why is it blue — and not green, or purple?

[SCREEN text "Why is the sky blue?"]
[BEAT 0:00]
[CHAPTER "Hook"]

.LESSON Concept

PRESENTER
Sunlight looks white, but it is a mix of every color.
(scientific tone)
Air scatters short wavelengths — blue — far more strongly than red.
The scattered blue reaches your eyes from every direction.

[SCREEN infographic scheme sunlight_scatter]
[BEAT 0:50]
[AI-DEMO milk_tank_scatter]
`;

describe("parseLesson", () => {
  it("reads title-page metadata", () => {
    const { doc, findings } = parseLesson(DEMO);
    expect(findings).toEqual([]);
    expect(doc.meta).toEqual({
      title: "Why the Sky Is Blue",
      objective: "Explain why daylight sky appears blue using scattering of light",
      objectives: ["Explain why daylight sky appears blue using scattering of light"],
      objectiveCount: 1,
      lang: "en",
      template: "lesson-default",
      presenter: "PRESENTER",
    });
  });

  it("splits the document into beats at scene headings", () => {
    const { doc } = parseLesson(DEMO);
    expect(doc.beats.map((b) => b.name)).toEqual(["Hook", "Concept"]);
    expect(doc.beats[0]!.line).toBe(7);
  });

  it("collects the says column without parentheticals", () => {
    const { doc } = parseLesson(DEMO);
    const concept = doc.beats[1]!;
    expect(concept.says).toHaveLength(3);
    expect(concept.says[1]!.text).toContain("Air scatters");
    expect(concept.says.some((s) => s.text.includes("scientific tone"))).toBe(false);
  });

  it("collects directives with kinds, args and line numbers", () => {
    const { doc } = parseLesson(DEMO);
    const hook = doc.beats[0]!;
    expect(hook.directives.map((d) => d.kind)).toEqual(["text", "BEAT", "CHAPTER"]);
    expect(hook.directives[0]).toMatchObject({ args: '"Why is the sky blue?"' });
    const concept = doc.beats[1]!;
    expect(concept.directives.map((d) => d.kind)).toEqual([
      "infographic",
      "BEAT",
      "AI-DEMO",
    ]);
    expect(concept.directives[0]).toMatchObject({ args: "scheme sunlight_scatter" });
  });

  it("marks [SCREEN] and [AI-DEMO] as visual directives", () => {
    const { doc } = parseLesson(DEMO);
    const visuals = doc.beats
      .flatMap((b) => b.directives)
      .filter((d) => isScreenDirective(d) || d.kind === "AI-DEMO");
    expect(visuals.map((d) => d.kind)).toEqual(["text", "infographic", "AI-DEMO"]);
  });

  it("flags malformed and unknown directive lines", () => {
    const src = `.LESSON Hook\n\nPRESENTER\nHi.\n\n[SCREEN]\n[FOO bar]\n[BEAT soon]\n[SCREEN presenter sideways]\n`;
    const { findings } = parseLesson(src);
    const codes = findings.map((f) => f.code);
    expect(codes).toEqual([
      "LESSON_SCREEN_SYNTAX",
      "LESSON_SCREEN_SYNTAX",
      "LESSON_SCREEN_SYNTAX",
      "LESSON_SCREEN_SYNTAX",
    ]);
    expect(findings.every((f) => f.severity === "error")).toBe(true);
    expect(findings.map((f) => f.line)).toEqual([6, 7, 8, 9]);
  });

  it("ignores notes, boneyard, sections, transitions, page breaks", () => {
    const src = `Title: T
Objective: O

.LESSON Hook

# a section
= a synopsis
[[ a note ]]
/* boneyard */
> CUT TO:
===

PRESENTER
Hello there.

[SCREEN text "hi"]
`;
    const { doc, findings } = parseLesson(src);
    expect(findings).toEqual([]);
    expect(doc.beats).toHaveLength(1);
    expect(doc.beats[0]!.says).toHaveLength(1);
    expect(doc.beats[0]!.directives).toHaveLength(1);
  });

  it("keeps dialogue open across interleaved directives", () => {
    const src = `.LESSON Hook\n\nPRESENTER\nFirst part.\n[SCREEN image fig.png]\nSecond part.\n\n.LESSON Why\n\nPRESENTER\nNext.\n[SCREEN text "t"]\n`;
    const { doc, findings } = parseLesson(src);
    expect(findings).toEqual([]);
    expect(doc.beats[0]!.says.map((s) => s.text)).toEqual(["First part.", "Second part."]);
    expect(doc.beats[0]!.directives).toHaveLength(1);
  });

  it("puts pre-scene content into a preamble beat", () => {
    const src = `Title: T
Objective: O

PRESENTER
Early words.

[SCREEN text "intro"]
`;
    const { doc } = parseLesson(src);
    expect(doc.beats[0]!.name).toBe("(preamble)");
    expect(doc.beats[0]!.says).toHaveLength(1);
  });
});
