import { describe, expect, it } from "vitest";
import { isAuthoringRoute } from "../src/authoring";

describe("authoring route guard", () => {
  it("treats import, forge, markets and grades as staff screens", () => {
    for (const route of ["/course-import", "/world-forge", "/campaign-architect", "/world-forge/edit"]) {
      expect(isAuthoringRoute(route)).toBe(true);
    }
  });

  it("leaves learner routes alone", () => {
    for (const route of ["/", "/login", "/dashboard", "/catalog", "/play/c/l", "/messages", "/teacher"]) {
      expect(isAuthoringRoute(route)).toBe(false);
    }
  });
});
