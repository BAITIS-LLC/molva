import { describe, expect, it } from "vitest";
import { buildGlossary, readability, simplifyRich, syllables } from "../src/rpg";

describe("S-9 readability + unit glossary", () => {
  it("readability: long dense sentences flagged hard for grade 6-7", () => {
    const r = readability("The cat sat. " + "Photosynthesis is the process by which chloroplast-containing cells in plants capture electromagnetic radiation and convert it into chemical energy through complex biochemical pathways. ".repeat(1));
    expect(r.cleanShare).toBeLessThan(1);
    expect(r.hard.length).toBe(1);
    expect(r.hard[0]!.reasons).toContain("long_sentence");
    expect(r.hard[0]!.reasons).toContain("dense_vocabulary");
  });
  it("syllable heuristic sane: cat=1, photosynthesis=4+, Devanagari counted not 1", () => {
    expect(syllables("cat")).toBe(1);
    expect(syllables("photosynthesis")).toBeGreaterThanOrEqual(4);
    expect(syllables("प्रकाशसंश्लेषण")).toBeGreaterThanOrEqual(4); // muse #88 🟡: HI gets real counts
  });
  it("passive heuristic: aux+adverb+participle; bare \"is often\" is NOT passive (muse #88 🟡)", () => {
    expect(readability("The energy is often transferred.").sentences[0]!.reasons).toContain("passive_voice");
    expect(readability("He is often late.").sentences[0]!.reasons).not.toContain("passive_voice");
  });
  it("glossary comes FROM UNITS — technical terms + hi translation when known", () => {
    const g = buildGlossary([
      { id: "u1", title: "Photosynthesis", summary: "Photosynthesis converts light into chemical energy. Chloroplasts are the organelles where this happens.", mistakes: ["chloroplast"] },
    ]);
    const terms = g.map((x) => x.term);
    expect(terms).toContain("photosynthesis");
    expect(terms).toContain("chloroplasts");
    expect(g.find((x) => x.term === "photosynthesis")!.hi).toBe("प्रकाश संश्लेषण");
    expect(g.every((x) => x.unitId === "u1")).toBe(true);
    expect(g.every((x) => x.def.length > 0)).toBe(true);
  });
  it("muse #88 🟠: a term's def is the sentence containing THAT term — not the first summary line", () => {
    const g = buildGlossary([
      { id: "u1", title: "Cells", summary: "Photosynthesis is how plants make food from sunlight. Chloroplasts are the organelles where this happens inside leaf cells.", mistakes: ["photosynthesis spelling"] },
    ]);
    const ch = g.find((x) => x.term === "chloroplasts");
    expect(ch).toBeDefined();
    expect(ch!.def).toContain("Chloroplasts"); // its own sentence, not the photosynthesis line
    expect(ch!.def).not.toContain("make food");
    // a mistakes phrase contributes its term words only — "spelling" has no sentence, so no bogus term
    expect(g.find((x) => x.term === "spelling")).toBeUndefined();
    expect(g.find((x) => x.term === "photosynthesis spelling")).toBeUndefined();
  });
  it("simplifyRich splits only hard sentences and surfaces unit glossary", () => {
    const gloss = buildGlossary([{ id: "u1", title: "Photosynthesis", summary: "Photosynthesis converts light.", mistakes: [] }]);
    const r = simplifyRich("Plants grow. Photosynthesis is the process by which chloroplast-containing cells in plants capture electromagnetic radiation and convert it into chemical energy through complex biochemical pathways.", gloss);
    expect(r.cleanShare).toBeLessThan(1);
    expect(r.hardSentences.length).toBe(1);
    expect(r.simple.split(".").filter((x) => x.trim()).every((s) => s.split(/\s+/).length < 25)).toBe(true);
    expect(r.glossary.map((g) => g.term)).toContain("photosynthesis");
  });
  it("negative: clean text stays untouched, empty glossary yields no entries", () => {
    const r = simplifyRich("Cats sit. Dogs run. Birds fly.", []);
    expect(r.hardSentences.length).toBe(0);
    expect(r.simple).toBe("Cats sit. Dogs run. Birds fly.");
    expect(r.glossary.length).toBe(0);
  });
});
