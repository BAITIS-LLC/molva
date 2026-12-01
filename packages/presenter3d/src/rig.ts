/**
 * PresenterRig — one contract for a VRM avatar (three-vrm) or an ACE-GLB
 * skeleton. Consumes the render-manifest timeline (L2): visemes, blinks,
 * gestures. Viseme source per convention: face morphs → else jaw bone.
 */

import { ACE_TO_VRM } from "./ace-map";

export interface Euler { x: number; y: number; z: number }
export interface BoneNode { name: string; rotation: Euler }
export interface MorphMesh {
  morphTargetDictionary?: Record<string, number> | undefined;
  morphTargetInfluences?: number[] | undefined;
}
export interface RigNodes {
  bones: Map<string, BoneNode>;     // by canonical ACE name
  faceMesh?: MorphMesh | undefined; // mesh carrying viseme morphs
}

/** The five canonical viseme slots (three-vrm expression names). */
export type VisemeKey = "aa" | "ih" | "ou" | "ee" | "oh";
export type VisemeWeights = Record<VisemeKey, number>;

/** Manifest viseme (L2 alphabet) → VRM expression key. M/X close the mouth. */
export const VISEME_MAP: Record<string, VisemeKey | null> = {
  A: "aa", I: "ih", U: "ou", E: "ee", O: "oh", M: null, X: null,
};
export const VISEME_KEYS: VisemeKey[] = ["aa", "ih", "ou", "ee", "oh"];

export interface PresenterRig {
  setVisemes(w: VisemeWeights): void;
  setBlink(w: number): void;
  /** euler in radians, ACE bone names; impl maps to its own skeleton. */
  setBoneRotation(aceBone: string, e: Euler): void;
  update(dtSec: number): void;
}

const ZERO: VisemeWeights = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };

/** Minimal structural view of a three-vrm VRM (no hard dep at runtime). */
export interface VrmLike {
  expressionManager?: { setValue(name: string, weight: number): void } | undefined;
  humanoid?: { getNormalizedBoneNode(name: string): BoneNode | null | undefined } | undefined;
  update(dtSec: number): void;
}

/** three-vrm path: visemes → expressions, bones → normalized humanoid. */
export function vrmRig(vrm: VrmLike): PresenterRig {
  return {
    setVisemes(w) {
      for (const k of VISEME_KEYS) vrm.expressionManager?.setValue(k, w[k] ?? 0);
    },
    setBlink(w) { vrm.expressionManager?.setValue("blink", w); },
    setBoneRotation(aceBone, e) {
      const node = vrm.humanoid?.getNormalizedBoneNode((ACE_TO_VRM[aceBone] ?? aceBone) as never);
      if (node) { node.rotation.x = e.x; node.rotation.y = e.y; node.rotation.z = e.z; }
    },
    update(dt) { vrm.update(dt); },
  };
}

/**
 * ACE-GLB path: visemes via face morphs named after the canonical slots when
 * present, else a jaw-open rotation on Head/Jaw; bones addressed directly by
 * canonical ACE names (already normalized by E-04).
 */
export function aceRig(nodes: RigNodes): PresenterRig & { visemeSource: "morphs" | "jaw" } {
  const morphIdx = nodes.faceMesh?.morphTargetDictionary;
  const useMorphs = !!morphIdx && VISEME_KEYS.some((k) => morphIdx[k] !== undefined);
  const jaw = nodes.bones.get("Jaw") ?? nodes.bones.get("Head");
  return {
    visemeSource: useMorphs ? "morphs" : "jaw",
    setVisemes(w) {
      if (useMorphs && nodes.faceMesh?.morphTargetInfluences && morphIdx) {
        for (const k of VISEME_KEYS) {
          const i = morphIdx[k];
          if (i !== undefined) nodes.faceMesh.morphTargetInfluences[i] = w[k];
        }
        return;
      }
      // Jaw fallback: openness = strongest vowel weight, ~25° max.
      const open = Math.max(w.aa, w.oh) * 0.6 + Math.max(w.ih, w.ou, w.ee) * 0.3;
      if (jaw) jaw.rotation.x = open * (Math.PI / 7);
    },
    setBlink(_w) { /* ACE eyelid morphs land with the model — L2b keeps blink on the 2D overlay until then */ },
    setBoneRotation(aceBone, e) {
      const b = nodes.bones.get(aceBone);
      if (b) { b.rotation.x = e.x; b.rotation.y = e.y; b.rotation.z = e.z; }
    },
    update(_dt) { /* skeleton is static-scene driven; nothing per-frame yet */ },
  };
}

export const zeroVisemes = (): VisemeWeights => ({ ...ZERO });
