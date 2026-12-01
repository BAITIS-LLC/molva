import { describe, expect, it } from "vitest";
import { defaultCornerClearsCaptions, overlapWarnings, parsePresenterArgs, presetPlacement, safeAreas, snapRect } from "../src/placement";
import { lintLesson } from "../src/index";

describe("presenter placement", () => {
  it("keeps full, corner and off", () => {
    expect(parsePresenterArgs("corner")?.layout).toBe("corner");
    expect(parsePresenterArgs("full")?.rect?.w).toBeGreaterThan(30);
    expect(parsePresenterArgs("off")?.rect).toBeNull();
  });

  it("reads a numeric rect and clamps it inside the frame", () => {
    const p = parsePresenterArgs("x=75 y=49 w=20 h=34 crop=chest");
    expect(p).toEqual({ layout: "custom", rect: { x: 75, y: 49, w: 20, h: 34 }, crop: "chest" });
    expect(parsePresenterArgs("x=90 y=90 w=40 h=40")?.rect).toEqual({ x: 60, y: 60, w: 40, h: 40 });
  });

  it("warns when the presenter covers captions, and the default corner does not", () => {
    expect(defaultCornerClearsCaptions()).toBe(true);
    const low = presetPlacement("corner")!;
    low.rect = { x: 70, y: 80, w: 24, h: 18 };
    expect(overlapWarnings(low, 2)).toContain("presenter overlaps captions");
  });

  it("snaps a drag to the caption band", () => {
    const zones = [safeAreas(2).captions];
    const snapped = snapRect({ x: 8.4, y: 70, w: 20, h: 16 }, zones, 1.5);
    expect(snapped.x).toBe(8);
  });

  it("accepts the extended directive in a lesson script", () => {
    const src = [
      "Title: T",
      "Objective: One goal",
      "Lang: ru",
      "",
      ".LESSON Hook",
      "PRESENTER",
      "hello there friend",
      "[SCREEN text \"sky\"]",
      "[SCREEN presenter x=10 y=10 w=18 h=24]",
    ].join("\n");
    const { findings } = lintLesson(src);
    expect(findings.some((f) => f.message.includes("expects full|corner|off"))).toBe(false);
  });
});
