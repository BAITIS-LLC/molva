/** V-2 component contract tests — renderToString (no browser needed). */
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { GameButton, XPBar, QuestPath, CollectibleCard, HeroStats } from "../src/game";
import { HeroPortrait } from "../src/heroart";
import { Icon } from "../src/icons";

const clean = (h: string) => h.replace(/<!--.*?-->/g, "");

describe("V-2 game components", () => {
  it("GameButton: variants map to classes; disabled shows the reason line; label text only", () => {
    for (const v of ["primary", "reward", "hero", "quiet"] as const)
      expect(renderToString(<GameButton variant={v}>Go</GameButton>)).toContain(`gb-${v}`);
    const d = renderToString(<GameButton disabled reason="Finish lesson 3 first">Locked</GameButton>);
    expect(d).toContain("Finish lesson 3 first");
    expect(d).toContain("disabled");
    expect(d).not.toMatch(/[✅⚔️🐣]/u);
  });

  it("XPBar: Russian grouping, kite diamond level, next-unlock line, progressbar semantics", () => {
    const h = clean(renderToString(<XPBar level={7} xp={1250} target={2000} next="Уровень 8 открывает новый наряд" />));
    expect(h).toContain(`${(1250).toLocaleString("ru-RU")} / ${(2000).toLocaleString("ru-RU")} опыта`);
    expect(h).toContain("Уровень 8 открывает новый наряд");
    expect(h).toContain("role=\"progressbar\"");
    expect(h).toContain(">7<");
    const leveled = clean(renderToString(<XPBar level={8} xp={2000} target={3200} leveledUp />));
    expect(leveled).toContain("leveled");
  });

  it("QuestPath: node states, 'You are here', locked reason hook, larger boss", () => {
    const h = clean(renderToString(<QuestPath arcs={[{ id: "a", title: "The Mud Fort", story: "Fractions hold the walls.", nodes: [
      { id: "1", title: "Gate of Halves", state: "done" },
      { id: "2", title: "Stair of Ratios", state: "current" },
      { id: "3", title: "Tower of Tenths", state: "locked", reason: "Pass check 2 first" },
      { id: "x", title: "Fort Exam", state: "boss" },
    ]}]} onLocked={(n) => n.reason} />));
    for (const c of ["qpath-done", "qpath-current", "qpath-locked", "qpath-boss"]) expect(h).toContain(c);
    expect(h).toContain("Вы здесь");
    expect(h).toContain("Pass check 2 first");   // in aria-label — the string is never the only cue
    expect(h).toContain("Этап 1 · The Mud Fort");
    expect(h).toContain("Fractions hold the walls.");
    // muse #133 🟠: keyboard targets — every node focusable, locked ones aria-disabled
    expect((h.match(/tabindex="0"/g) ?? []).length).toBe(4);
    // map + narrow-screen list (V-3) each mark the one locked node
    expect((h.match(/aria-disabled="true"/g) ?? []).length).toBe(2);
    expect((h.match(/class="qpath-libtn"/g) ?? []).length).toBe(4);
  });

  it("CollectibleCard: rarity word+frame, AI tag only on model art, glow once", () => {
    const h = clean(renderToString(<CollectibleCard title="Photosynthesis" idea="Plants turn sunlight into food." rarity="rare" aiPicture rewardGlow />));
    expect(h).toContain("rare");
    expect(h).toContain("rarity-rare");
    expect(h).toContain("Изображение создано ИИ");
    expect(h).toContain("glow");
    const noAi = clean(renderToString(<CollectibleCard title="Zero" idea="A placeholder that changed counting." rarity="legendary" />));
    expect(noAi).not.toContain("Изображение создано ИИ");
    expect(noAi).toContain("rarity-legendary");
  });

  it("HeroStats: night-sky panel, 5 stats with weekly reasons, no negative framing", () => {
    const h = clean(renderToString(<HeroStats alias="Asha" level={7} stats={[
      { name: "Focus", icon: "eye", value: 12, reason: "+2 · finished 3 lessons" },
      { name: "Speed", icon: "bolt", value: 8 },
      { name: "Grit", icon: "flame", value: 15 },
      { name: "Accuracy", icon: "star", value: 10 },
      { name: "Creativity", icon: "compass", value: 6 },
    ]} />));
    expect(h).toContain("hstats");
    for (const n of ["Focus", "Speed", "Grit", "Accuracy", "Creativity"]) expect(h).toContain(n);
    expect(h).toContain("+2 · finished 3 lessons");
    expect(h).toContain("Уровень 7");
    expect(h).not.toMatch(/low|behind|vs\.|rank/i);
  });

  it("Icon: named svg glyphs only, no emoji in the set", () => {
    const h = renderToString(<Icon name="swords" />);
    expect(h).toContain("<svg");
    expect(h).not.toMatch(/[✅⚔️🐣🥚👑🚪🎙️]/u);
  });

  it("HeroPortrait: maps HeroLook to distinct original SVG — no img, no external refs", () => {
    const base = { body: "slim", hair: "braid", color: "amber", outfit: "tunic", expression: "happy",
      params: { irisScale: 1.1, lipScale: 1, browTilt: 0, skinTone: 0.35 } };
    const a = renderToString(<HeroPortrait look={base} size={120} label="Hero" />);
    expect(a).toContain("data-hero-portrait");
    expect(a).toContain('aria-label="Hero"');
    expect(a).toContain('data-expression="happy"');
    expect(a).toContain('data-hair="braid"');
    expect(a).not.toContain("<img");
    expect(a).not.toMatch(/http|url\((?!#)|<image/i); // local #clip refs only
    // expression changes the mouth path
    const b = renderToString(<HeroPortrait look={{ ...base, expression: "angry" }} />);
    expect(b).toContain('data-expression="angry"');
    expect(b).not.toBe(a);
    // skinTone changes the skin fill
    const dark = renderToString(<HeroPortrait look={{ ...base, params: { ...base.params, skinTone: 0.95 } }} />);
    const light = renderToString(<HeroPortrait look={{ ...base, params: { ...base.params, skinTone: 0.05 } }} />);
    expect(dark).not.toBe(light);
    // item renders
    const pin = renderToString(<HeroPortrait look={{ ...base, item: "mastermind_pin" }} />);
    expect(pin).not.toBe(a);
  });
  it("QuestPath (V-3): open state, notes, localized arc/locked labels, list for narrow screens", () => {
    const h = clean(renderToString(<QuestPath arcLabel={(i) => `Chapter ${i}`} lockedLabel={(r) => `Closed — ${r}`}
      arcs={[{ id: "a", title: "Mud Fort", nodes: [
        { id: "1", title: "Halves", state: "open", note: "Start here" },
        { id: "2", title: "Fort check", state: "open", icon: "eye" },
        { id: "3", title: "Tenths", state: "locked", reason: "Fort check" },
      ]}]} />));
    expect(h).toContain("qpath-open");
    expect(h).toContain("Chapter 1 · Mud Fort");
    expect(h).toContain("Closed — Fort check");
    expect(h).toContain("Start here");
    expect(h).toContain("qpath-list");
    expect(h).not.toContain("Arc 1");
  });
});
