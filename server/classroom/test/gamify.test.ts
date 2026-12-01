import { describe, expect, it } from "vitest";
import { Rating, awardXp, bumpQuest, dueCards, levelForXp, memGamifyStore, newReviewCard, review, streakOf, touchStreak, type Quest } from "../src/gamify";

const D = 86400e3;

describe("gamification", () => {
  it("xp→levels ramp, streak grows daily and freeze bridges one gap", () => {
    const gs = memGamifyStore();
    awardXp(gs, "u", "quiz_passed"); // 25
    awardXp(gs, "u", "lesson_watched"); // 10
    awardXp(gs, "u", "quest_done"); // 50 → total 85 → level 1 (50) into 35/100
    const l = levelForXp(85);
    expect(l.level).toBe(1);
    const s = streakOf(gs, "u");
    const t0 = Date.now();
    touchStreak(s, t0); touchStreak(s, t0 + D); // day 2 → streak 2
    expect(s.current).toBe(2);
    touchStreak(s, t0 + 3 * D); // gap of 2 days → freeze consumed → streak 3
    expect(s.current).toBe(3); expect(s.freezes).toBe(0);
    touchStreak(s, t0 + 6 * D); // gap 3, no freeze → reset
    expect(s.current).toBe(1); expect(s.best).toBe(3);
  });

  it("quests complete once; FSRS schedules a future due", () => {
    const q: Quest = { id: "q", userId: "u", kind: "pass_2_quizzes", goal: 2, count: 0, doneAt: null };
    expect(bumpQuest(q).justDone).toBe(false);
    expect(bumpQuest(q).justDone).toBe(true);
    expect(bumpQuest(q).justDone).toBe(false); // idempotent
    const rc = newReviewCard("u", "c", "l");
    const before = dueCards([rc]); // brand-new card is due now
    expect(before).toHaveLength(1);
    const { due } = review(rc, Rating.Good);
    expect(due.getTime()).toBeGreaterThan(Date.now());
  });
});
