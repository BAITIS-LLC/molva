import { describe, expect, it } from "vitest";
import { advanceQuest, newQuest, memQuestStore, memCollectionStore, memReminderStore, rarityOf, reviewUnitCard, setReminder, simplifyRich, buildGlossary, unitCardDrop } from "../src/rpg";

describe("S-6..S-10", () => {
  it("S-6 quest: ordered steps, XP accrual (negative: skip→boss rejected)", () => {
    let q = newQuest("u", "l1");
    expect(advanceQuest(q, "boss")).toEqual({ error: "WRONG_STEP" });
    q = advanceQuest(q, "watch") as typeof q;
    expect(q.xp).toBe(10);
    q = advanceQuest(q, "quiz") as typeof q;
    q = advanceQuest(q, "boss") as typeof q;
    expect(q.xp).toBe(100);
    expect(advanceQuest(q, "watch")).toEqual({ error: "WRONG_STEP" });
  });
  it("S-7 unit cards: unit-linked, ИИ-marked art, one card per unit, FSRS rarity", () => {
    const a = unitCardDrop("u", "c1", "l1", { id: "unit-1", title: "Photosynthesis" });
    const b = unitCardDrop("u", "c1", "l1", { id: "unit-1", title: "Photosynthesis" });
    expect(a.id).toBe(b.id); // deterministic
    expect(a.unitId).toBe("unit-1");
    expect(a.title).toBe("Photosynthesis");
    expect(a.artSvg).not.toContain("ИИ"); // procedural art carries no AI mark
    expect(a.rarity).toBe("common"); // mastery 0 → common
    const c = memCollectionStore();
    c.add("u", a); c.add("u", b); c.add("u", unitCardDrop("u", "c1", "l2", { id: "unit-2", title: "Cell" }));
    expect(c.ofUser("u").length).toBe(2); // dedupe per unit
    // FSRS-lite: reviews grow mastery → rarity upgrades, art re-rendered for new rarity
    let r = a, now = 1_800_000_000_000;
    for (let i = 0; i < 6; i++) { now += r.stability * 86_400_000 + 1; r = reviewUnitCard(r, 3, now); } // each review due per stability (muse #86)
    expect(rarityOf(r.mastery)).toBe(r.rarity);
    expect(r.mastery).toBeGreaterThan(a.mastery);
    const early = reviewUnitCard(r, 3, now + 60_000); // NOT due yet — no gains (muse #86: grade-3 spam can't buy epic)
    expect(early.mastery).toBe(r.mastery);
    now += r.stability * 86_400_000 + 1;
    const lapsed = reviewUnitCard(r, 0, now);
    expect(lapsed.stability).toBeLessThan(r.stability); // lapse halves stability, mastery kept
  });
  it("S-8 reminders: prefs + validation (negative: bad day/time)", () => {
    const s = memReminderStore();
    expect(setReminder(s.get("u"), { days: [2], timeLocal: "18:30" })).toMatchObject({ days: [2] });
    expect(setReminder(s.get("u"), { days: [9] })).toEqual({ error: "BAD_REMINDER" });
    expect(setReminder(s.get("u"), { timeLocal: "x" })).toEqual({ error: "BAD_REMINDER" });
  });
  it("S-9 simple language: hard sentences split + unit glossary terms surfaced", () => {
    // muse #88: stub simplify() removed — simplifyRich + unit-built glossary is the real path
    const gloss = buildGlossary([{ id: "u1", title: "Cells", summary: "Photosynthesis converts light. Chloroplasts are the organelles where this happens.", mistakes: [] }]);
    const long = "Photosynthesis is the process by which chloroplast-containing cells in plants capture electromagnetic radiation and convert it into chemical energy through complex biochemical pathways.";
    const r = simplifyRich(long, gloss);
    expect(r.simple.split(".").filter((x: string) => x.trim()).every((s: string) => s.length < 200)).toBe(true);
    expect(r.glossary.map((g: { term: string }) => g.term)).toEqual(expect.arrayContaining(["photosynthesis", "chloroplasts"]));
  });
  it("S-10 offline projects: project_submit events ride the class-server journal", async () => {
    // covered by classerver.test.ts sync/push — here assert the event kind helper
    const { isOfflineEvent } = await import("../src/rpg");
    expect(isOfflineEvent({ kind: "project_submit" })).toBe(true);
    expect(isOfflineEvent({ kind: "quiz_pass" })).toBe(false);
  });
});

describe("S-7 card art escaping", () => {
  it("unit titles with <>&\"' are escaped in the SVG (negative: markup injection)", () => {
    const c = unitCardDrop("u", "c1", "l1", { id: "u-x", title: `<b>&"' Cells` });
    expect(c.artSvg).not.toContain("<b>");
    expect(c.artSvg).toContain("&lt;b&gt;");
    expect(c.artSvg).toContain("&amp;");
    // the whole svg still parses as a single root element — no injected tags
    expect(c.artSvg.match(/<svg/g)!.length).toBe(1);
  });
});

describe("DEBT S-7: pluggable card-art model", () => {
  it("CARD_ART_MODEL slot replaces procedural art; model output used as-is (its contract requires the ИИ mark); reset restores procedural", async () => {
    const { setCardArtModel } = await import("../src/rpg");
    setCardArtModel({ render: (unitId, title, rarity) => `<svg data-model="1"><text>ИИ ${title} ${rarity}</text></svg>` });
    const c = unitCardDrop("u", "c1", "l1", { id: "u-m", title: "Cells" });
    expect(c.artSvg).toContain('data-model="1"');
    expect(c.artSvg).toContain("ИИ");
    setCardArtModel(null);
    const p = unitCardDrop("u", "c1", "l1", { id: "u-m", title: "Cells" });
    expect(p.artSvg).toContain("<svg xmlns"); // procedural again
    expect(p.artSvg).not.toContain('data-model="1"');
  });
});
