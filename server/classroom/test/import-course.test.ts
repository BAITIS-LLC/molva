import { describe, it, expect } from "vitest";
import { memCourseStore } from "../src/courses";
import { memGateStore } from "../src/gates";
import { memExamStore } from "../src/exam";
import { importCourse, validateCourseFile } from "../src/import-course";

// synthetic course file — no authored material
const file = {
  format: "molva-course/1", title: "Synthetic Course", locale: "ru", subject: "game-dev",
  sections: [
    { title: "S1", lessons: [{ no: "0.1", title: "A", min: 5 }, { no: "0.2", title: "B", min: 10 }], gate: { title: "Check 0", requires: { video: true } } },
    { title: "S2", lessons: [{ title: "C", min: 15 }], gate: { title: "Check 1", requires: { images: 1 } } },
  ],
  finalGate: { afterSection: 1, title: "Final", requires: { video: true, project: true } },
  exams: [{ title: "Exam", passScore: 70, criteria: [{ id: "logic", label: "Logic", max: 50, critical: true }, { id: "look", label: "Look", max: 50 }] }],
  glossary: [{ term: "Blueprint", definition: "visual script" }],
};

describe("import-course", () => {
  it("reads course files saved under the former format name", () => {
    expect(validateCourseFile({ ...file, format: "herojan-course/1" }).title).toBe("Synthetic Course");
    expect(() => validateCourseFile({ ...file, format: "other/1" })).toThrow(/molva-course\/1/);
  });
  it("builds sections, gates, exams and lesson order from the file", () => {
    const s = { courses: memCourseStore(), gates: memGateStore(), exams: memExamStore() };
    const r = importCourse(s, "owner-1", "in", validateCourseFile(file));
    const c = s.courses.courseById(r.course.id)!;
    expect(c.status).toBe("published");
    expect(c.lessons.map((l) => l.title)).toEqual(["0.1 · A", "0.2 · B", "C"]);
    expect(c.lessons.map((l) => l.durationSec)).toEqual([300, 600, 900]);
    expect(c.sections.map((x) => x.title)).toEqual(["S1", "S2"]);
    expect(c.lessons.map((l) => c.sections.findIndex((x) => x.id === l.sectionId))).toEqual([0, 0, 1]);
    expect(r.gateIds).toHaveLength(3);
    expect(r.examIds).toHaveLength(1);
    expect(c.glossary).toHaveLength(1);
  });
  it("rejects malformed files before writing anything", () => {
    expect(() => validateCourseFile({ ...file, format: "x" })).toThrow(/format/);
    expect(() => validateCourseFile({ ...file, sections: [{ title: "S", lessons: [{ title: "L", min: 0 }] }] })).toThrow(/lesson/);
    expect(() => validateCourseFile({ ...file, finalGate: { afterSection: 9, title: "F" } })).toThrow(/finalGate/);
  });
  it("preserves lesson summary, gateTask, and criteria from lessons and section gates", () => {
    const s = { courses: memCourseStore(), gates: memGateStore(), exams: memExamStore() };
    const rich = validateCourseFile({
      ...file,
      sections: [
        {
          title: "S1",
          lessons: [
            { no: "0.1", title: "A", min: 5, summary: "Intro to viewport", gateTask: "Navigate viewport", criteria: ["Use WASD", "Focus actor"] },
            { no: "0.2", title: "B", min: 10, summary: "Place actors" },
          ],
          gate: { title: "Check 0", task: "Build small scene", acceptance: "3 meshes placed\nLighting baked", requires: { video: true } },
        },
        {
          title: "S2",
          lessons: [{ title: "C", min: 15, summary: "Materials" }],
          gate: { title: "Check 1", task: "Apply materials", criteria: ["2 materials", "No default checker"], requires: { images: 1 } },
        },
      ],
    });
    const r = importCourse(s, "owner-1", "in", rich);
    const c = s.courses.courseById(r.course.id)!;
    expect(c.lessons[0]).toMatchObject({
      title: "0.1 · A",
      summary: "Intro to viewport",
      gateTask: "Navigate viewport",
      criteria: ["Use WASD", "Focus actor"],
    });
    expect(c.lessons[1]).toMatchObject({
      title: "0.2 · B",
      summary: "Place actors",
      gateTask: "Build small scene",
      criteria: ["3 meshes placed", "Lighting baked"],
    });
    expect(c.lessons[2]).toMatchObject({
      title: "C",
      summary: "Materials",
      gateTask: "Apply materials",
      criteria: ["2 materials", "No default checker"],
    });
  });
});
