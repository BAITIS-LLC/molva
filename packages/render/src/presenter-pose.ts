/**
 * Presenter pose as a pure function of the frame index.
 * The pose itself lives in presenter3d so the classroom player uses the same one.
 * Headless Remotion renders must not read THREE.Clock or performance.now().
 */

export { presenterPose, blinkAmount, applyPresenterPose, type PresenterPose } from "@saitory/presenter3d";

import type { GestureMark, Viseme, VisemeEvent } from "./visemes";

const MOUTH: Record<Viseme, Record<string, number>> = {
  A: { aa: 0.85, ih: 0, ou: 0, ee: 0, oh: 0 },
  I: { aa: 0, ih: 0.75, ou: 0, ee: 0.25, oh: 0 },
  U: { aa: 0, ih: 0, ou: 0.85, ee: 0, oh: 0 },
  E: { aa: 0, ih: 0.15, ou: 0, ee: 0.8, oh: 0 },
  O: { aa: 0.1, ih: 0, ou: 0.1, ee: 0, oh: 0.8 },
  M: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 },
  X: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 },
};

/** Mouth blendshapes for this frame, from the precomputed viseme track. */
export function mouthExpression(frame: number, events: readonly VisemeEvent[]): Record<string, number> {
  let v: Viseme = "X";
  for (const e of events) {
    if (e.frame > frame) break;
    v = e.v;
  }
  return { ...MOUTH[v] };
}

export function gestureAt(frame: number, gestures: readonly GestureMark[]): GestureMark | null {
  for (const g of gestures) {
    if (frame >= g.frame && frame < g.frame + g.durationFrames) return g;
  }
  return null;
}

/** Nod pitches the neck; the value depends only on the frame. */
export function nodPitch(frame: number, gestures: readonly GestureMark[]): number {
  const g = gestureAt(frame, gestures);
  if (!g || g.name !== "nod" || g.durationFrames <= 0) return 0;
  return Math.sin(((frame - g.frame) / g.durationFrames) * Math.PI) * 0.18;
}
