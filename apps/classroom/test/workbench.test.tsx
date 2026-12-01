import { describe, expect, it } from "vitest";
import { bezierY, fromSlider, toSlider } from "../src/Workbench";

describe("workbench maths shared with the server", () => {
  it("bezierY follows the CSS cubic-bezier definition", () => {
    expect(bezierY(0, 0.3, 0.1, 0.7, 0.9)).toBeCloseTo(0, 3);
    expect(bezierY(1, 0.3, 0.1, 0.7, 0.9)).toBeCloseTo(1, 3);
    expect(bezierY(0.5, 0, 0, 1, 1)).toBeCloseTo(0.5, 3); // linear
    expect(bezierY(0.5, 0.42, 0, 1, 1)).toBeLessThan(0.4); // ease-in lags
    expect(bezierY(0.5, 0, 0, 0.58, 1)).toBeGreaterThan(0.6); // ease-out leads
  });

  it("the pitch slider moves by octaves, and maps back to where it came from", () => {
    const hz = { id: "hz", label: "Frequency", min: 100, max: 8000, step: 1, start: 1000, scale: "log" as const };
    expect(fromSlider(hz, 0)).toBe(100);
    expect(fromSlider(hz, 1000)).toBe(8000);
    // equal slider steps are equal ratios
    const a = fromSlider(hz, 200), b = fromSlider(hz, 400), c = fromSlider(hz, 600);
    expect(b / a).toBeCloseTo(c / b, 1);
    for (const v of [100, 440, 1000, 5000, 8000]) expect(Math.abs(fromSlider(hz, toSlider(hz, v)) - v) / v).toBeLessThan(0.01);
    const lin = { id: "h", label: "Hue", min: 0, max: 359, step: 1, start: 180 };
    expect(fromSlider(lin, 42)).toBe(42);
    expect(toSlider(lin, 42)).toBe(42);
  });
});
