import { describe, expect, it } from "vitest";
import { createProject, memProjectStore, portfolio, reviewSubmission, submit } from "../src/projects";

describe("study projects", () => {
  it("brief → submit → rubric-clamped review → portfolio", () => {
    const ps = memProjectStore();
    const p = createProject(ps, "teacher", "c1", {
      title: "Poster", brief: "Make a poster about water.",
      rubric: [{ id: "content", label: "Content", max: 10 }, { id: "design", label: "Design", max: 5 }],
    });
    const s = submit(ps, p.id, "student", "file://poster.png", "done");
    const { total, pct } = reviewSubmission(ps, s.id, "teacher", "teacher", { content: 99, design: 4 }, "nice"); // 99 clamps to 10
    expect(total).toBe(14); expect(pct).toBe(93);
    reviewSubmission(ps, s.id, "peer", "peer", { content: 5, design: 5 });
    const pf = portfolio(ps, "student");
    expect(pf).toHaveLength(1);
    expect(pf[0]!.bestReview!.pct).toBe(93); // teacher review ranks best
    expect(pf[0]!.reviews).toBe(2);
  });
});
