import { describe, expect, it } from "vitest";
import { Rating } from "ts-fsrs";
import { memGamifyStore, newReviewCard, review } from "../src/gamify";

describe("ts-fsrs 6: review cards stored by 5.x keep working", () => {
  it("a card saved in the 5.x JSON shape (with elapsed_days) is reviewed and rescheduled", () => {
    // exactly how Postgres hydrates review_cards.fsrs written by ts-fsrs 5.4.2
    const stored = JSON.parse(JSON.stringify({
      due: "2026-11-01T09:00:00.000Z", stability: 8.29, difficulty: 4.93, elapsed_days: 2, scheduled_days: 8,
      reps: 3, lapses: 0, learning_steps: 0, state: 2, last_review: "2026-10-24T09:00:00.000Z",
    }));
    stored.due = new Date(stored.due); stored.last_review = new Date(stored.last_review);
    const gs = memGamifyStore();
    const rc = { ...newReviewCard("u1", "c1", "l1"), card: stored };
    gs.cards.push(rc);
    const after = review(rc, Rating.Good, new Date("2026-11-02T09:00:00.000Z"));
    expect(after.card.due.getTime()).toBeGreaterThan(Date.parse("2026-11-10T00:00:00Z"));
    expect(after.card.stability).toBeGreaterThan(8.29);
    expect(after.card.reps).toBe(4);
  });
});
