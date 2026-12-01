import { describe, expect, it } from "vitest";
import { presenterPixelBox, PRESENTER_PLATE } from "../src/placement-box";
import { blinkAmount, mouthExpression, presenterPose } from "../src/presenter-pose";
import { previewManifest } from "../src/preview-manifest";

describe("presenter pose", () => {
  it("is a pure function of the frame", () => {
    const a = presenterPose(12, 30);
    const b = presenterPose(12, 30);
    expect(b).toEqual(a);
    expect(presenterPose(13, 30)).not.toEqual(a);
    expect(a.headYaw).toBeGreaterThan(-0.2);
    expect(a.headYaw).toBeLessThan(0.2);
  });

  it("maps a viseme frame onto one mouth shape", () => {
    expect(mouthExpression(0, [])).toEqual({ aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 });
    expect(mouthExpression(8, [{ frame: 4, v: "A" }]).aa).toBeGreaterThan(0.5);
    expect(blinkAmount(5, [4])).toBeGreaterThan(0);
    expect(blinkAmount(20, [4])).toBe(0);
  });
});

describe("placement box", () => {
  it("rounds a percent rect onto the frame", () => {
    expect(presenterPixelBox({ x: 10, y: 20, w: 30, h: 40 }, 1280, 720)).toEqual({
      x: 128,
      y: 144,
      w: 384,
      h: 288,
    });
    expect(PRESENTER_PLATE).toBe("#E11D48");
  });
});

describe("preview manifest", () => {
  it("carries the editor rect into the composition", () => {
    const rect = { x: 12, y: 8, w: 22, h: 30 };
    const m = previewManifest({ rect, width: 640, height: 360, durationFrames: 30 });
    expect(m.segments[0]?.presenterRect).toEqual(rect);
    expect(m.segments[0]?.presenter).toBe("corner");
    expect(m.presenterVrm).toContain("animebase_v4_neutral.vrm");
    expect(previewManifest({ rect: null }).segments[0]?.presenter).toBe("off");
  });
});
