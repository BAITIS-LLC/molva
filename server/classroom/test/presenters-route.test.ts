import { describe, expect, it } from "vitest";
import { handlePresenters, memPresenterStore } from "../src/presenters";

const ctx = (body: Record<string, unknown>, isTeacher = false) => ({
  method: "PUT",
  path: "/courses/c1/presenter",
  body,
  user: { id: "owner" },
  isTeacher,
  ownsCourse: () => true,
  store: memPresenterStore(),
});

describe("presenter routes", () => {
  it("leaves a presetId update to the legacy course preset handler", () => {
    expect(handlePresenters(ctx({ presetId: "school-formal" }))).toBeNull();
  });

  it("keeps profile links on the profile route", () => {
    const res = handlePresenters(ctx({ profileId: "missing" }, true));
    expect(res?.status).toBe(404);
    expect(res?.body).toEqual({ error: "NOT_FOUND" });
  });
});
