/**
 * ACE-GLB ↔ humanoid rig mapping — ace-rig-convention.md v2 (§3, §7).
 * ACE bone names are canonical; the adapter maps them 1:1 onto VRM humanoid
 * bones so one PresenterRig contract drives either asset family.
 */

/** VRM humanoid bone names we drive (VRM 0.x/1.0 shared vocabulary). */
export const HUMANOID_BONES = [
  "hips", "spine", "chest", "upperChest", "neck", "head",
  "leftShoulder", "leftUpperArm", "leftLowerArm", "leftHand",
  "rightShoulder", "rightUpperArm", "rightLowerArm", "rightHand",
  "leftUpperLeg", "leftLowerLeg", "leftFoot", "leftToes",
  "rightUpperLeg", "rightLowerLeg", "rightFoot", "rightToes",
] as const;
export type HumanoidBone = (typeof HUMANOID_BONES)[number];

/** ACE canonical name → VRM humanoid bone (convention §3 chain order). */
export const ACE_TO_VRM: Record<string, HumanoidBone> = {
  Hips: "hips",
  Spine: "spine",
  Spine1: "chest",
  Spine2: "upperChest",
  Neck: "neck",
  Head: "head",
  LeftShoulder: "leftShoulder", LeftArm: "leftUpperArm", LeftForeArm: "leftLowerArm", LeftHand: "leftHand",
  RightShoulder: "rightShoulder", RightArm: "rightUpperArm", RightForeArm: "rightLowerArm", RightHand: "rightHand",
  LeftUpLeg: "leftUpperLeg", LeftLeg: "leftLowerLeg", LeftFoot: "leftFoot", LeftToeBase: "leftToes",
  RightUpLeg: "rightUpperLeg", RightLeg: "rightLowerLeg", RightFoot: "rightFoot", RightToeBase: "rightToes",
};

/** Mandatory ACE skeleton (§3) — fail-closed validation (§7). */
export const ACE_REQUIRED = Object.keys(ACE_TO_VRM);

export function validateAceSkeleton(boneNames: string[]): { ok: boolean; missing: string[] } {
  const missing = ACE_REQUIRED.filter((b) => !boneNames.includes(b));
  return { ok: missing.length === 0, missing };
}

/** GLB has no VRM extensions → rig is ACE; presence of `vrm.humanoid` → VRM path. */
export const isAceRig = (vrmHumanoid: unknown) => !vrmHumanoid;
