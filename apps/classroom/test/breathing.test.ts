import { describe, expect, it } from "vitest";
import { breathAt, CYCLE_SEC, DEFAULT_CYCLES, PHASE_DUR, totalSec } from "../src/breathing";

describe("IN-5 breathing pause — phase resolver", () => {
  it("walks inhale → hold → exhale in order and finishes after N cycles", () => {
    expect(breathAt(0).phase).toBe("inhale");
    expect(breathAt(PHASE_DUR.inhale * 1000 + 1).phase).toBe("hold");
    expect(breathAt((PHASE_DUR.inhale + PHASE_DUR.hold) * 1000 + 1).phase).toBe("exhale");
    // cycle 2 starts again at inhale
    expect(breathAt(CYCLE_SEC * 1000 + 1).phase).toBe("inhale");
    expect(breathAt(CYCLE_SEC * 1000 + 1).cycle).toBe(2);
    // after all cycles — done
    expect(breathAt(totalSec() * 1000 + 1).done).toBe(true);
    expect(breathAt(totalSec() * 1000 - 1).done).toBe(false);
    expect(breathAt(totalSec() * 1000 + 1).cycle).toBe(DEFAULT_CYCLES);
  });

  it("scale rises on inhale, stays on hold, falls on exhale; secLeft counts down", () => {
    expect(breathAt(0).scale).toBeCloseTo(0.55, 2);
    expect(breathAt(PHASE_DUR.inhale * 1000 - 1).scale).toBeCloseTo(1, 1);
    const hold = breathAt(PHASE_DUR.inhale * 1000 + 500);
    expect(hold.scale).toBe(1);
    const ex = breathAt((PHASE_DUR.inhale + PHASE_DUR.hold + PHASE_DUR.exhale - 1) * 1000);
    expect(ex.scale).toBeLessThan(1);
    expect(breathAt(0).secLeft).toBe(PHASE_DUR.inhale);
    expect(breathAt(3000).secLeft).toBe(1);
  });
});
