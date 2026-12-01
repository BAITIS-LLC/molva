import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  beatStart,
  checkLesson,
  estimateDurationSec,
  estimateLessonWeightMb,
  lintLesson,
  LOW_BW_BITRATE_KBPS,
  LOW_BW_LIMIT_MB,
  parseBeatTime,
  parseLesson,
} from "../src/index";

function lesson(overrides: { objective?: string; beats?: string } = {}): string {
  const obj = overrides.objective ?? "Objective: One clear goal\n";
  const beats =
    overrides.beats ??
    `.LESSON Hook\n\nPRESENTER\n${"word ".repeat(30)}\n[SCREEN text "a"]\n`;
  return `Title: T\n${obj}Lang: en\nTemplate: lesson-default\n\n${beats}`;
}

describe("checks", () => {
  it("flags a missing objective and duplicate objectives", () => {
    const noObj = lintLesson(lesson({ objective: "" }));
    expect(noObj.findings).toContainEqual(
      expect.objectContaining({ code: "LESSON_OBJECTIVE_MISSING", severity: "error" }),
    );
    const two = lintLesson(
      lesson({ objective: "Objective: A\nObjective: B\n" }),
    );
    const msg = two.findings.find((f) => f.code === "LESSON_OBJECTIVE_COUNT");
    expect(msg?.message).toContain("2");
    expect(two.findings.some((f) => f.code === "LESSON_OBJECTIVE_MISSING")).toBe(false);
  });

  it("treats Russian beat names as the default template", () => {
    const src = [
      ".LESSON Вступление",
      "PRESENTER",
      "hello",
      "[SCREEN text \"a\"]",
      ".LESSON Освещение",
      "PRESENTER",
      "why",
      "[SCREEN text \"b\"]",
      ".LESSON Демонстрация",
      "PRESENTER",
      "demo",
      "[SCREEN text \"c\"]",
      ".LESSON Пример",
      "PRESENTER",
      "ex",
      "[SCREEN text \"d\"]",
      ".LESSON Тест",
      "PRESENTER",
      "quiz",
      "[SCREEN text \"e\"]",
    ].join("\n");
    const { findings } = lintLesson(lesson({ beats: src }));
    const order = findings.filter((f) => f.code === "LESSON_TEMPLATE_ORDER");
    expect(order.some((f) => f.message.includes("outside the default template"))).toBe(false);
    expect(order.some((f) => f.message.includes("missing: hook"))).toBe(false);
  });

  it("flags speech gaps over 10s between visual changes", () => {
    // 50 words ≈ 20 s between two visuals → one gap finding.
    const src = `.LESSON Hook\n\nPRESENTER\n${"word ".repeat(50)}\n[SCREEN text "a"]\n${"word ".repeat(5)}\n`;
    const { findings } = lintLesson(lesson({ beats: src }));
    const gaps = findings.filter((f) => f.code === "LESSON_PACING_GAP");
    expect(gaps).toHaveLength(1);
    expect(gaps[0]!.severity).toBe("warning");
    expect(gaps[0]!.line).toBe(9);
  });

  it("does not flag gaps at or under 10s", () => {
    const src = `.LESSON Hook\n\nPRESENTER\n${"word ".repeat(25)}\n[SCREEN text "a"]\n${"word ".repeat(25)}\n[SCREEN text "b"]\n`;
    const { findings } = lintLesson(lesson({ beats: src }));
    expect(findings.filter((f) => f.code === "LESSON_PACING_GAP")).toEqual([]);
  });

  it("flags beats with no visual directive (silent test)", () => {
    const src = `.LESSON Hook\n\nPRESENTER\nhello\n\n.LESSON Why\n\nPRESENTER\nworld\n[SCREEN text "x"]\n`;
    const { findings } = lintLesson(lesson({ beats: src }));
    const silent = findings.filter((f) => f.code === "LESSON_SILENT_TEST");
    expect(silent).toHaveLength(1);
    expect(silent[0]!.severity).toBe("error");
    expect(silent[0]!.line).toBe(6);
  });

  it("accepts [AI-DEMO] as a visual for the silent test", () => {
    const src = `.LESSON Demo\n\nPRESENTER\nwatch this\n[AI-DEMO clip1]\n`;
    const { findings } = lintLesson(lesson({ beats: src }));
    expect(findings.filter((f) => f.code === "LESSON_SILENT_TEST")).toEqual([]);
  });

  it("warns on runtime outside 6–10 min (estimate and declared)", () => {
    const short = lintLesson(lesson({})); // ~12 s of speech
    expect(
      short.findings.filter((f) => f.code === "LESSON_DURATION_RANGE"),
    ).toHaveLength(1);

    // Declared BEAT timeline ending at 6:00 + ~4s tail → in range.
    const inRange = `.LESSON Hook\n\nPRESENTER\n${"word ".repeat(10)}\n[SCREEN text "a"]\n[BEAT 0:00]\n\n.LESSON Why\n\nPRESENTER\n${"word ".repeat(10)}\n[SCREEN text "b"]\n[BEAT 6:00]\n`;
    const ok = lintLesson(lesson({ beats: inRange }));
    expect(ok.findings.filter((f) => f.code === "LESSON_DURATION_RANGE")).toEqual([]);

    const over = `.LESSON Hook\n\nPRESENTER\n${"word ".repeat(10)}\n[SCREEN text "a"]\n[BEAT 0:00]\n\n.LESSON Why\n\nPRESENTER\n${"word ".repeat(10)}\n[SCREEN text "b"]\n[BEAT 11:00]\n`;
    const tooLong = lintLesson(lesson({ beats: over }));
    expect(
      tooLong.findings.filter((f) => f.code === "LESSON_DURATION_RANGE"),
    ).toHaveLength(1);
  });

  it("warns on out-of-order, missing and unknown beats", () => {
    const disordered = `.LESSON Concept\n\nPRESENTER\na\n[SCREEN text "x"]\n\n.LESSON Hook\n\nPRESENTER\nb\n[SCREEN text "y"]\n`;
    const { findings } = lintLesson(lesson({ beats: disordered }));
    const order = findings.filter((f) => f.code === "LESSON_TEMPLATE_ORDER");
    expect(order.some((f) => f.message.includes("out of template order"))).toBe(true);
    expect(order.some((f) => f.message.includes("missing"))).toBe(true);

    const unknown = `.LESSON Interlude\n\nPRESENTER\na\n[SCREEN text "x"]\n`;
    const { findings: f2 } = lintLesson(lesson({ beats: unknown }));
    expect(
      f2.some((f) => f.code === "LESSON_TEMPLATE_ORDER" && f.message.includes("Interlude")),
    ).toBe(true);
  });

  it("produces a clean report for the shipped demo lesson", () => {
    const text = readFileSync(
      new URL("../../../testdata/lesson-demo.fountain", import.meta.url),
      "utf8",
    );
    const { findings } = lintLesson(text);
    expect(findings).toEqual([]);
  });
});

describe("timing helpers", () => {
  it("parses mm:ss and h:mm:ss beat times", () => {
    expect(parseBeatTime("0:20")).toBe(20);
    expect(parseBeatTime("6:00")).toBe(360);
    expect(parseBeatTime("1:30:00")).toBe(5400);
  });

  it("last [BEAT] directive wins; estimate fills the last beat", () => {
    const src = `.LESSON Hook\n\nPRESENTER\n${"word ".repeat(15)}\n[SCREEN text "a"]\n[BEAT 0:00]\n[BEAT 0:10]\n`;
    const { doc } = parseLesson(lesson({ beats: src }));
    expect(beatStart(doc.beats[0]!)).toBe(10);
    // single beat: total = 10 + 6s estimate
    expect(estimateDurationSec(doc)).toBeCloseTo(16, 5);
  });
});

// R-2: lesson weight check (low-bandwidth budget).
describe("R-2 weight check", () => {
  it("estimates payload weight from duration at the 480p bitrate", () => {
    const { doc } = parseLesson(lesson());
    expect(estimateLessonWeightMb(doc)).toBeCloseTo(
      (estimateDurationSec(doc) * LOW_BW_BITRATE_KBPS) / 8 / 1024,
    );
  });
  it("flags a lesson over the low-bandwidth budget, not a normal one", () => {
    const { doc: ok } = parseLesson(lesson());
    expect(checkLesson(ok).some((f) => f.code === "LESSON_WEIGHT_HEAVY")).toBe(false);
    // ~2100 words ≈ 14min of speech → ~107 MB at 1000 kbps, over the budget.
    const heavy = lesson({
      beats: `.LESSON Hook\n\nPRESENTER\n${"word ".repeat(2100)}\n[SCREEN text "a"]\n`,
    });
    const { doc } = parseLesson(heavy);
    expect(estimateDurationSec(doc)).toBeGreaterThan(
      (LOW_BW_LIMIT_MB * 1024 * 8) / LOW_BW_BITRATE_KBPS,
    );
    expect(checkLesson(doc).some((f) => f.code === "LESSON_WEIGHT_HEAVY")).toBe(true);
  });
});

describe("runtime message", () => {
  it("writes minutes and seconds as a clock would", async () => {
    const { lintLesson } = await import("../src/index");
    const says = (n: number) => Array.from({ length: n }, () => "word").join(" ");
    const msg = (words: number) => lintLesson(`Title: T\nObjective: O\n\n.LESSON Hook\n\nPRESENTER\n[SCREEN text "x"]\n${says(words)}\n`).findings.find((f) => f.code === "LESSON_DURATION_RANGE")?.message;
    expect(msg(137)).toContain("~0m55s"); // 54.8 s: it used to read "1m55s"
    expect(msg(150)).toContain("~1m00s");
    expect(msg(149)).toContain("~1m00s"); // 59.6 s rounds to a full minute, not "0m60s"
    expect(msg(1600)).toContain("~10m40s");
  });
});
