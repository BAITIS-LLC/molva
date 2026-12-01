import { describe, expect, it } from "vitest";
import { applyPresenterPose, presenterPose } from "../src/frame-pose";

describe("shared presenter pose", () => {
  it("is the same pose for the same frame", () => {
    expect(presenterPose(12, 30)).toEqual(presenterPose(12, 30));
    expect(presenterPose(12, 30).headYaw).not.toBe(presenterPose(13, 30).headYaw);
  });

  it("writes the head from the frame and not from a clock", () => {
    const head = { rotation: { x: 0, y: 0 } };
    const set = new Map<string, number>();
    applyPresenterPose({
      humanoid: { getNormalizedBoneNode: () => head },
      expressionManager: {
        getExpression: () => ({}),
        setValue: (name, value) => set.set(name, value),
      },
      update: () => {},
    }, 12, 30);
    expect(head.rotation.y).toBeCloseTo(presenterPose(12, 30).headYaw, 5);
    expect(set.get("aa")).toBeCloseTo(presenterPose(12, 30).jaw, 5);
  });
});
