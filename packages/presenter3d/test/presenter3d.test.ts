import { describe, expect, it } from "vitest";
import {
  ACE_REQUIRED, ACE_TO_VRM, HUMANOID_BONES, aceRig, applyFrame, blinkAt,
  gesturePose, reachableVisemes, validateAceSkeleton, visemeWeightsAt, vrmRig,
  type BoneNode, type VrmLike,
} from "../src/index";

const bone = (name: string): BoneNode => ({ name, rotation: { x: 0, y: 0, z: 0 } });
const aceBones = () => new Map(ACE_REQUIRED.concat("Jaw").map((n) => [n, bone(n)]));

describe("ACE ↔ humanoid map", () => {
  it("covers the mandatory skeleton 1:1 with valid VRM bone names", () => {
    expect(ACE_REQUIRED).toHaveLength(22);
    for (const [ace, vrm] of Object.entries(ACE_TO_VRM)) {
      expect(ACE_REQUIRED).toContain(ace);
      expect(HUMANOID_BONES).toContain(vrm);
    }
    expect(ACE_TO_VRM.Spine2).toBe("upperChest");
    expect(ACE_TO_VRM.RightToeBase).toBe("rightToes");
  });
  it("validate is fail-closed on missing bones", () => {
    expect(validateAceSkeleton(ACE_REQUIRED).ok).toBe(true);
    expect(validateAceSkeleton(ACE_REQUIRED.slice(1)).missing).toEqual(["Hips"]);
  });
});

describe("timeline → rig", () => {
  const tl = {
    fps: 30,
    visemes: [{ frame: 0, v: "A" }, { frame: 10, v: "I" }, { frame: 20, v: "X" }],
    blinks: [15],
    gestures: [{ frame: 0, durationFrames: 30, name: "point" }],
  };
  it("maps the L2 alphabet onto aa/ih/ou/ee/oh with a fade-in", () => {
    expect(reachableVisemes()).toHaveLength(5);
    expect(visemeWeightsAt(tl.visemes, 0).aa).toBeCloseTo(1 / 3);
    expect(visemeWeightsAt(tl.visemes, 5).aa).toBe(1);
    expect(visemeWeightsAt(tl.visemes, 12).ih).toBe(1);
    expect(visemeWeightsAt(tl.visemes, 25)).toEqual({ aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 }); // X=rest
  });
  it("blink envelope + gesture poses at mid-phase", () => {
    expect(blinkAt(tl.blinks, 16)).toBeCloseTo(Math.sin(Math.PI / 3), 5);
    const p = gesturePose("point", 0.5);
    expect(p.RightArm!.x).toBeLessThan(0);
    expect(gesturePose("nod", 0.5).Neck!.x).toBeGreaterThan(0);
  });
  it("vrmRig routes visemes to expressions and bones to humanoid", () => {
    const expr = new Map<string, number>();
    const nodes = new Map<string, BoneNode>();
    const vrm: VrmLike = {
      expressionManager: { setValue: (n, w) => { expr.set(n, w); } },
      humanoid: { getNormalizedBoneNode: (n) => { const b = bone(n); nodes.set(n, b); return b; } },
      update: () => {},
    };
    applyFrame(vrmRig(vrm), tl, 5);
    expect(expr.get("aa")).toBe(1);
    expect(nodes.get("rightUpperArm")!.rotation.x).toBeLessThan(0);
  });
  it("aceRig prefers morphs, else falls back to jaw rotation", () => {
    const morphs = aceRig({
      bones: aceBones(),
      faceMesh: { morphTargetDictionary: { aa: 0, ih: 1 }, morphTargetInfluences: [0, 0] },
    });
    expect(morphs.visemeSource).toBe("morphs");
    morphs.setVisemes({ aa: 0.8, ih: 0, ou: 0, ee: 0, oh: 0 });
    const bones2 = aceBones();
    const jawRig = aceRig({ bones: bones2 });
    expect(jawRig.visemeSource).toBe("jaw");
    jawRig.setVisemes({ aa: 1, ih: 0, ou: 0, ee: 0, oh: 0 });
    expect(bones2.get("Jaw")!.rotation.x).toBeGreaterThan(0);
  });
});
