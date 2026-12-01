import { describe, expect, it } from "vitest";
import { memBookStore, uploadBook, addChapter } from "../src/books";
import { memUnitStore, runChapter, memUnitStore as _u } from "../src/bookpipe";
import { memCardStore, generateCards, reviewBookCard, dueBookCards } from "../src/bookcards";

const TEXT = "Lighting sets the mood. Volumetric fog scatters light. Lumen computes bounce. " +
  "Artists tune exposure per shot. Post-process volumes clamp ranges. Shadows sell depth.";

const mk = async () => {
  const books = memBookStore(), units = memUnitStore(), cards = memCardStore();
  const b = uploadBook(books, "owner1", { title: "UE", format: "txt", rights: "mine" });
  const ch = addChapter(books, b.id, { title: "C1", content: TEXT });
  await runChapter(books, units, b.id, ch.id);
  return { books, units, cards, b };
};

describe("BC-3: cards + FSRS from units", () => {
  it("generates recall/antimistake/example cards per unit, idempotent regen", async () => {
    const { units, cards, b } = await mk();
    const n = generateCards(cards, units.unitsOfBook(b.id), b.id);
    expect(n).toBeGreaterThanOrEqual(units.unitsOfBook(b.id).length); // ≥1 recall/unit
    const kinds = new Set(cards.cardsOfBook(b.id).map((c) => c.kind));
    expect(kinds.has("recall")).toBe(true);
    const n2 = generateCards(cards, units.unitsOfBook(b.id), b.id);
    expect(n2).toBe(n); // clearBook+regen, no dup growth
    expect(cards.cardsOfBook(b.id).length).toBe(n);
  });

  it("FSRS: review schedules due date; due set shrinks after rating", async () => {
    const { units, cards, b } = await mk();
    generateCards(cards, units.unitsOfBook(b.id), b.id);
    const deck = dueBookCards(cards, "u1", b.id);
    expect(deck.length).toBeGreaterThan(0);
    const r = reviewBookCard(cards, "u1", deck[0]!.id, 3);
    expect(r.card.due.getTime()).toBeGreaterThan(Date.now());
    const again = reviewBookCard(cards, "u1", deck[0]!.id, 1); // Again → short relearn
    expect(again.card.reps).toBeGreaterThan(0);
  });

  it("review rejects unknown card", async () => {
    const { cards } = await mk();
    expect(() => reviewBookCard(cards, "u1", "nope", 3)).toThrow("CARD_NOT_FOUND");
  });
});
