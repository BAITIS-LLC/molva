import { describe, expect, it } from "vitest";
import { campContent, currentBrief, disciplineOfCourse, isoWeek, jamBrief, listDisciplines, warmupBrief } from "../src/disciplines";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 18, 9); // Wed 18 Nov 2026

describe("creative disciplines: content", () => {
  it("covers the creative-industry disciplines, each with 8 skills and 4 critique lenses", () => {
    const all = listDisciplines();
    expect(all.map((d) => d.id)).toEqual(["game-design", "game-engines", "3d-art", "animation", "visual-design", "sound-design", "storytelling"]);
    for (const d of all) {
      expect(d.skills).toHaveLength(8);
      expect(d.lenses).toHaveLength(4);
      expect(new Set(d.skills.map((s) => s.id)).size).toBe(8);
    }
  });

  it("every question has four different options and the key points at one of them", () => {
    for (const d of listDisciplines()) {
      const c = campContent(d.id);
      const qs = [...c.drills.flatMap((x) => x.questions), ...c.stars.flatMap((s) => s.quickDrillQuestions), ...c.bossBlueprints.flatMap((b) => b.phases), ...c.duelQuestions];
      expect(qs.length).toBeGreaterThan(50);
      for (const q of qs) {
        expect(q.options, q.prompt).toHaveLength(4);
        expect(new Set(q.options).size, q.prompt).toBe(4);
        expect(q.correctIndex).toBeGreaterThanOrEqual(0);
        expect(q.correctIndex).toBeLessThan(4);
        expect(q.prompt.length).toBeGreaterThan(10);
      }
      expect(new Set(c.drills.flatMap((x) => x.questions).map((q) => q.id)).size).toBe(c.drills.flatMap((x) => x.questions).length);
    }
  });

  it("the right answer is not always in the same place, and stays put between calls", () => {
    for (const d of listDisciplines()) {
      const qs = campContent(d.id).drills.flatMap((x) => x.questions);
      const perSlot = [0, 1, 2, 3].map((i) => qs.filter((q) => q.correctIndex === i).length);
      expect(Math.max(...perSlot), `${d.id} ${perSlot}`).toBeLessThan(qs.length * 0.5);
      expect(perSlot.filter((n) => n > 0).length).toBe(4);
    }
    expect(campContent("animation")).toBe(campContent("animation"));
  });

  it("one dummy per mechanic, each with at least three questions; a hint never gives the option away", () => {
    for (const d of listDisciplines()) {
      const c = campContent(d.id);
      expect(c.drills.map((x) => x.mechanicType).sort()).toEqual(["cloze", "explorable", "formula_blitz", "matching", "order"]);
      for (const drill of c.drills) {
        expect(drill.questions.length, `${d.id} ${drill.mechanicType}`).toBeGreaterThanOrEqual(3);
        for (const q of drill.questions) expect(q.options).not.toContain(q.hint);
      }
      expect(c.bossBlueprints[0]!.phases.map((p) => p.phase)).toEqual([1, 2, 3]);
      expect(c.duelQuestions).toHaveLength(6);
    }
  });

  it("the skill map is a tree with one open root; nothing is mastered by default", () => {
    for (const d of listDisciplines()) {
      const stars = campContent(d.id).stars;
      const ids = new Set(stars.map((s) => s.id));
      expect(stars.filter((s) => s.prereqIds.length === 0)).toHaveLength(1);
      for (const [i, s] of stars.entries()) {
        expect(s.defaultMasteryPct).toBe(0);
        expect(s.defaultStatus).toBe(s.prereqIds.length ? "locked" : "in_progress");
        // prerequisites come earlier in the list: no cycles
        for (const p of s.prereqIds) expect(stars.findIndex((x) => x.id === p)).toBeLessThan(i);
        for (const u of s.unlocksIds) { expect(ids.has(u)).toBe(true); expect(stars.find((x) => x.id === u)!.prereqIds).toContain(s.id); }
        expect(s.quickDrillQuestions).toHaveLength(3);
      }
    }
  });
});

describe("creative disciplines: which course teaches what", () => {
  it("reads the discipline or subject tag, in any spelling of the known subjects", () => {
    expect(disciplineOfCourse({ curriculumTags: { subject: "unreal-engine" } })).toBe("game-engines");
    expect(disciplineOfCourse({ curriculumTags: { subject: "Sound Design" } })).toBe("sound-design");
    expect(disciplineOfCourse({ curriculumTags: { subject: "blender" } })).toBe("3d-art");
    expect(disciplineOfCourse({ curriculumTags: { subject: "math", discipline: "animation" } })).toBe("animation");
    expect(disciplineOfCourse({ curriculumTags: { subject: "math" } })).toBeNull();
    expect(disciplineOfCourse({ curriculumTags: {} })).toBeNull();
    expect(disciplineOfCourse(undefined)).toBeNull();
  });
});

describe("practice briefs", () => {
  it("the warm-up is the same for everyone on a day and changes over the days", () => {
    const a = warmupBrief("3d-art", T0), b = warmupBrief("3d-art", T0 + 5 * 3600e3);
    expect(b).toEqual(a);
    expect(a.id).toBe("warmup:3d-art:2026-11-18");
    expect(a.constraint && a.twist && a.deliverable).toBeTruthy();
    const prompts = new Set(Array.from({ length: 30 }, (_, i) => warmupBrief("3d-art", T0 + i * DAY).prompt + warmupBrief("3d-art", T0 + i * DAY).twist));
    expect(prompts.size).toBeGreaterThan(15);
  });

  it("the jam lasts an ISO week", () => {
    expect(isoWeek(Date.UTC(2026, 0, 1))).toBe("2026-W01");
    expect(isoWeek(Date.UTC(2027, 0, 1))).toBe("2026-W53");
    expect(isoWeek(Date.UTC(2024, 11, 30))).toBe("2025-W01");
    const mon = Date.UTC(2026, 10, 16), sun = Date.UTC(2026, 10, 22, 23);
    expect(jamBrief("storytelling", mon).id).toBe(jamBrief("storytelling", sun).id);
    expect(jamBrief("storytelling", sun + 2 * 3600e3).id).not.toBe(jamBrief("storytelling", sun).id);
  });

  it("only the current brief can be answered", () => {
    const today = warmupBrief("animation", T0);
    expect(currentBrief(today.id, T0)?.id).toBe(today.id);
    expect(currentBrief(today.id, T0 + DAY)).toBeNull();
    expect(currentBrief("warmup:cooking:2026-11-18", T0)).toBeNull();
    expect(currentBrief("nonsense", T0)).toBeNull();
    expect(currentBrief(jamBrief("animation", T0).id, T0 + DAY)?.kind).toBe("jam");
  });
});
