import { describe, expect, it } from "vitest";
import {
  solvePose, solveFace, quatFromUnitVectors, eulerXYZ, eulerFromMatrix, OneEuro, MotionRecorder,
  validateTrack, motionFrameAt, applyMotion, POSE, MOTION_FORMAT, type Landmark, type MotionTrack,
} from "../src/mocap";
import type { PresenterRig } from "../src/rig";

const deg = (r: number) => (r * 180) / Math.PI;
/** MediaPipe world landmarks (y down, z toward camera negative), 33 points, hips at origin. */
const pose = (over: Partial<Record<number, Landmark>>): Landmark[] => {
  const w: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.1 }));
  const base: Record<number, Landmark> = {
    [POSE.lShoulder]: { x: 0.2, y: -0.45, z: 0, visibility: 1 }, [POSE.rShoulder]: { x: -0.2, y: -0.45, z: 0, visibility: 1 },
    [POSE.lHip]: { x: 0.1, y: 0, z: 0, visibility: 1 }, [POSE.rHip]: { x: -0.1, y: 0, z: 0, visibility: 1 },
  };
  for (const [i, l] of Object.entries({ ...base, ...over })) w[Number(i)] = l as Landmark;
  return w;
};
const tPose = pose({
  [POSE.lElbow]: { x: 0.45, y: -0.45, z: 0, visibility: 1 }, [POSE.lWrist]: { x: 0.7, y: -0.45, z: 0, visibility: 1 },
  [POSE.rElbow]: { x: -0.45, y: -0.45, z: 0, visibility: 1 }, [POSE.rWrist]: { x: -0.7, y: -0.45, z: 0, visibility: 1 },
});
const armsDown = pose({
  [POSE.lElbow]: { x: 0.2, y: -0.15, z: 0, visibility: 1 }, [POSE.lWrist]: { x: 0.2, y: 0.15, z: 0, visibility: 1 },
  [POSE.rElbow]: { x: -0.2, y: -0.15, z: 0, visibility: 1 }, [POSE.rWrist]: { x: -0.2, y: 0.15, z: 0, visibility: 1 },
});

describe("V-9a mocap solver", () => {
  it("quaternion helpers: unit-vector rotation and XYZ euler", () => {
    const q = quatFromUnitVectors({ x: 1, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    expect(deg(eulerXYZ(q).z)).toBeCloseTo(-90, 3);
    const opp = quatFromUnitVectors({ x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 });
    expect(Math.abs(opp.w)).toBeLessThan(1e-6); // 180°
  });
  it("T-pose → spine and arms at rest", () => {
    const b = solvePose({ world: tPose });
    for (const k of ["Spine", "LeftArm", "RightArm", "LeftForeArm", "RightForeArm"]) {
      expect(Math.abs(b[k]!.x) + Math.abs(b[k]!.y) + Math.abs(b[k]!.z)).toBeLessThan(1e-6);
    }
  });
  it("arms down → upper arms rotate −90° (left) / +90° (right) around z; forearms straight", () => {
    const b = solvePose({ world: armsDown });
    expect(deg(b.LeftArm!.z)).toBeCloseTo(-90, 3);
    expect(deg(b.RightArm!.z)).toBeCloseTo(90, 3);
    expect(Math.abs(b.LeftForeArm!.z)).toBeLessThan(1e-6);
  });
  it("bent elbow → forearm rotates relative to the upper arm", () => {
    const b = solvePose({ world: pose({
      [POSE.lElbow]: { x: 0.45, y: -0.45, z: 0, visibility: 1 }, [POSE.lWrist]: { x: 0.45, y: -0.7, z: 0, visibility: 1 }, // forearm up
    }) });
    expect(deg(b.LeftForeArm!.z)).toBeCloseTo(90, 3);
  });
  it("low-visibility arm is omitted (kept as is), never guessed", () => {
    const b = solvePose({ world: pose({ [POSE.lElbow]: { x: 0.2, y: -0.15, z: 0, visibility: 0.2 }, [POSE.lWrist]: { x: 0.2, y: 0.15, z: 0, visibility: 1 } }) });
    expect(b.LeftArm).toBeUndefined();
  });
  it("face: blendshapes → visemes/blink in 0..1, head yaw from the matrix, clamped ±45°", () => {
    const yaw = (a: number) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
    expect(deg(eulerFromMatrix(yaw(Math.PI / 6)).y)).toBeCloseTo(30, 3);
    const f = solveFace({ blendshapes: { jawOpen: 0.8, eyeBlinkLeft: 1, eyeBlinkRight: 1, mouthPucker: 5 }, matrix: yaw(Math.PI / 6) });
    expect(f.visemes.aa).toBeGreaterThan(0.8);
    expect(f.visemes.ou).toBe(1); // clamped
    expect(f.blink).toBe(1);
    expect(deg(f.head.y)).toBeCloseTo(30, 3);
    expect(deg(solveFace({ blendshapes: {}, matrix: yaw(Math.PI / 2 - 0.01) }).head.y)).toBeCloseTo(45, 3);
  });
  it("One-Euro smoothing reduces jitter on a still signal", () => {
    const f = new OneEuro();
    const out: number[] = [];
    for (let i = 0; i < 60; i++) out.push(f.filter(i % 2 ? 0.1 : -0.1, 1 / 30));
    const tail = out.slice(30);
    expect(Math.max(...tail) - Math.min(...tail)).toBeLessThan(0.1); // raw swing is 0.2
  });
  it("recorder: fixed fps, head split into Neck/Head, a valid molva-motion/1 track", () => {
    const r = new MotionRecorder(30);
    let pushed = 0;
    for (let i = 0; i < 90; i++) if (r.push(i / 60, { blendshapes: { jawOpen: 0.5 } }, { world: armsDown })) pushed++;
    expect(pushed).toBe(45); // 60 Hz input → 30 fps track
    expect(r.push(-1, null, null)).toBe(false);
    const tr = r.track();
    expect(tr.format).toBe(MOTION_FORMAT);
    expect(validateTrack(tr).ok).toBe(true);
    const last = tr.frames.at(-1)!;
    expect(deg(last.bones.LeftArm!.z)).toBeCloseTo(-90, 0);
    expect(last.bones.Head).toBeDefined();
    expect(last.visemes.aa).toBeGreaterThan(0.5);
  });
  it("before the camera sees the arms the presenter stands relaxed, not in a T-pose", () => {
    const r = new MotionRecorder(30);
    r.push(0, { blendshapes: {} }, null);
    const f = r.track().frames[0]!;
    expect(deg(f.bones.LeftArm!.z)).toBeLessThan(-60);
    expect(deg(f.bones.RightArm!.z)).toBeGreaterThan(60);
  });
  it("validateTrack rejects malformed or hostile tracks", () => {
    const ok: MotionTrack = { format: MOTION_FORMAT, fps: 30, durationSec: 0.1, frames: [{ t: 0, bones: {}, visemes: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 }, blink: 0 }] };
    expect(validateTrack(ok).ok).toBe(true);
    expect(validateTrack({ ...ok, format: "x" })).toEqual({ ok: false, error: "BAD_FORMAT" });
    const legacy = validateTrack({ ...ok, format: "herojan-motion/1" });
    expect(legacy.ok && legacy.track.format).toBe(MOTION_FORMAT);
    expect(validateTrack({ ...ok, fps: 500 })).toEqual({ ok: false, error: "BAD_FPS" });
    expect(validateTrack({ ...ok, frames: [ok.frames[0], ok.frames[0]] })).toEqual({ ok: false, error: "BAD_TIME" });
    expect(validateTrack({ ...ok, frames: [{ ...ok.frames[0]!, bones: { Head: { x: NaN, y: 0, z: 0 } } }] })).toEqual({ ok: false, error: "BAD_BONE" });
    expect(validateTrack({ ...ok, frames: [{ ...ok.frames[0]!, visemes: { ...ok.frames[0]!.visemes, aa: 2 } }] })).toEqual({ ok: false, error: "BAD_VISEME" });
  });
  it("playback: interpolation between frames and applyMotion drives the rig", () => {
    const tr: MotionTrack = { format: MOTION_FORMAT, fps: 30, durationSec: 1, frames: [
      { t: 0, bones: { Head: { x: 0, y: 0, z: 0 } }, visemes: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 }, blink: 0 },
      { t: 1, bones: { Head: { x: 0, y: 1, z: 0 } }, visemes: { aa: 1, ih: 0, ou: 0, ee: 0, oh: 0 }, blink: 1 },
    ] };
    const f = motionFrameAt(tr, 0.25);
    expect(f.bones.Head!.y).toBeCloseTo(0.25);
    expect(f.visemes.aa).toBeCloseTo(0.25);
    expect(motionFrameAt(tr, 5).t).toBe(1);
    const calls: string[] = [];
    const rig: PresenterRig = { setVisemes: () => calls.push("v"), setBlink: () => calls.push("b"), setBoneRotation: (n) => calls.push(n), update: () => {} };
    applyMotion(rig, f);
    expect(calls).toEqual(["v", "b", "Head"]);
  });
});
