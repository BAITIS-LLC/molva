import { describe, it, expect } from "vitest";
import {
  activateCard, wakeCard, effectPower, hasRider, questionTypeForLevel,
  ACTIVATION_LEVELS, MAX_ACTIVATION_LEVEL, FAILURES_TO_DROP,
  unitCardDrop, dropKnowledgeCard, memCollectionStore, type UnitCard,
} from "../src/rpg";
import { buildDeck, playAndDraw, regroupDeck, shuffle, HAND_SIZE } from "../src/raid";
import { buildCardContent, cardQuestion, correctChoiceIndex, emptyCardContent, verifyChoice, verifyAnswer } from "../src/card-questions";

const baseCard = (overrides: Partial<UnitCard> = {}): UnitCard => ({
  id: "c1", unitId: "u1", courseId: "c1", title: "Photosynthesis",
  rarity: "common", mastery: 0, stability: 1, lastReviewedAt: null,
  artSvg: "<svg/>", droppedFrom: "l1",
  activationLevel: 1, failureStreak: 0, restingUntil: null,
  ...overrides,
});

describe("V-card activation gradation", () => {
  it("maps all 10 levels to distinct question types", () => {
    expect(ACTIVATION_LEVELS).toHaveLength(10);
    expect(new Set(ACTIVATION_LEVELS).size).toBe(10);
    for (let lvl = 1; lvl <= 10; lvl++) {
      expect(questionTypeForLevel(lvl)).toBe(ACTIVATION_LEVELS[lvl - 1]);
    }
  });

  it("clamps level outside 1..10", () => {
    expect(questionTypeForLevel(0)).toBe(ACTIVATION_LEVELS[0]);
    expect(questionTypeForLevel(99)).toBe(ACTIVATION_LEVELS[9]);
  });

  it("correct answer levels the card up by one (capped at 10)", () => {
    let c = baseCard({ activationLevel: 1 });
    c = activateCard(c, true);
    expect(c.activationLevel).toBe(2);
    expect(c.failureStreak).toBe(0);
    // climb to 10
    for (let i = 0; i < 20; i++) c = activateCard(c, true);
    expect(c.activationLevel).toBe(MAX_ACTIVATION_LEVEL);
  });

  it("single wrong answer does NOT drop the level (soft), sets resting", () => {
    let c = baseCard({ activationLevel: 5 });
    c = activateCard(c, false, 1000, 9999);
    expect(c.activationLevel).toBe(5);
    expect(c.failureStreak).toBe(1);
    expect(c.restingUntil).toBe(9999);
  });

  it(`two consecutive wrong answers drop the level by one (min 1) and reset streak`, () => {
    let c = baseCard({ activationLevel: 5 });
    c = activateCard(c, false, 1000, 9999);
    expect(c.failureStreak).toBe(1);
    c = activateCard(c, false, 1000, 9999);
    expect(c.activationLevel).toBe(4);
    expect(c.failureStreak).toBe(0);
  });

  it("a correct answer resets the failure streak before it can drop", () => {
    let c = baseCard({ activationLevel: 5 });
    c = activateCard(c, false, 1000, 9999); // streak 1
    c = activateCard(c, true);             // streak reset, level up
    expect(c.activationLevel).toBe(6);
    expect(c.failureStreak).toBe(0);
  });

  it("never drops below level 1 even after many failures", () => {
    let c = baseCard({ activationLevel: 1 });
    for (let i = 0; i < 10; i++) c = activateCard(c, false, 1000, 9999);
    expect(c.activationLevel).toBe(1);
  });

  it("effect power scales: L1-3 light, L4+ rider, L7-8 heavy, L9+ summon", () => {
    expect(effectPower(1)).toBe(1);
    expect(effectPower(3)).toBe(1);
    expect(hasRider(3)).toBeNull();
    expect(effectPower(4)).toBe(1);
    expect(hasRider(4)).toBe("scout");
    expect(effectPower(6)).toBe(1);
    expect(effectPower(7)).toBe(2);
    expect(effectPower(8)).toBe(2);
    expect(effectPower(9)).toBe(2);
    expect(hasRider(9)).toBe("summon");
    expect(effectPower(10)).toBe(2);
    expect(hasRider(10)).toBe("summon");
  });

  it(`FAILURES_TO_DROP is 2 (soft policy: never punish a single mistake)`, () => {
    expect(FAILURES_TO_DROP).toBe(2);
  });
});

describe("cardQuestion generation & verification", () => {
  const card = baseCard();
  // Every question now comes from real content. This bundle is the shape the API
  // builds from a lesson's quiz, moments, glossary and unit statements.
  const content = buildCardContent({
    queries: [
      { prompt: "Which gas do plants release?", options: ["Oxygen", "Nitrogen", "Methane"], correct: 0 },
      { prompt: "2 + 2?", options: ["3", "4"], correct: 1 },
    ],
    statements: [
      "Photosynthesis converts light energy into chemical energy in the chloroplast.",
      "Plants take in carbon dioxide and release oxygen during photosynthesis.",
    ],
    terms: ["photosynthesis", "chloroplast", "oxygen"],
    definitions: [{ term: "photosynthesis", def: "The process that stores light energy as chemical energy in glucose molecules." }],
    otherTitles: ["Cellular Respiration", "Water Cycle"],
  });

  it("generates a stable question per (card, level)", () => {
    const q1 = cardQuestion(card, 1, { content });
    const q1b = cardQuestion(card, 1, { content });
    expect(q1.prompt).toBe(q1b.prompt);
    expect(q1.level).toBe(1);
  });

  it("each level asks its own question type when the content supports it", () => {
    const q1 = cardQuestion(card, 1, { content });
    expect(q1.type).toBe("truefalse");
    const q3 = cardQuestion(card, 3, { content });
    expect(q3.type).toBe("choice3");
  });

  it("choice/truefalse questions carry options and a correct index MAC", () => {
    for (const lvl of [1, 3]) {
      const q = cardQuestion(card, lvl, { content });
      expect(q.options).toBeDefined();
      expect(q.correctIndexMac).toBeDefined();
      expect(q.answerMac).toBeUndefined();
      expect(q.unavailable).toBeUndefined();
    }
  });

  it("freetext/fixerror/solve/riddle carry an answer MAC, no options", () => {
    for (const lvl of [7, 8, 9, 10]) {
      const q = cardQuestion(card, lvl, { content });
      expect(q.unavailable).toBeUndefined();
      expect(q.options).toBeUndefined();
      expect(q.answerMac).toBeDefined();
      expect(q.correctIndexMac).toBeUndefined();
    }
  });

  it("verifyChoice accepts only the correct index", () => {
    const q = cardQuestion(card, 3, { content });
    const n = q.options!.length;
    let correctIdx = -1;
    for (let i = 0; i < n; i++) if (verifyChoice(q, i)) { correctIdx = i; break; }
    expect(correctIdx).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < n; i++) {
      expect(verifyChoice(q, i)).toBe(i === correctIdx);
    }
    expect(verifyChoice(q, -1)).toBe(false);
    expect(verifyChoice(q, n)).toBe(false);
  });

  it("verifyAnswer accepts the real answer taken from the content", () => {
    const q = cardQuestion(card, 10, { content });
    expect(verifyAnswer(q, "definitely-not-the-answer-xyz")).toBe(false);
    expect(verifyAnswer(q, "photosynthesis")).toBe(true);
  });

  it("fixerror shows a falsified real statement and asks for the replaced word", () => {
    const q = cardQuestion(card, 8, { content });
    expect(q.wrongExample).toBeTruthy();
    expect(q.hint).toBeTruthy();
    const fixed = ["photosynthesis", "chloroplast", "oxygen"].find((t) => verifyAnswer(q, t));
    expect(fixed).toBeDefined();
    // the broken example must not be the original sentence
    expect(q.wrongExample).not.toBe(content.statements[0]);
  });

  it("a card with no real content asks nothing rather than inventing a question", () => {
    const q = cardQuestion(card, 4, { content: emptyCardContent() });
    expect(q.unavailable).toBe("NO_CONTENT");
    expect(q.options).toBeUndefined();
    expect(q.answerMac).toBeUndefined();
  });

  it("falls back to the nearest level the content can answer", () => {
    // only authored MCQs: truefalse and free text are impossible, so the nearest
    // choice level is asked instead of an unanswerable question
    const onlyQuiz = buildCardContent({ queries: [{ prompt: "Pick one", options: ["A", "B"], correct: 1 }] });
    const q = cardQuestion(card, 7, { content: onlyQuiz });
    expect(q.type).toBe("choice6");
    expect(q.askedLevel).toBe(6);
    expect(q.options!.length).toBeGreaterThanOrEqual(2);
    expect(correctChoiceIndex(q)).toBe(q.options!.indexOf("B"));
  });

  it("never names the answer in a hint", () => {
    for (let lvl = 1; lvl <= 10; lvl++) {
      const q = cardQuestion(card, lvl, { content });
      if (q.unavailable) continue;
      const answer = q.options ? q.options[correctChoiceIndex(q)]! : ["photosynthesis", "chloroplast", "oxygen", "Oxygen", "4", "2"].find((a) => verifyAnswer(q, a));
      if (!answer || answer.length < 3) continue;
      expect(q.hint?.toLowerCase() ?? "").not.toContain(answer.toLowerCase());
    }
  });
});

describe("unitCardDrop seeds activation defaults", () => {
  it("new card starts at activation level 1, no streak, not resting", () => {
    const c = unitCardDrop("u", "course", "lesson", { id: "unit", title: "T" });
    expect(c.activationLevel).toBe(1);
    expect(c.failureStreak).toBe(0);
    expect(c.restingUntil).toBeNull();
  });
});

describe("dropKnowledgeCard — card sources (merchant / dungeon / homework)", () => {
  it("adds a new card and reports isNew", () => {
    const col = memCollectionStore();
    const r = dropKnowledgeCard(col, "u1", "course", "dungeon:x", { id: "unit:1", title: "Fractions" });
    expect(r.isNew).toBe(true);
    expect(col.ofUser("u1")).toHaveLength(1);
    expect(col.ofUser("u1")[0]!.unitId).toBe("unit:1");
  });

  it("dedups by unitId — second drop of the same unit is not new", () => {
    const col = memCollectionStore();
    dropKnowledgeCard(col, "u1", "course", "dungeon:x", { id: "unit:1", title: "Fractions" });
    const r = dropKnowledgeCard(col, "u1", "course", "merchant:scroll", { id: "unit:1", title: "Fractions" });
    expect(r.isNew).toBe(false);
    expect(col.ofUser("u1")).toHaveLength(1); // no duplicate
  });

  it("different units produce separate cards", () => {
    const col = memCollectionStore();
    dropKnowledgeCard(col, "u1", "course", "hw:1", { id: "unit:1", title: "A" });
    dropKnowledgeCard(col, "u1", "course", "hw:2", { id: "unit:2", title: "B" });
    expect(col.ofUser("u1")).toHaveLength(2);
  });

  it("independent per user — same unit id for two users is fine", () => {
    const col = memCollectionStore();
    const a = dropKnowledgeCard(col, "u1", "course", "src", { id: "unit:1", title: "T" });
    const b = dropKnowledgeCard(col, "u2", "course", "src", { id: "unit:1", title: "T" });
    expect(a.isNew).toBe(true);
    expect(b.isNew).toBe(true);
    expect(col.ofUser("u1")).toHaveLength(1);
    expect(col.ofUser("u2")).toHaveLength(1);
  });
});

describe("V-card battle deck (buildDeck / playAndDraw)", () => {
  const ids = ["c1", "c2", "c3", "c4", "c5", "c6"];

  it("buildDeck draws HAND_SIZE cards into the hand, rest goes to deck", () => {
    const d = buildDeck("r", "u", ids);
    expect(d.hand).toHaveLength(HAND_SIZE);
    expect(d.deck).toHaveLength(ids.length - HAND_SIZE);
    expect(d.discard).toHaveLength(0);
    expect([...d.hand, ...d.deck].sort()).toEqual([...ids].sort());
  });

  it("buildDeck with fewer cards than HAND_SIZE puts all in hand", () => {
    const d = buildDeck("r", "u", ["a", "b"]);
    expect(d.hand.sort()).toEqual(["a", "b"]);
    expect(d.deck).toHaveLength(0);
  });

  it("playAndDraw moves the played card to discard and draws a replacement", () => {
    const d = buildDeck("r", "u", ids);
    const played = d.hand[0]!;
    const next = playAndDraw(d, played);
    expect(next.discard).toContain(played);
    expect(next.hand).not.toContain(played);
    expect(next.hand).toHaveLength(HAND_SIZE); // refilled
  });

  it("playAndDraw reshuffles discard into deck when the deck runs out", () => {
    // 5 cards, HAND_SIZE=4 → hand has 4, deck has 1
    const d = buildDeck("r", "u", ["a", "b", "c", "d", "e"]);
    expect(d.deck).toHaveLength(1);
    const played = d.hand[0]!;
    const next = playAndDraw(d, played);
    // played goes to discard, the 1 deck card is drawn into hand
    expect(next.discard).toContain(played);
    expect(next.hand).toHaveLength(HAND_SIZE);
    expect(next.deck).toHaveLength(0); // exhausted
  });

  it("playAndDraw ignores a card not in the hand", () => {
    const d = buildDeck("r", "u", ids);
    const next = playAndDraw(d, "not-in-hand");
    expect(next).toEqual(d);
  });

  it("shuffle is deterministic with a seeded rng", () => {
    const rnd = (() => { let s = 42; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })();
    const a = shuffle([1, 2, 3, 4, 5], rnd);
    const b = shuffle([1, 2, 3, 4, 5], (() => { let s = 42; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })());
    expect(a).toEqual(b);
  });

  it("playAndDraw prefers awake cards over resting cards to prevent hand lock", () => {
    const d = { raidId: "r", userId: "u", hand: ["c1", "c2", "c3", "c4"], deck: ["c5", "c6"], discard: [] };
    const resting = new Set(["c5"]); // c5 is resting, c6 is awake
    const next = playAndDraw(d, "c1", Math.random, resting);
    expect(next.hand).toContain("c6");
    expect(next.hand).not.toContain("c5");
  });

  it("regroupDeck reshuffles hand, deck, and discard into a fresh hand", () => {
    const d = { raidId: "r", userId: "u", hand: ["c1", "c2"], deck: ["c3"], discard: ["c4", "c5"] };
    const next = regroupDeck(d);
    expect(next.hand).toHaveLength(HAND_SIZE);
    expect(next.discard).toHaveLength(0);
    expect([...next.hand, ...next.deck].sort()).toEqual(["c1", "c2", "c3", "c4", "c5"]);
  });

  it("supports Cyrillic content on L7-L10 without stripping Unicode letters", () => {
    const ruCard = baseCard({ id: "ru1", title: "Фотосинтез растений" });
    const ru = buildCardContent({
      statements: ["Фотосинтез превращает энергию света в химическую энергию в хлоропластах."],
      terms: ["фотосинтез", "хлоропласт", "кислород"],
    });
    const q7 = cardQuestion(ruCard, 7, { content: ru });
    expect(verifyAnswer(q7, "Фотосинтез")).toBe(true);
    const q8 = cardQuestion(ruCard, 8, { content: ru });
    expect(q8.wrongExample).toBeTruthy();
    expect(["фотосинтез", "хлоропласт", "кислород"].some((t) => verifyAnswer(q8, t))).toBe(true);
  });

  it("promotes card rarity as activationLevel climbs and wakes resting cards via wakeCard", () => {
    let c = baseCard({ activationLevel: 1, rarity: "common", mastery: 0 });
    for (let i = 0; i < 9; i++) c = activateCard(c, true);
    expect(c.activationLevel).toBe(10);
    expect(c.rarity).toBe("epic");
    const tired = activateCard(c, false, 1000, 5000);
    expect(tired.restingUntil).toBe(5000);
    expect(wakeCard(tired).restingUntil).toBeNull();
  });
});
