/**
 * V-9a «Учитель → аватар» — motion solver (очередь 10, Слава 22.10, «логика VRoid»).
 *
 * The teacher records themselves in Studio; MediaPipe (Apache-2.0, runs locally
 * in the browser) yields per-frame face blendshapes + head matrix and pose world
 * landmarks. This module turns those into a portable MotionTrack
 * (`molva-motion/1`) of ACE-bone rotations + visemes + blink, and plays a
 * track back onto any PresenterRig (VRM via three-vrm, or ACE-GLB).
 *
 * Pure TypeScript, no three.js / MediaPipe dependency → unit-testable.
 * Privacy: only numbers (rotations, weights) leave the recorder — never video
 * frames or landmarks of the teacher's face geometry.
 *
 * Coordinates: MediaPipe world landmarks (metres, hips origin, x → image right
 * = subject's left when facing the camera, y down, z toward camera negative)
 * are converted to three.js (y up, avatar faces +z): (x, −y, −z).
 */
import { VISEME_KEYS, type Euler, type PresenterRig, type VisemeWeights } from "./rig";

// ---------- vectors & quaternions ----------
export type V3 = { x: number; y: number; z: number };
export type Quat = { x: number; y: number; z: number; w: number };
const v = (x: number, y: number, z: number): V3 => ({ x, y, z });
const sub = (a: V3, b: V3): V3 => v(a.x - b.x, a.y - b.y, a.z - b.z);
const mid = (a: V3, b: V3): V3 => v((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
const len = (a: V3) => Math.hypot(a.x, a.y, a.z);
const norm = (a: V3): V3 => { const l = len(a) || 1; return v(a.x / l, a.y / l, a.z / l); };
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V3, b: V3): V3 => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);

/** Shortest rotation taking unit vector `a` onto unit vector `b`. */
export function quatFromUnitVectors(a: V3, b: V3): Quat {
  const r = dot(a, b) + 1;
  if (r < 1e-6) { // opposite: rotate 180° around any axis ⟂ a
    const axis = Math.abs(a.x) > Math.abs(a.z) ? v(-a.y, a.x, 0) : v(0, -a.z, a.y);
    const n = norm(axis);
    return { x: n.x, y: n.y, z: n.z, w: 0 };
  }
  const c = cross(a, b);
  const q = { x: c.x, y: c.y, z: c.z, w: r };
  const l = Math.hypot(q.x, q.y, q.z, q.w);
  return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l };
}
export const quatMul = (a: Quat, b: Quat): Quat => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});
export const quatInv = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
export const rotate = (q: Quat, p: V3): V3 => {
  const r = quatMul(quatMul(q, { ...p, w: 0 }), quatInv(q));
  return v(r.x, r.y, r.z);
};

/** Quaternion → Euler in three.js default order XYZ (radians). */
export function eulerXYZ(q: Quat): Euler {
  const { x, y, z, w } = q;
  const m11 = 1 - 2 * (y * y + z * z), m12 = 2 * (x * y - z * w), m13 = 2 * (x * z + y * w);
  const m22 = 1 - 2 * (x * x + z * z), m23 = 2 * (y * z - x * w);
  const m32 = 2 * (y * z + x * w), m33 = 1 - 2 * (x * x + y * y);
  const ey = Math.asin(Math.max(-1, Math.min(1, m13)));
  if (Math.abs(m13) < 0.9999999) return { x: Math.atan2(-m23, m33), y: ey, z: Math.atan2(-m12, m11) };
  return { x: Math.atan2(m32, m22), y: ey, z: 0 };
}

/** Euler (XYZ, from a column-major 4×4 rotation matrix as MediaPipe returns). */
export function eulerFromMatrix(m: number[]): Euler {
  // column-major: m[0] m[4] m[8] / m[1] m[5] m[9] / m[2] m[6] m[10]
  const m11 = m[0] ?? 1, m12 = m[4] ?? 0, m13 = m[8] ?? 0, m22 = m[5] ?? 1, m23 = m[9] ?? 0, m32 = m[6] ?? 0, m33 = m[10] ?? 1;
  const ey = Math.asin(Math.max(-1, Math.min(1, m13)));
  if (Math.abs(m13) < 0.9999999) return { x: Math.atan2(-m23, m33), y: ey, z: Math.atan2(-m12, m11) };
  return { x: Math.atan2(m32, m22), y: ey, z: 0 };
}

// ---------- inputs (structural views of MediaPipe results) ----------
export interface Landmark { x: number; y: number; z: number; visibility?: number }
export interface FaceInput {
  /** ARKit-style blendshape scores 0..1 (FaceLandmarker outputFaceBlendshapes). */
  blendshapes: Record<string, number>;
  /** facialTransformationMatrixes[0].data — column-major 4×4. */
  matrix?: number[];
}
export interface PoseInput { world: Landmark[] } // PoseLandmarker worldLandmarks[0], 33 points

/** MediaPipe pose indices we use. */
export const POSE = { lShoulder: 11, rShoulder: 12, lElbow: 13, rElbow: 14, lWrist: 15, rWrist: 16, lHip: 23, rHip: 24 } as const;
const MIN_VIS = 0.5;
const toThree = (l: Landmark): V3 => v(l.x, -l.y, -l.z);
const clamp01 = (n: number) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));
const clampAngle = (e: Euler, max: number): Euler => ({ x: Math.max(-max, Math.min(max, e.x)), y: Math.max(-max, Math.min(max, e.y)), z: Math.max(-max, Math.min(max, e.z)) });

// ---------- face ----------
export interface FacePose { visemes: VisemeWeights; blink: number; head: Euler }
/** Blendshapes → five VRM visemes + blink; head rotation from the transform matrix (clamped to ±45°). */
export function solveFace(f: FaceInput): FacePose {
  const s = (k: string) => clamp01(f.blendshapes[k] ?? 0);
  const jaw = s("jawOpen");
  const smile = (s("mouthSmileLeft") + s("mouthSmileRight")) / 2;
  const stretch = (s("mouthStretchLeft") + s("mouthStretchRight")) / 2;
  const visemes: VisemeWeights = {
    aa: clamp01(jaw * 1.2 - s("mouthFunnel") * 0.5),
    oh: clamp01(s("mouthFunnel") * 1.1 + jaw * 0.2),
    ou: clamp01(s("mouthPucker") * 1.2),
    ee: clamp01(smile * 0.6 + stretch * 0.6),
    ih: clamp01(stretch * 0.4 + jaw * 0.3 * (1 - s("mouthFunnel"))),
  };
  const blink = clamp01((s("eyeBlinkLeft") + s("eyeBlinkRight")) / 2);
  const raw = f.matrix && f.matrix.length >= 11 ? eulerFromMatrix(f.matrix) : { x: 0, y: 0, z: 0 };
  return { visemes, blink, head: clampAngle(raw, Math.PI / 4) };
}

// ---------- pose ----------
/** Bone rotations (ACE names → Euler) for spine and arms; arms with low visibility are omitted. */
export function solvePose(p: PoseInput): Record<string, Euler> {
  const out: Record<string, Euler> = {};
  const L = (i: number) => p.world[i];
  const ls = L(POSE.lShoulder), rs = L(POSE.rShoulder), lh = L(POSE.lHip), rh = L(POSE.rHip);
  if (!ls || !rs || !lh || !rh) return out;
  // spine: hips-mid → shoulders-mid vs up, plus twist from the shoulder line
  const sMid = mid(toThree(ls), toThree(rs)), hMid = mid(toThree(lh), toThree(rh));
  const lean = quatFromUnitVectors(v(0, 1, 0), norm(sub(sMid, hMid)));
  const shoulderLine = norm(sub(toThree(ls), toThree(rs))); // avatar's left = +x at rest
  const twistLocal = rotate(quatInv(lean), shoulderLine);
  const twist = quatFromUnitVectors(v(1, 0, 0), norm(v(twistLocal.x, 0, twistLocal.z)));
  const spineQ = quatMul(lean, twist);
  out.Spine = clampAngle(eulerXYZ(spineQ), Math.PI / 4);
  const inv = quatInv(spineQ);
  const arm = (side: "l" | "r") => {
    const sh = side === "l" ? ls : rs, el = L(side === "l" ? POSE.lElbow : POSE.rElbow), wr = L(side === "l" ? POSE.lWrist : POSE.rWrist);
    if (!el || !wr || (sh.visibility ?? 1) < MIN_VIS || (el.visibility ?? 1) < MIN_VIS) return;
    const rest = v(side === "l" ? 1 : -1, 0, 0);
    const upperDir = norm(rotate(inv, sub(toThree(el), toThree(sh))));
    const qUpper = quatFromUnitVectors(rest, upperDir);
    out[side === "l" ? "LeftArm" : "RightArm"] = eulerXYZ(qUpper);
    if ((wr.visibility ?? 1) < MIN_VIS) return;
    const lowerDir = norm(rotate(quatInv(qUpper), rotate(inv, sub(toThree(wr), toThree(el)))));
    out[side === "l" ? "LeftForeArm" : "RightForeArm"] = eulerXYZ(quatFromUnitVectors(rest, lowerDir));
  };
  arm("l"); arm("r");
  return out;
}

// ---------- smoothing: One-Euro filter (Casiez et al. 2012) ----------
export class OneEuro {
  private xPrev: number | null = null; private dxPrev = 0;
  constructor(private minCutoff = 1.2, private beta = 0.02, private dCutoff = 1) {}
  private static alpha(cutoff: number, dt: number) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(x: number, dt: number): number {
    if (this.xPrev === null || dt <= 0) { this.xPrev = x; return x; }
    const dx = (x - this.xPrev) / dt;
    const edx = this.dxPrev + OneEuro.alpha(this.dCutoff, dt) * (dx - this.dxPrev);
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    const out = this.xPrev + OneEuro.alpha(cutoff, dt) * (x - this.xPrev);
    this.xPrev = out; this.dxPrev = edx;
    return out;
  }
}

// ---------- track ----------
export const MOTION_FORMAT = "molva-motion/1" as const;
/** Tracks recorded before the rename; read as the current format. */
export const LEGACY_MOTION_FORMATS: readonly string[] = ["herojan-motion/1"];
export interface MotionFrame { t: number; bones: Record<string, Euler>; visemes: VisemeWeights; blink: number }
export interface MotionTrack { format: typeof MOTION_FORMAT; fps: number; durationSec: number; frames: MotionFrame[] }
export const MAX_TRACK_SEC = 30 * 60; // 30-minute lesson cap

/** Relaxed presenter pose used until the camera sees the arms (never a T-pose on screen). */
export const RELAXED_POSE: Record<string, Euler> = {
  LeftArm: { x: 0, y: 0, z: -1.2 }, RightArm: { x: 0, y: 0, z: 1.2 },
  LeftForeArm: { x: 0, y: 0, z: -0.15 }, RightForeArm: { x: 0, y: 0, z: 0.15 },
};

/** Records solved frames at a fixed fps with One-Euro smoothing on every channel. */
export class MotionRecorder {
  private frames: MotionFrame[] = [];
  private filters = new Map<string, OneEuro>();
  private lastT: number | null = null;
  constructor(readonly fps = 30) {}
  private f(key: string, x: number, dt: number) {
    let fl = this.filters.get(key);
    if (!fl) { fl = new OneEuro(); this.filters.set(key, fl); }
    return fl.filter(x, dt);
  }
  /** Add one detection result at time `t` (seconds from the recording start). Frames closer than 1/fps are dropped. */
  push(t: number, face: FaceInput | null, pose: PoseInput | null): boolean {
    if (!Number.isFinite(t) || t < 0 || t > MAX_TRACK_SEC) return false;
    if (this.lastT !== null && t - this.lastT < 1 / this.fps - 1e-6) return false;
    const dt = this.lastT === null ? 1 / this.fps : t - this.lastT;
    this.lastT = t;
    const prev = this.frames.at(-1);
    const fp = face ? solveFace(face) : null;
    const rawBones: Record<string, Euler> = { ...(prev?.bones ?? RELAXED_POSE), ...(pose ? solvePose(pose) : {}) };
    if (fp) { rawBones.Head = { x: fp.head.x * 0.6, y: fp.head.y * 0.6, z: fp.head.z * 0.6 }; rawBones.Neck = { x: fp.head.x * 0.4, y: fp.head.y * 0.4, z: fp.head.z * 0.4 }; }
    const bones: Record<string, Euler> = {};
    for (const [b, e] of Object.entries(rawBones)) bones[b] = { x: this.f(b + ".x", e.x, dt), y: this.f(b + ".y", e.y, dt), z: this.f(b + ".z", e.z, dt) };
    const vis = fp?.visemes ?? prev?.visemes ?? { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
    const visemes = Object.fromEntries(VISEME_KEYS.map((k) => [k, clamp01(vis[k])])) as VisemeWeights; // mouth: no smoothing lag
    this.frames.push({ t, bones, visemes, blink: fp ? fp.blink : 0 });
    return true;
  }
  track(): MotionTrack { return { format: MOTION_FORMAT, fps: this.fps, durationSec: this.frames.at(-1)?.t ?? 0, frames: this.frames.slice() }; }
}

/** Validate an untrusted track (upload from Studio): format, fps, monotonic time, finite bounded numbers. */
export function validateTrack(x: unknown): { ok: true; track: MotionTrack } | { ok: false; error: string } {
  const t = x as MotionTrack;
  if (!t || (t.format !== MOTION_FORMAT && !LEGACY_MOTION_FORMATS.includes(t.format))) return { ok: false, error: "BAD_FORMAT" };
  if (t.format !== MOTION_FORMAT) t.format = MOTION_FORMAT;
  if (!Number.isFinite(t.fps) || t.fps < 1 || t.fps > 60) return { ok: false, error: "BAD_FPS" };
  if (!Array.isArray(t.frames) || t.frames.length === 0 || t.frames.length > MAX_TRACK_SEC * 60) return { ok: false, error: "BAD_FRAMES" };
  let last = -1;
  for (const f of t.frames) {
    if (!f || !Number.isFinite(f.t) || f.t <= last || f.t > MAX_TRACK_SEC) return { ok: false, error: "BAD_TIME" };
    last = f.t;
    for (const e of Object.values(f.bones ?? {})) if (![e?.x, e?.y, e?.z].every((n) => Number.isFinite(n) && Math.abs(n as number) <= 2 * Math.PI)) return { ok: false, error: "BAD_BONE" };
    for (const k of VISEME_KEYS) { const w = f.visemes?.[k]; if (!Number.isFinite(w) || (w as number) < 0 || (w as number) > 1) return { ok: false, error: "BAD_VISEME" }; }
    if (!Number.isFinite(f.blink) || f.blink < 0 || f.blink > 1) return { ok: false, error: "BAD_BLINK" };
  }
  return { ok: true, track: t };
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Interpolated frame at `tSec` (clamped to the track). */
export function motionFrameAt(track: MotionTrack, tSec: number): MotionFrame {
  const fr = track.frames;
  if (fr.length === 0) return { t: tSec, bones: {}, visemes: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 }, blink: 0 };
  if (tSec <= fr[0]!.t) return fr[0]!;
  if (tSec >= fr.at(-1)!.t) return fr.at(-1)!;
  let lo = 0, hi = fr.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (fr[m]!.t <= tSec) lo = m; else hi = m; }
  const a = fr[lo]!, b = fr[hi]!, k = (tSec - a.t) / (b.t - a.t);
  const bones: Record<string, Euler> = {};
  for (const name of new Set([...Object.keys(a.bones), ...Object.keys(b.bones)])) {
    const ea = a.bones[name] ?? b.bones[name]!, eb = b.bones[name] ?? ea;
    bones[name] = { x: lerp(ea.x, eb.x, k), y: lerp(ea.y, eb.y, k), z: lerp(ea.z, eb.z, k) };
  }
  const visemes = Object.fromEntries(VISEME_KEYS.map((key) => [key, lerp(a.visemes[key], b.visemes[key], k)])) as VisemeWeights;
  return { t: tSec, bones, visemes, blink: lerp(a.blink, b.blink, k) };
}

/** Drive a PresenterRig (VRM or ACE) with one motion frame. */
export function applyMotion(rig: PresenterRig, f: MotionFrame): void {
  rig.setVisemes(f.visemes);
  rig.setBlink(f.blink);
  for (const [bone, e] of Object.entries(f.bones)) rig.setBoneRotation(bone, e);
}
