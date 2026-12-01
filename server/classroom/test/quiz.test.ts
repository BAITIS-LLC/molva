import { describe, expect, it } from "vitest";
import { answerQuestion, cooldownLeftMs, finishSession, memQuizStore, MIN_ANSWER_MS, publicQuestions, RETRY_COOLDOWN_MS, sessionStats, startSession, MAX_OPEN_PER_USER, forfeitOpenExam, MAX_KEPT_FINISHED } from "../src/quiz";
import { answerClassArena, formatArenaState, memGameMasterStore, startClassArena } from "../src/gamemaster";
import { withoutAnswerKeys } from "../src/api";

const items = [
  { id: "a", prompt: "2+2", options: ["4", "3", "5", "22"], correctIndex: 0, explanation: "two and two" },
  { id: "b", prompt: "3*3", options: ["6", "9", "33"], correctIndex: 1 },
];

describe("quiz sessions", () => {
  it("public questions carry no key; the right option is told only after answering, in the shown order", () => {
    const store = memQuizStore();
    const s = startSession(store, { userId: "u", kind: "drill", ref: "d", courseId: "c", items }, 1000);
    const pub = publicQuestions(s);
    expect(JSON.stringify(pub)).not.toMatch(/correct|explanation/);
    const shownRight = pub[0]!.options.indexOf("4");
    const out = answerQuestion(s, "a", shownRight, 1000 + 2000) as any;
    expect(out).toMatchObject({ correct: true, correctIndex: shownRight, explanation: "two and two", answered: 1, total: 2 });
    // engines that grade an answer array get the ORIGINAL index back
    expect(sessionStats(s).counted).toEqual([0, -1]);
  });

  it("score: unanswered = wrong, too-fast right answers do not count, combo resets", () => {
    const store = memQuizStore();
    const s = startSession(store, { userId: "u", kind: "drill", ref: "d", courseId: "c", items }, 0);
    const pub = publicQuestions(s);
    answerQuestion(s, "a", pub[0]!.options.indexOf("4"), MIN_ANSWER_MS - 1); // too fast
    let st = sessionStats(s);
    expect(st).toMatchObject({ correct: 0, tooFast: 1, scorePct: 0, comboMax: 0 });
    answerQuestion(s, "b", pub[1]!.options.indexOf("9"), 5000);
    st = finishSession(s, 6000) as any;
    expect(st).toMatchObject({ correct: 1, scorePct: 50, comboMax: 1, elapsedSec: 6 });
    expect(st.counted).toEqual([-1, 1]);
    expect(finishSession(s)).toEqual({ error: "SESSION_FINISHED" });
    expect(answerQuestion(s, "a", 0)).toEqual({ error: "SESSION_FINISHED" });
  });

  it("rejects bad input", () => {
    const s = startSession(memQuizStore(), { userId: "u", kind: "drill", ref: "d", courseId: "c", items });
    expect(answerQuestion(s, "zzz", 0)).toEqual({ error: "NO_SUCH_QUESTION" });
    expect(answerQuestion(s, "b", 3)).toEqual({ error: "BAD_OPTION" });
    expect(answerQuestion(s, "b", 1.5)).toEqual({ error: "BAD_OPTION" });
    answerQuestion(s, "b", 0);
    expect(answerQuestion(s, "b", 1)).toEqual({ error: "ALREADY_ANSWERED" });
  });

  it("a learner cannot hoard open sessions; a failed test-out waits before the next try", () => {
    const store = memQuizStore();
    for (let i = 0; i < MAX_OPEN_PER_USER + 15; i++) startSession(store, { userId: "u", kind: "drill", ref: "d", courseId: "c", items }, 1000 + i);
    expect(store.ofUser("u").length).toBe(MAX_OPEN_PER_USER);
    const t = startSession(store, { userId: "u", kind: "constellation_test_out", ref: "n", courseId: "c", items }, 10_000);
    finishSession(t, 11_000); t.passed = false;
    expect(cooldownLeftMs(store, "u", "constellation_test_out", "n", 12_000)).toBe(RETRY_COOLDOWN_MS - 1000);
    expect(cooldownLeftMs(store, "u", "constellation_test_out", "n", 11_000 + RETRY_COOLDOWN_MS)).toBe(0);
    expect(cooldownLeftMs(store, "u", "constellation_test_out", "other", 12_000)).toBe(0);
    t.passed = true;
    expect(cooldownLeftMs(store, "u", "constellation_test_out", "n", 12_000)).toBe(0);
  });

  it("withoutAnswerKeys strips keys at any depth", () => {
    expect(withoutAnswerKeys({ a: [{ q: { correctIndex: 1, correct: 1, explanationRu: "x", prompt: "p" } }] })).toEqual({ a: [{ q: { prompt: "p" } }] });
  });
});

describe("exam attempts count", () => {
  const item = { id: "q1", prompt: "?", options: ["a", "b", "c"], correctIndex: 0 };
  it("an abandoned exam with answers is a failed try; one with no answers is just removed", () => {
    const st = memQuizStore(); const t0 = 1_000_000;
    const a = startSession(st, { userId: "u", kind: "constellation_test_out", ref: "n1", courseId: "c", items: [item] }, t0);
    answerQuestion(a, "q1", 0, t0 + 1000);
    expect(forfeitOpenExam(st, "u", "constellation_test_out", "n1", t0 + 2000)).toBe(1);
    expect(cooldownLeftMs(st, "u", "constellation_test_out", "n1", t0 + 3000)).toBeGreaterThan(0);
    const b = startSession(st, { userId: "u", kind: "guardian", ref: "m", courseId: "c", items: [item] }, t0);
    expect(forfeitOpenExam(st, "u", "guardian", "m", t0 + 1000)).toBe(0);
    expect(st.get(b.id)).toBeUndefined();
  });
  it("other sessions cannot push an exam attempt (and its wait) out of the store", () => {
    const st = memQuizStore(); const t0 = 1_000_000;
    const a = startSession(st, { userId: "u", kind: "constellation_test_out", ref: "n1", courseId: "c", items: [item] }, t0);
    answerQuestion(a, "q1", 1, t0 + 1000); finishSession(a, t0 + 1500); a.passed = false;
    for (let n = 0; n < MAX_KEPT_FINISHED + MAX_OPEN_PER_USER + 5; n++) {
      const d = startSession(st, { userId: "u", kind: "drill", ref: `d${n}`, courseId: "c", items: [item] }, t0 + 2000 + n);
      if (n % 2) finishSession(d, t0 + 2000 + n);
    }
    expect(st.get(a.id)).toBeDefined();
    expect(cooldownLeftMs(st, "u", "constellation_test_out", "n1", t0 + 60_000)).toBeGreaterThan(0);
  });
});

describe("live class arena", () => {
  it("a student sees who hit the boss, not which option a classmate picked", () => {
    const gm = memGameMasterStore();
    const q = [{ id: "q1", prompt: "?", options: ["a", "b", "c"], correctIndex: 2 }, { id: "q2", prompt: "?", options: ["a", "b"], correctIndex: 0 }];
    const s = startClassArena(gm, { region: "in", classId: "c1", courseId: "k", questions: q });
    answerClassArena(gm, { classId: "c1", userId: "ravi", roundIndex: 0, answerIndex: 2 });
    const view = formatArenaState(gm.arenaOf("c1") ?? s, "zoya", false)!;
    const hit = view.damageLog.find((h: any) => h.userId === "ravi") as any;
    expect(hit).toBeDefined();
    expect(hit).not.toHaveProperty("answerIndex");
    expect(hit).not.toHaveProperty("correct");
    expect(view.currentQuestion).not.toHaveProperty("correctIndex");
    // the hitter sees their own; the teacher sees everything
    expect(formatArenaState(gm.arenaOf("c1")!, "ravi", false)!.damageLog[0]).toHaveProperty("answerIndex", 2);
    expect(formatArenaState(gm.arenaOf("c1")!, "teacher", true)!.damageLog[0]).toHaveProperty("answerIndex", 2);
  });
});
