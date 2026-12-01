import { describe, expect, it } from "vitest";
import { memBookStore, uploadBook, addChapter } from "../src/books";
import { memUnitStore, runChapter, type LearningUnit } from "../src/bookpipe";
import { memAssemblyStore, assembleCourse } from "../src/bookcourse";
import type { CourseAssembly, AssembledLesson, AssembledModule } from "../src/bookcourse";
import { evalAssembly, evalGates, evalBlocks, classMetrics } from "../src/evaluation";
import { publishAssembly } from "../src/bookauthor";
import { memCourseStore, enroll } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memProjectStore, createProject, submit, reviewSubmission } from "../src/projects";

const TEXT = "Lighting sets the mood. Volumetric fog scatters light. Lumen computes bounce. " +
  "Artists tune exposure per shot. Post-process volumes clamp ranges. Shadows sell depth.";

const mk = async () => {
  const books = memBookStore(), units = memUnitStore(), assemblies = memAssemblyStore();
  const b = uploadBook(books, "owner1", { title: "UE", format: "txt", rights: "mine" });
  const ch = addChapter(books, b.id, { title: "C1", content: TEXT });
  await runChapter(books, units, b.id, ch.id);
  return { books, units, assemblies, b };
};

const unit = (id: string, over: Partial<LearningUnit> = {}): LearningUnit => ({
  id, bookId: "b1", ownerUserId: "o1", title: `Title ${id}`, summary: "A short summary line.", objective: "do things",
  estMinutes: 3, level: 2, mistakes: [], examples: [{ text: "a worked example with plenty of words in it" }],
  sources: [{ bookId: "b1", locator: "b1.c1.s1" }],
  prerequisites: [], related: [], provenance: "author", status: "approved", createdAt: 1, ...over,
});

const lesson = (id: string, over: Partial<AssembledLesson> = {}): AssembledLesson => ({
  id, moduleId: "m1", ordinal: 0, title: `Lesson ${id}`, unitIds: ["u1"], durationSec: 300,
  script: [
    { presenter: "What makes this matter? Let's see.", screen: "Quest card" },
    { presenter: "Short point.", screen: "One idea" },
    { presenter: "Next: the next lesson.", screen: "Next up" },
  ],
  ...over,
});

const assembly = (over: Partial<CourseAssembly> = {}): CourseAssembly => ({
  id: "a1", bookId: "b1", ownerUserId: "o1", title: "A concrete course title",
  modules: [{ id: "m1", ordinal: 0, title: "Arc one", unitIds: ["u1"] } satisfies AssembledModule],
  lessons: [lesson("l1")], tocSimilarity: 0, status: "draft", createdAt: 1, ...over,
});

describe("V-1 «Оценка курса»: mandatory gates", () => {
  it("generated assembly passes all 10 gates + produces 7 scored blocks", async () => {
    const { books, units, assemblies, b } = await mk();
    const a = assembleCourse(books, units, assemblies, b.id);
    const us = units.unitsOfBook(b.id);
    const ev = evalAssembly(a, us);
    expect(ev.gates.map((g) => g.id)).toEqual([
      "hook_first_15s", "one_idea_per_screen", "lesson_result_15min", "first_win_day1",
      "pride_artifact", "readability_6_8", "glossary_3plus", "recall_each_module",
      "next_step_at_end", "mobile_format",
    ]);
    expect(ev.allGatesPass).toBe(true);
    expect(ev.blocks.length).toBe(7);
    expect(ev.maxScore).toBe(35);
    expect(ev.score).toBeGreaterThan(0);
  });

  it("each gate fails on its own boundary (negatives)", () => {
    const us = [unit("u1")];
    // hook: first row is flat, not a hook
    expect(evalGates(assembly({ lessons: [lesson("l1", { script: [{ presenter: "Here is a lecture.", screen: "x" }, { presenter: "Next: more.", screen: "next" }] })] }), us)
      .find((g) => g.id === "hook_first_15s")!.pass).toBe(false);
    // one idea per screen: a bloated screen card
    expect(evalGates(assembly({ lessons: [lesson("l1", { script: [{ presenter: "Why? Let's go.", screen: Array(31).fill("word").join(" ") }, { presenter: "Next: x.", screen: "next" }] })] }), us)
      .find((g) => g.id === "one_idea_per_screen")!.pass).toBe(false);
    // lesson >15min
    expect(evalGates(assembly({ lessons: [lesson("l1", { durationSec: 901 })] }), us)
      .find((g) => g.id === "lesson_result_15min")!.pass).toBe(false);
    // first lesson >15min ⇒ no day-one win
    expect(evalGates(assembly({ lessons: [lesson("l1", { durationSec: 901 })] }), us)
      .find((g) => g.id === "first_win_day1")!.pass).toBe(false);
    // a lesson with no units ⇒ no artifact
    expect(evalGates(assembly({ lessons: [lesson("l1", { unitIds: [] })] }), us)
      .find((g) => g.id === "pride_artifact")!.pass).toBe(false);
    // readability: long dense passive text ⇒ cleanShare < 0.6
    const dense = "The volumetric reconstruction of photon transport was performed by the renderer through the utilization of sophisticated techniques and methodologies.";
    const dense2 = "Additionally, the implementation was executed by practitioners utilizing contemporary computational approaches without sufficient prior investigation or preparation whatsoever.";
    expect(evalGates(assembly({ lessons: [lesson("l1", { script: [{ presenter: dense, screen: "x" }, { presenter: dense2, screen: "y" }] })] }), us)
      .find((g) => g.id === "readability_6_8")!.pass).toBe(false);
    // recall: a module whose only unit has no examples/mistakes
    const bare = unit("u1", { examples: [], mistakes: [] });
    expect(evalGates(assembly(), [bare]).find((g) => g.id === "recall_each_module")!.pass).toBe(false);
    // next step: last row ends flat
    expect(evalGates(assembly({ lessons: [lesson("l1", { script: [{ presenter: "Why? Go.", screen: "x" }, { presenter: "Content ends.", screen: "done" }] })] }), us)
      .find((g) => g.id === "next_step_at_end")!.pass).toBe(false);
    // mobile: screen row >140 chars
    expect(evalGates(assembly({ lessons: [lesson("l1", { script: [{ presenter: "Why? Go.", screen: "x".repeat(150) }, { presenter: "Next: x.", screen: "n" }] })] }), us)
      .find((g) => g.id === "mobile_format")!.pass).toBe(false);
    // glossary: ≤3 terms → optional ⇒ still passes; >3-term book ships glossary
    expect(evalGates(assembly(), us).find((g) => g.id === "glossary_3plus")!.pass).toBe(true);
  });

  it("a failing gate blocks publishAssembly with named ids; generated assembly ships its glossary", async () => {
    const { books, units, assemblies, b } = await mk();
    for (const u of units.unitsOfBook(b.id)) { u.status = "approved"; units.updateUnit(u); }
    const a = assembleCourse(books, units, assemblies, b.id);
    // sabotage: drop the closing next-step row from lesson 1
    a.lessons[0]!.script = a.lessons[0]!.script.slice(0, -1);
    expect(() => publishAssembly(books, units, assemblies, memCourseStore(), a.id)).toThrow(/EVAL_GATES:.*next_step_at_end/);
    // intact assembly publishes AND ships the built glossary
    const a2 = assembleCourse(books, units, assemblies, b.id, "T2");
    const courses = memCourseStore();
    for (const u of units.unitsOfBook(b.id)) { u.status = "approved"; units.updateUnit(u); }
    const c = publishAssembly(books, units, assemblies, courses, a2.id);
    expect(c.status).toBe("published");
    expect(c.glossary.length).toBeGreaterThan(0); // >3 new terms → glossary ships
  });
});

describe("V-1 «Оценка курса»: scored blocks", () => {
  it("cliffhanger scores on lesson boundaries; mistake_no_shame penalizes shame phrasing", () => {
    const good = evalBlocks(assembly({ lessons: [lesson("l1"), lesson("l2", { ordinal: 1 })] }), [unit("u1")]);
    expect(good.find((b) => b.id === "cliffhanger")!.score).toBe(5);
    const shame = evalBlocks(assembly(), [unit("u1", { mistakes: ["stupid mistake, you will fail"] })]);
    expect(shame.find((b) => b.id === "mistake_no_shame")!.score).toBe(0);
    const kind = evalBlocks(assembly(), [unit("u1", { mistakes: ["people often forget the second step — try again"] })]);
    expect(kind.find((b) => b.id === "mistake_no_shame")!.score).toBe(5);
  });
});

describe("V-1 «Метрики Класса» (published course)", () => {
  it("completion / first-win / D1 / portfolio share from live stores", async () => {
    const { books, units, assemblies, b } = await mk();
    for (const u of units.unitsOfBook(b.id)) { u.status = "approved"; units.updateUnit(u); }
    const courses = memCourseStore();
    const c = publishAssembly(books, units, assemblies, courses, assembleCourse(books, units, assemblies, b.id).id);
    const progress = memProgressStore(), projects = memProjectStore();
    const now = Date.now();
    // two students: s1 finishes everything fast + has a reviewed submission;
    // s2 never comes back
    enroll(courses, "s1", c.id, "us"); enroll(courses, "s2", c.id, "us");
    const e1 = courses.enrollmentOf("s1", c.id)!, e2 = courses.enrollmentOf("s2", c.id)!;
    e1.enrolledAt = now - 2 * 86400_000; e2.enrolledAt = now - 2 * 86400_000;
    for (const l of c.lessons)
      progress.put({ id: `p-${l.id}`, userId: "s1", courseId: c.id, lessonId: l.id, state: "passed", quizScore: null, positionSec: 0, updatedAt: e1.enrolledAt + 86400_000 + 3600_000 }); // day 1 + 1h after enrolling
    const proj = createProject(projects, "t1", c.id, { title: "P", brief: "b", rubric: [{ id: "r", label: "t", max: 10 }] });
    const sub = submit(projects, proj.id, "s1", "file://a.zip");
    reviewSubmission(projects, sub.id, "t1", "teacher", { r: 9 });
    const m = classMetrics(c, courses.enrollmentsByCourse(c.id), progress, projects, now);
    expect(m.enrolled).toBe(2);
    expect(m.completionRate).toBe(50); // only s1 covered all lessons
    expect(m.medianSecToFirstWin).toBe(86400 + 3600);
    expect(m.d1).toBe(50); // s1 active ≥ enrolledAt+1d
    expect(m.d7).toBeNull(); // nobody enrolled ≥7 days
    expect(m.portfolioShare).toBe(50);
    // empty course → all nulls
    const m0 = classMetrics(c, [], progress, projects, now);
    expect(m0).toEqual({ enrolled: 0, completionRate: null, medianSecToFirstWin: null, d1: null, d7: null, portfolioShare: null });
  });
});
