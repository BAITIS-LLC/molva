import { describe, expect, it } from "vitest";
import { memBookStore, uploadBook, addChapter } from "../src/books";
import { memUnitStore, runChapter } from "../src/bookpipe";
import { memAssemblyStore, assembleCourse } from "../src/bookcourse";
import { memTestStore, generateTests, gradeTest } from "../src/booktests";

const TEXT = "Lighting sets the mood. Volumetric fog scatters light. Lumen computes bounce. " +
  "Artists tune exposure per shot. Post-process volumes clamp ranges. Shadows sell depth.";

const mk = async () => {
  const books = memBookStore(), units = memUnitStore(), assemblies = memAssemblyStore(), tests = memTestStore();
  const b = uploadBook(books, "owner1", { title: "UE", format: "txt", rights: "mine" });
  addChapter(books, b.id, { title: "C1", content: TEXT });
  await runChapter(books, units, b.id, books.chaptersOf(b.id)[0]!.id);
  const a = assembleCourse(books, units, assemblies, b.id);
  return { books, units, tests, b, a };
};

describe("BC-5: tests from units", () => {
  it("lesson quizzes + module tests + final; questions bound to unit+locator", async () => {
    const { units, tests, b, a } = await mk();
    for (const t of generateTests(units, a)) tests.putTest(t);
    const all = tests.testsOfBook(b.id);
    expect(all.filter((t) => t.scope === "lesson").length).toBe(a.lessons.length);
    expect(all.filter((t) => t.scope === "module").length).toBe(a.modules.length);
    expect(all.filter((t) => t.scope === "final").length).toBe(1);
    for (const t of all) for (const q of t.questions) {
      expect(units.unitById(q.unitId)).toBeDefined();
      expect(q.answerIndex).toBe(0);
      expect(q.options.length).toBe(4);
      expect(q.bloomLevel).toBeGreaterThanOrEqual(1);
      expect(q.explanation).toContain("Per the source");
    }
  });

  it("gradeTest: pass threshold 70%, all-correct passes, zeros fail", async () => {
    const { units, tests, a } = await mk();
    const t = generateTests(units, a).find((t) => t.scope === "lesson")!;
    tests.putTest(t);
    const ok = gradeTest(t, t.questions.map(() => 0));   // answerIndex always 0
    expect(ok.passed).toBe(true);
    const bad = gradeTest(t, t.questions.map(() => 1));
    expect(bad.passed).toBe(false);
    expect(bad.score).toBe(0);
  });
});
