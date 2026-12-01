import { describe, expect, it, beforeEach } from "vitest";
import { renderToString } from "react-dom/server";
import { I18nProvider } from "@saitory/i18n/react";
import { isSfxMuted, setSfxMuted, toggleSfxMute, playSfx, resetSfxContextForTest } from "../src/sfx";
import { comboMultiplierFor, VictoryModal } from "../src/VictoryModal";
import { computeExplorableOutput, MomentMechanicView } from "../src/MomentMechanics";

const wrap = (node: React.ReactNode) =>
  renderToString(<I18nProvider locale="en">{node}</I18nProvider>).replace(/<!--.*?-->/g, "");

describe("Proposal #1 — Interactive Moment Mechanics UI & math", () => {
  it("renders matching, order, cloze, and explorable mechanics + adaptive scaffolding hint", () => {
    const matchHtml = wrap(
      <MomentMechanicView
        mechanic={{ type: "matching", left: ["1/2", "3/4"], right: ["0.75", "0.5"], hint: "Convert to decimals" }}
        onSubmit={() => {}}
        showHint
      />,
    );
    expect(matchHtml).toContain("mechanic-matching");
    expect(matchHtml).toContain("Convert to decimals");
    expect(matchHtml).toContain("Check answer");

    const orderHtml = wrap(
      <MomentMechanicView
        mechanic={{ type: "order", items: ["Step 2", "Step 1"] }}
        onSubmit={() => {}}
      />,
    );
    expect(orderHtml).toContain("mechanic-order");
    expect(orderHtml).toContain("Step 2");

    const clozeHtml = wrap(
      <MomentMechanicView
        mechanic={{ type: "cloze", template: "1/2 + [___] = [___]", tokens: ["1/4", "3/4"], blankCount: 2 }}
        onSubmit={() => {}}
      />,
    );
    expect(clozeHtml).toContain("mechanic-cloze");
    expect(clozeHtml).toContain("cloze-slot-0");
    expect(clozeHtml).toContain("cloze-token-0");

    const expHtml = wrap(
      <MomentMechanicView
        mechanic={{
          type: "explorable",
          paramLabel: "Sunlight",
          outputLabel: "Photosynthesis rate",
          unit: "%",
          min: 0,
          max: 100,
          step: 5,
          initial: 50,
          target: 50,
          tolerance: 5,
          curve: "resonance",
        }}
        onSubmit={() => {}}
      />,
    );
    expect(expHtml).toContain("mechanic-explorable");
    expect(expHtml).toContain("explorable-slider");
    expect(expHtml).toContain("Target reached");
  });

  it("computeExplorableOutput handles linear, saturation, and resonance curves", () => {
    const base = {
      type: "explorable" as const,
      paramLabel: "X",
      outputLabel: "Y",
      min: 0,
      max: 100,
      step: 5,
      initial: 0,
      target: 50,
    };
    expect(computeExplorableOutput({ ...base, curve: "linear" }, 50)).toBe(50);
    expect(computeExplorableOutput({ ...base, curve: "saturation" }, 100)).toBe(100);
    expect(computeExplorableOutput({ ...base, curve: "resonance" }, 50)).toBe(100);
    expect(computeExplorableOutput({ ...base, curve: "resonance" }, 0)).toBeLessThan(50);
  });
});

describe("Proposal #2 — Web Audio SFX, Combo Multiplier & VictoryModal", () => {
  beforeEach(() => {
    setSfxMuted(false);
    resetSfxContextForTest();
  });

  it("persists mute toggle and gracefully no-ops when AudioContext is absent", () => {
    expect(isSfxMuted()).toBe(false);
    expect(toggleSfxMute()).toBe(true);
    expect(isSfxMuted()).toBe(true);
    expect(playSfx("correct")).toBe(false);
    setSfxMuted(false);
    const prev = (globalThis as any).AudioContext;
    delete (globalThis as any).AudioContext;
    resetSfxContextForTest();
    expect(playSfx("correct")).toBe(false);
    (globalThis as any).AudioContext = prev;
  });

  it("schedules Web Audio oscillators when AudioContext is available and not muted", () => {
    const started: number[] = [];
    class FakeAudioContext {
      currentTime = 0;
      state = "running";
      destination = {};
      createOscillator() {
        return {
          type: "triangle",
          frequency: { value: 0, setValueAtTime: (f: number) => started.push(f) },
          connect: () => {},
          start: () => {},
          stop: () => {},
        };
      }
      createGain() {
        return {
          gain: {
            setValueAtTime: () => {},
            linearRampToValueAtTime: () => {},
            exponentialRampToValueAtTime: () => {},
          },
          connect: () => {},
        };
      }
    }
    const prev = (globalThis as any).AudioContext;
    (globalThis as any).AudioContext = FakeAudioContext;
    resetSfxContextForTest();
    try {
      expect(playSfx("correct")).toBe(true);
      expect(playSfx("combo", { combo: 3 })).toBe(true);
      expect(playSfx("critical")).toBe(true);
      expect(playSfx("loot")).toBe(true);
      expect(playSfx("victory")).toBe(true);
      expect(playSfx("wrong")).toBe(true);
      expect(started.length).toBeGreaterThan(10);
      setSfxMuted(true);
      const countBeforeMute = started.length;
      expect(playSfx("correct")).toBe(false);
      expect(started.length).toBe(countBeforeMute);
    } finally {
      (globalThis as any).AudioContext = prev;
      resetSfxContextForTest();
      setSfxMuted(false);
    }
  });

  it("computes combo multipliers and renders VictoryModal with XP, combo badge, and actions", () => {
    expect(comboMultiplierFor(0)).toBe(1);
    expect(comboMultiplierFor(1)).toBe(1);
    expect(comboMultiplierFor(2)).toBe(1.5);
    expect(comboMultiplierFor(3)).toBe(2);
    expect(comboMultiplierFor(5)).toBe(3);

    const closed = wrap(<VictoryModal open={false} lessonTitle="Fractions" xpEarned={35} maxCombo={3} onClose={() => {}} />);
    expect(closed).toBe("");

    const openHtml = wrap(
      <VictoryModal
        open
        lessonTitle="Fractions at the market"
        xpEarned={45}
        maxCombo={3}
        quizScore={0.9}
        level={4}
        into={60}
        toNext={100}
        nextLessonTitle="Decimals and rupees"
        onNextLesson={() => {}}
        onOpenRaid={() => {}}
        onOpenHeroMap={() => {}}
        onClose={() => {}}
      />,
    );
    expect(openHtml).toContain("victory-modal");
    expect(openHtml).toContain("Fractions at the market");
    expect(openHtml).toContain("+45 XP");
    expect(openHtml).toContain("Combo x2");
    expect(openHtml).toContain("90%");
    expect(openHtml).toContain("Decimals and rupees");
  });
});
