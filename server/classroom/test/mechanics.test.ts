import { describe, expect, it } from "vitest";
import { applyInput, mechStats, mechanicsVariant, startRun, type LessonMark, type MechanicsRun } from "../src/rpg";

const marks: LessonMark[] = [
  { id: "r1", atSec: 10, kind: "rhythm" },
  { id: "k1", atSec: 20, kind: "keyword", keyword: "gravity" },
  { id: "c1", atSec: 30, kind: "clicker", tapsRequired: 3 },
];

describe("S-6 lesson mechanics", () => {
  it("rhythm: tap inside tolerance hits with delta; outside misses", () => {
    let run = startRun("u", "l1", marks);
    run = applyInput(run, marks[0]!, { tapAtSec: 10.8 }, 10.8) as MechanicsRun;
    expect(run.results["r1"]!.hit).toBe(true);
    expect(run.results["r1"]!.deltaMs).toBe(800);
    run = startRun("u", "l1", marks);
    run = applyInput(run, marks[0]!, { tapAtSec: 13 }, 13) as MechanicsRun; // 3s late > 1.5s window
    expect(run.results["r1"]!.hit).toBe(false);
  });
  it("keyword: exact word inside window hits; wrong/late misses", () => {
    let run = startRun("u", "l1", marks);
    run = applyInput(run, marks[1]!, { text: "Gravity" }, 22) as MechanicsRun;
    expect(run.results["k1"]!.hit).toBe(true);
    run = startRun("u", "l1", marks);
    run = applyInput(run, marks[1]!, { text: "mass" }, 22) as MechanicsRun;
    expect(run.results["k1"]!.hit).toBe(false);
  });
  it("accessibility mode removes the deadline — late keyword still hits", () => {
    const run = startRun("u", "l1", marks);
    const r = applyInput(run, marks[1]!, { text: "gravity" }, 40, { accessibility: true }) as MechanicsRun;
    expect(r.results["k1"]!.hit).toBe(true);
    const late = applyInput(startRun("u", "l1", marks), marks[1]!, { text: "gravity" }, 40) as MechanicsRun;
    expect(late.results["k1"]!.hit).toBe(false); // without the mode, timer applies
  });
  it("clicker: needs tapsRequired taps inside the window to hit", () => {
    let run = startRun("u", "l1", marks);
    run = applyInput(run, marks[2]!, { tapAtSec: 30 }, 30) as MechanicsRun;
    expect(run.results["c1"]!.done).toBe(false);
    run = applyInput(run, marks[2]!, { tapAtSec: 30.5 }, 30.5) as MechanicsRun;
    run = applyInput(run, marks[2]!, { tapAtSec: 31 }, 31) as MechanicsRun;
    expect(run.results["c1"]!.hit).toBe(true);
  });
  it("A/B: variant deterministic per (user,lesson); control arm records nothing", () => {
    expect(mechanicsVariant("u", "l1")).toBe(mechanicsVariant("u", "l1"));
    const ctl = startRun("u", "l-other", marks);
    ctl.variant = "control";
    const r = applyInput(ctl, marks[0]!, { tapAtSec: 10 }, 10) as MechanicsRun;
    expect(r.results["r1"]!.done).toBe(false);
  });
  it("already-done marks reject further input; stats are per-run local", () => {
    let run = startRun("u", "l1", marks);
    run = applyInput(run, marks[0]!, { tapAtSec: 10 }, 10) as MechanicsRun;
    const again = applyInput(run, marks[0]!, { tapAtSec: 10.5 }, 10.5);
    expect(again).toEqual({ error: "ALREADY_DONE" });
    const st = mechStats(run);
    expect(st.marks).toBe(1);
    expect(st.accuracy).toBe(1);
    expect(st.avgAbsDeltaMs).toBe(0);
  });
});
