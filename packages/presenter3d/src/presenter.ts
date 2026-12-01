/**
 * L2b timeline driver — consumes the render manifest's animation timeline
 * (viseme/blink/gesture events in frames) and drives a PresenterRig.
 */
import { VISEME_KEYS, VISEME_MAP, type PresenterRig, type VisemeWeights, type Euler } from "./rig";

export interface Timeline {
  visemes: { frame: number; v: string }[];
  blinks: number[];               // blink start frames
  gestures: { frame: number; durationFrames: number; name: string }[];
  fps: number;
}

const BLINK_FRAMES = 4; // ~130ms at 30fps
const FADE = 3;         // viseme crossfade window (frames)

/** Active viseme weights at `frame` with a short fade-in per event. */
export function visemeWeightsAt(events: Timeline["visemes"], frame: number): VisemeWeights {
  const w: VisemeWeights = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
  let active: { frame: number; v: string } | null = null;
  for (const e of events) { if (e.frame <= frame) active = e; else break; }
  if (!active) return w;
  const key = VISEME_MAP[active.v];
  if (!key) return w; // M/X → closed/rest
  w[key] = Math.min(1, (frame - active.frame + 1) / FADE);
  return w;
}

export const blinkAt = (blinks: number[], frame: number): number => {
  for (const b of blinks) {
    const d = frame - b;
    if (d >= 0 && d < BLINK_FRAMES) return Math.sin((d / (BLINK_FRAMES - 1)) * Math.PI);
  }
  return 0;
};

const deg = (d: number) => (d * Math.PI) / 180;

/** Gesture name → bone rotations (ACE names, radians) at phase 0..1. */
export function gesturePose(name: string, phase: number): Record<string, Euler> {
  const s = Math.sin(phase * Math.PI); // ease in-out
  switch (name) {
    case "point": return { RightArm: { x: deg(-70) * s, y: 0, z: deg(-20) * s }, RightForeArm: { x: deg(-10) * s, y: 0, z: 0 } };
    case "wave":  return { RightArm: { x: 0, y: 0, z: deg(140) * s }, RightForeArm: { x: 0, y: 0, z: deg(30) * s * Math.sin(phase * 4 * Math.PI) } };
    case "nod":   return { Neck: { x: deg(12) * s, y: 0, z: 0 }, Head: { x: deg(6) * s, y: 0, z: 0 } };
    default:      return {};
  }
}

/** Drive the rig for one frame of the timeline. */
export function applyFrame(rig: PresenterRig, tl: Timeline, frame: number): void {
  rig.setVisemes(visemeWeightsAt(tl.visemes, frame));
  rig.setBlink(blinkAt(tl.blinks, frame));
  for (const g of tl.gestures) {
    if (frame < g.frame || frame >= g.frame + g.durationFrames) continue;
    const phase = (frame - g.frame) / g.durationFrames;
    for (const [bone, e] of Object.entries(gesturePose(g.name, phase))) rig.setBoneRotation(bone, e);
  }
}

/** All five canonical slots are reachable from the L2 alphabet. */
export const reachableVisemes = () => VISEME_KEYS.filter((k) => Object.values(VISEME_MAP).includes(k));

export {
  type BoneProportions,
  DEFAULT_BONE_PROPORTIONS,
  applyBoneProportions,
  clampBoneProportions,
  type LecturerPoseId,
  type PosePresetId,
  type ExpressionOverrides,
  LECTURER_POSES,
  getLecturerPoseBones,
  applyLecturerPose,
  discoverModelExpressions,
  applyExpressionWeights,
  type StageLightingPresetId,
  type StagePresetId,
  STAGE_LIGHTING_PRESETS,
  getStageLightingPreset,
  type CameraFraming,
  DEFAULT_CAMERA_FRAMING,
  computeCameraTransform,
} from "./character-studio";

