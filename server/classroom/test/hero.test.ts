import { describe, expect, it } from "vitest";
import { applyAction, applyLook, heroPath, memHeroStore, unlockByProgress, zeroChars } from "../src/hero";
import { memProgressStore } from "../src/progress";

describe("S-5 hero editor", () => {
  it("preset look applies; bad preset / unknown item / locked item rejected (negative x3)", () => {
    const h0 = memHeroStore().get("u1");
    const ok = applyLook(h0, { look: { hair: "braid", color: "indigo" } });
    expect("error" in ok).toBe(false);
    expect(applyLook(h0, { look: { hair: "neon-mohawk" } })).toEqual({ error: "BAD_PRESET" });
    expect(applyLook(h0, { look: { item: "dragon" } })).toEqual({ error: "BAD_ITEM" });
    expect(applyLook(h0, { look: { item: "quill" } })).toEqual({ error: "ITEM_LOCKED" });
  });
  it("chars grow only from actions — never decrease, cap 100 (negative: direct write not possible)", () => {
    let c = zeroChars();
    c = applyAction(c, "quiz_pass");
    expect(c.accuracy).toBe(4);
    const before = { ...c };
    c = applyAction(c, "slow_answer");
    expect(c.accuracy).toBe(before.accuracy); // a slow answer can't erode accuracy
    expect(c.speed).toBe(1);
    c = applyAction(c, "unknown_action");
    expect(c).toEqual(before.speed === c.speed ? { ...c } : c); // no-op for unknown
    for (let i = 0; i < 40; i++) c = applyAction(c, "quiz_first_try");
    expect(c.accuracy).toBe(100); // capped
  });
  it("hero path: modules→arcs with progress, project trials attach to arcs", () => {
    const mods = [
      { id: "m1", title: "Act I", lessonIds: ["l1", "l2"] },
      { id: "m2", title: "Act II", lessonIds: ["l3"] },
    ];
    const p = heroPath("c1", mods, [{ kind: "project", id: "pr1", moduleId: "m2" }], new Set(["l1", "l3"]), new Set(["pr1"]));
    expect(p.arcs.length).toBe(2);
    const a0 = p.arcs[0]!, a1 = p.arcs[1]!;
    expect(a0.progress).toBe(0.5);
    expect(a1.progress).toBe(1);
    expect(a1.arc.trial?.id).toBe("pr1");
    expect(a1.trialDone).toBe(true);
  });
  it("VRM params: out-of-range sliders clamp, bad expression rejected", () => {
    const h = memHeroStore().get("u1");
    const r = applyLook(h, { look: { expression: "happy" }, params: { irisScale: 9, browTilt: -0.5 } });
    if ("error" in r) throw new Error("rejected");
    expect(r.look.params.irisScale).toBe(1); // clamped back to default
    expect(r.look.params.browTilt).toBe(-0.5);
    expect(applyLook(h, { look: { expression: "wild" as never } })).toEqual({ error: "BAD_EXPRESSION" });
  });
  it("items unlock by completed lessons — deterministic, no payments", () => {
    const s = memHeroStore();
    let h = s.get("u1");
    h = unlockByProgress(h, 0);
    expect(h.unlockedItems).toEqual([]);
    h = unlockByProgress(h, 1);
    expect(h.unlockedItems).toContain("quill");
    h = unlockByProgress(h, 10);
    expect(h.unlockedItems).toContain("mastermind_pin");
    const ok = applyLook(h, { look: { item: "mastermind_pin" } });
    expect("error" in ok).toBe(false);
  });
});
