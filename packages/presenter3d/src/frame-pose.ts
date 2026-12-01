/**
 * Presenter pose as a pure function of the frame index.
 * The Remotion composition and the classroom player both use this, so a frame
 * in the editor matches a frame beside the lesson video.
 */
export interface PresenterPose {
  headYaw: number;
  neckPitch: number;
  /** 0 open, 1 closed. */
  blink: number;
  /** Idle mouth open, 0–1. Visemes override this when a line is known. */
  jaw: number;
}

const BLINK_EVERY_FRAMES = 4 * 30;

export function presenterPose(frame: number, fps: number): PresenterPose {
  const safeFps = Math.max(1, fps);
  const t = frame / safeFps;
  const blinkWindow = Math.max(1, Math.round((BLINK_EVERY_FRAMES / 30) * safeFps));
  const phase = ((frame % blinkWindow) + blinkWindow) % blinkWindow;
  return {
    headYaw: Math.sin(t * 1.3) * 0.12,
    neckPitch: Math.sin(t * 0.7) * 0.04,
    blink: phase < 3 ? 1 : 0,
    jaw: Math.max(0, Math.sin(t * 8)) * 0.15,
  };
}

/** 0 = eyes open, 1 = closed. Triangle over the frames after each blink mark. */
export function blinkAmount(frame: number, blinks: readonly number[], span = 4): number {
  for (const b of blinks) {
    if (frame >= b && frame < b + span) {
      const p = (frame - b) / span;
      return 1 - Math.abs(p * 2 - 1);
    }
  }
  return 0;
}

export interface PoseTarget {
  humanoid?: { getNormalizedBoneNode(name: string): { rotation: { x: number; y: number } } | null | undefined } | null;
  expressionManager?: {
    getExpression(name: string): unknown;
    setValue(name: string, value: number): void;
  } | null;
  update(dt: number): void;
}

/** Drive the humanoid from the frame. `mouth` replaces the idle jaw when a viseme track exists. */
export function applyPresenterPose(
  vrm: PoseTarget,
  frame: number,
  fps: number,
  extra?: { nod?: number; blink?: number; mouth?: Record<string, number> },
): void {
  const pose = presenterPose(frame, fps);
  const head = vrm.humanoid?.getNormalizedBoneNode("head");
  if (head) {
    head.rotation.y = pose.headYaw;
    head.rotation.x = pose.neckPitch + (extra?.nod ?? 0);
  }
  const em = vrm.expressionManager;
  if (em) {
    if (em.getExpression("blink")) em.setValue("blink", Math.max(pose.blink, extra?.blink ?? 0));
    const mouth = extra?.mouth ?? { aa: pose.jaw, ih: 0, ou: 0, ee: 0, oh: 0 };
    for (const [name, value] of Object.entries(mouth)) {
      if (em.getExpression(name)) em.setValue(name, value);
    }
  }
  vrm.update(0);
}
