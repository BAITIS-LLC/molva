import { describe, expect, it } from "vitest";
import { createCourse, enroll, memCourseStore, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { playManifest, publicQuiz, scoreQuiz, type LessonQuiz } from "../src/player";
import { register } from "../src/auth";
import { memStore } from "../src/store";

const QUIZ: LessonQuiz = {
  passScore: 0.5,
  questions: [
    { id: "q1", prompt: "2+2?", options: ["3", "4"], correct: 1 },
    { id: "q2", prompt: "Sky?", options: ["blue", "red"], correct: 0 },
  ],
};

const mk = () => {
  const users = memStore(), cs = memCourseStore(), ps = memProgressStore();
  const st = register(users, { region: "in", email: "s@t.c", displayName: "S", password: "pw123456", birthYear: 1990 });
  const c = createCourse(cs, "t", { title: "C", region: "in" });
  publishCourse(cs, c, [{ title: "L1", durationSec: 60, packageUri: "pkg://x" }]);
  return { st, c, cs, ps };
};

describe("player", () => {
  it("manifest requires enrollment; quiz strips answers; scoring gates pass", () => {
    const { st, c, cs, ps } = mk();
    const ext = () => ({ quiz: QUIZ, chapters: [{ title: "Intro", atSec: 0 }] });
    expect(() => playManifest(cs, c, c.lessons[0]!.id, st.id, ps, ext)).toThrow("NOT_ENROLLED");
    enroll(cs, st.id, c.id, st.regionCode);
    const m = playManifest(cs, c, c.lessons[0]!.id, st.id, ps, ext);
    expect(m.quiz?.questionCount).toBe(2);
    expect(m.chapters).toHaveLength(1);
    expect(JSON.stringify(publicQuiz(QUIZ))).not.toContain("correct");
    expect(scoreQuiz(QUIZ, [1, 0]).passed).toBe(true);
    expect(scoreQuiz(QUIZ, [0, 1]).passed).toBe(false); // both wrong → 0 < 0.5
    expect(scoreQuiz(QUIZ, [1, 0]).score).toBe(1);
  });
});
