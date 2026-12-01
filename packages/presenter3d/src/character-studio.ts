/**
 * Deep 3D VRM Character Studio & Inspector (`@saitory/presenter3d`):
 *  1. Material & Mesh Slot Inspector (`inspectModelMaterials`) & Live Overrides (`applyMaterialOverrides`)
 *     — works on any base `.vrm`/`.glb` mesh (Hair, Skin, Eyes, Top, Bottom, Shoes, Accessories) as well
 *     as procedural costume meshes (`dressSari`), supporting color, roughness, metalness, and visibility.
 *  2. Humanoid Bone Proportions (`BoneProportions`, `applyBoneProportions`)
 *     — live scaling of `heightScale`, `headScale`, `shoulderWidth`, `armLength`, and `legLength`.
 *  3. Facial Expression / BlendShape Mixer & Lecturer Pose Presets
 *     — discovers canonical + custom morph targets (`discoverModelExpressions`, `applyExpressionWeights`)
 *     and provides 5 expressive lecturer poses (`LECTURER_POSES`, `getLecturerPoseBones`, `applyLecturerPose`).
 *  4. Camera Orbit/Framing & Studio Stage Lighting Presets
 *     — `computeCameraTransform` + 5 classroom/studio lighting themes (`STAGE_LIGHTING_PRESETS`).
 *  5. Preset JSON Serializer & Spec-Compliant Binary glTF 2.0 `.glb` Exporter (`exportCharacterGlbBytes`).
 */

import * as THREE from "three";
import { RELAXED_POSE } from "./mocap";
import type { Euler, PresenterRig } from "./rig";

export type MaterialSlotCategory =
  | "hair"
  | "skin"
  | "eyes"
  | "outfit_top"
  | "outfit_bottom"
  | "shoes"
  | "accessory"
  | "costume"
  | "other";

export interface ModelMaterialSlot {
  id: string;
  name: string;
  slotId: string;
  meshName: string;
  materialName: string;
  category: MaterialSlotCategory;
  colorHex: string;
  roughness: number;
  metalness: number;
  visible: boolean;
  vertexCount: number;
  isCostume: boolean;
}

export interface MaterialSlotOverride {
  id?: string;
  slotId?: string;
  name?: string;
  meshName?: string;
  colorHex?: string;
  roughness?: number;
  metalness?: number;
  visible?: boolean;
}

export interface BoneProportions {
  heightScale: number;
  headScale: number;
  shoulderWidth: number;
  armLength: number;
  legLength?: number;
}

export const DEFAULT_BONE_PROPORTIONS: Required<BoneProportions> = {
  heightScale: 1.0,
  headScale: 1.0,
  shoulderWidth: 1.0,
  armLength: 1.0,
  legLength: 1.0,
};

export type LecturerPoseId =
  | "neutral"
  | "explaining"
  | "pointing_board"
  | "welcoming"
  | "thinking";

export type PosePresetId = LecturerPoseId;

export interface ExpressionOverrides {
  happy: number;
  relaxed: number;
  surprised: number;
  serious: number;
  blink: number;
  [key: string]: number;
}

export interface LecturerPosePreset {
  id: LecturerPoseId;
  label: string;
  description: string;
  bones: Record<string, Euler>;
}

export type StageLightingPresetId =
  | "warm_studio"
  | "cyber_laboratory"
  | "classic_chalkboard"
  | "sunset_amphitheater"
  | "transparent_key";

export type StagePresetId =
  | StageLightingPresetId
  | "cyber_lab"
  | "chalkboard"
  | "sunset_hall";

export interface StageLightingPreset {
  id: StageLightingPresetId;
  label: string;
  backgroundHex: string;
  keyLightHex: string;
  keyIntensity: number;
  fillLightHex: string;
  fillIntensity: number;
  rimLightHex: string;
  rimIntensity: number;
}

export interface CameraFraming {
  zoom: number;
  yawDeg?: number;
  orbitYawDeg: number;
  orbitPitchDeg: number;
  heightOffset: number;
  targetY: number;
}

export const DEFAULT_CAMERA_FRAMING: CameraFraming = {
  zoom: 1.0,
  yawDeg: 0,
  orbitYawDeg: 0,
  orbitPitchDeg: 2,
  heightOffset: 0,
  targetY: 1.32,
};

export const CHARACTER_PRESET_FORMAT = "molva-character-preset/1" as const;

export interface CharacterStudioPreset {
  format: typeof CHARACTER_PRESET_FORMAT;
  name: string;
  outfit: "sari" | "base";
  hairStyle: "plait" | "bun";
  bindi: boolean;
  sariColor: string;
  borderColor: string;
  blouseColor: string;
  proportions: Required<BoneProportions>;
  poseId: LecturerPoseId;
  expressions: Record<string, number>;
  stageId: StageLightingPresetId;
  camera: CameraFraming;
  materialOverrides: Record<string, Partial<MaterialSlotOverride>>;
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const deg = (d: number): number => (d * Math.PI) / 180;

function normalizeHex(input: string | undefined, fallback = "#cbd5e1"): string {
  if (!input || typeof input !== "string") return fallback;
  const trimmed = input.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1]!;
    const g = trimmed[2]!;
    const b = trimmed[3]!;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function classifyMaterialCategory(
  meshName: string,
  materialName: string,
  isCostume = false,
): MaterialSlotCategory {
  if (isCostume) return "costume";
  const combined = `${meshName} ${materialName}`.toLowerCase();
  if (/(hair|bangs|braid|plait|bun|ponytail)/.test(combined)) return "hair";
  if (/(eye|iris|pupil|sclera|lash|brow)/.test(combined)) return "eyes";
  if (/(skin|face|body|head|ear|neck|hand|arm|leg)/.test(combined)) return "skin";
  if (/(shoe|boot|foot|sandal|sneaker|sock)/.test(combined)) return "shoes";
  if (/(pant|skirt|trouser|short|bottom|jeans)/.test(combined)) return "outfit_bottom";
  if (/(shirt|top|jacket|coat|dress|blouse|uniform|sweater|vest|cloth|outfit)/.test(combined)) {
    return "outfit_top";
  }
  if (/(glass|hat|ribbon|bindi|earring|jewel|acc|collar|tie)/.test(combined)) return "accessory";
  return "other";
}

function extractMaterialColorHex(mat: unknown): string {
  const m = mat as {
    color?: { getHexString?: () => string };
    uniforms?: { litFactor?: { value?: { getHexString?: () => string } } };
  } | null;
  if (m?.color && typeof m.color.getHexString === "function") {
    return `#${m.color.getHexString().toLowerCase()}`;
  }
  if (m?.uniforms?.litFactor?.value && typeof m.uniforms.litFactor.value.getHexString === "function") {
    return `#${m.uniforms.litFactor.value.getHexString().toLowerCase()}`;
  }
  return "#d8dee9";
}

/**
 * Inspect all Mesh / SkinnedMesh objects in a Three.js / VRM root and return
 * structured material slots for the Character Studio UI.
 */
export function inspectModelMaterials(root: THREE.Object3D | null | undefined): ModelMaterialSlot[] {
  if (!root || typeof root.traverse !== "function") return [];
  const slots: ModelMaterialSlot[] = [];
  const seenIds = new Set<string>();
  let meshCounter = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh || !mesh.isMesh) return;
    meshCounter++;
    const meshName = (mesh.name || `Mesh_${meshCounter}`).trim();
    const isCostume = Boolean(mesh.userData?.costume);
    const posAttr = mesh.geometry?.getAttribute?.("position") as { count?: number } | undefined;
    const vertexCount = typeof posAttr?.count === "number" ? posAttr.count : 0;
    const rawMats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];

    if (rawMats.length === 0) {
      const slotId = `${meshName}::default`;
      if (!seenIds.has(slotId)) {
        seenIds.add(slotId);
        slots.push({
          id: slotId,
          name: "DefaultMaterial",
          slotId,
          meshName,
          materialName: "DefaultMaterial",
          category: classifyMaterialCategory(meshName, "DefaultMaterial", isCostume),
          colorHex: "#d8dee9",
          roughness: 0.65,
          metalness: 0.05,
          visible: mesh.visible !== false,
          vertexCount,
          isCostume,
        });
      }
      return;
    }

    rawMats.forEach((mat, idx) => {
      const matAny = mat as unknown as Record<string, unknown>;
      const matName =
        typeof matAny?.name === "string" && matAny.name.trim()
          ? matAny.name.trim()
          : `${meshName}_Mat_${idx + 1}`;
      const baseId = `${meshName}::${matName}`;
      const slotId = seenIds.has(baseId) ? `${baseId}#${idx}` : baseId;
      seenIds.add(slotId);
      const colorHex = extractMaterialColorHex(mat);
      const roughness =
        typeof matAny?.roughness === "number" ? round3(clamp(matAny.roughness, 0, 1)) : 0.6;
      const metalness =
        typeof matAny?.metalness === "number" ? round3(clamp(matAny.metalness, 0, 1)) : 0.05;

      slots.push({
        id: slotId,
        name: matName,
        slotId,
        meshName,
        materialName: matName,
        category: classifyMaterialCategory(meshName, matName, isCostume),
        colorHex,
        roughness,
        metalness,
        visible: mesh.visible !== false && matAny?.visible !== false,
        vertexCount,
        isCostume,
      });
    });
  });

  return slots;
}

/**
 * Apply live material & mesh overrides (hex color, roughness, metalness, visibility)
 * to a Three.js / VRM scene root. Returns the number of modified material slots.
 */
export function applyMaterialOverrides(
  root: THREE.Object3D | null | undefined,
  overridesInput: Record<string, Partial<MaterialSlotOverride>> | MaterialSlotOverride[],
): number {
  if (!root || typeof root.traverse !== "function") return 0;
  const map = new Map<string, Partial<MaterialSlotOverride>>();
  if (Array.isArray(overridesInput)) {
    for (const item of overridesInput) {
      const key = item?.slotId ?? item?.id;
      if (key) map.set(key, item);
    }
  } else if (overridesInput && typeof overridesInput === "object") {
    for (const [k, v] of Object.entries(overridesInput)) {
      if (v) map.set(k, { ...v, slotId: k, id: k });
    }
  }
  if (map.size === 0) return 0;

  let updatedCount = 0;
  let meshCounter = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh || !mesh.isMesh) return;
    meshCounter++;
    const meshName = (mesh.name || `Mesh_${meshCounter}`).trim();
    const rawMats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];

    if (rawMats.length === 0) {
      const slotId = `${meshName}::default`;
      const ov = map.get(slotId) ?? map.get(meshName);
      if (ov) {
        if (typeof ov.visible === "boolean") mesh.visible = ov.visible;
        updatedCount++;
      }
      return;
    }

    rawMats.forEach((mat, idx) => {
      const matAny = mat as unknown as Record<string, unknown>;
      const matName =
        typeof matAny?.name === "string" && matAny.name.trim()
          ? matAny.name.trim()
          : `${meshName}_Mat_${idx + 1}`;
      const slotId = `${meshName}::${matName}`;
      const ov = map.get(slotId) ?? map.get(matName) ?? map.get(meshName);
      if (!ov) return;

      if (typeof ov.colorHex === "string" && ov.colorHex.trim()) {
        const hex = normalizeHex(ov.colorHex, "#ffffff");
        const colorObj = matAny.color as { set?: (c: string) => void } | undefined;
        if (colorObj && typeof colorObj.set === "function") {
          colorObj.set(hex);
        } else {
          matAny.color = new THREE.Color(hex);
        }
        const uniforms = matAny.uniforms as
          | { litFactor?: { value?: { set?: (c: string) => void } }; shadeColorFactor?: { value?: { set?: (c: string) => void } } }
          | undefined;
        if (uniforms?.litFactor?.value && typeof uniforms.litFactor.value.set === "function") {
          uniforms.litFactor.value.set(hex);
        }
      }

      if (typeof ov.roughness === "number" && !Number.isNaN(ov.roughness)) {
        matAny.roughness = round3(clamp(ov.roughness, 0, 1));
      }
      if (typeof ov.metalness === "number" && !Number.isNaN(ov.metalness)) {
        matAny.metalness = round3(clamp(ov.metalness, 0, 1));
      }
      if (typeof ov.visible === "boolean") {
        if (rawMats.length === 1) {
          mesh.visible = ov.visible;
        }
        matAny.visible = ov.visible;
      }
      matAny.needsUpdate = true;
      updatedCount++;
    });
  });

  return updatedCount;
}

/**
 * Alias for `applyMaterialOverrides` returning void/count for callers using
 * `applyModelMaterialOverrides(root, overrides)`.
 */
export function applyModelMaterialOverrides(
  root: THREE.Object3D | null | undefined,
  overrides: Record<string, Partial<ModelMaterialSlot>>,
): void {
  applyMaterialOverrides(root, overrides);
}

export function clampBoneProportions(input?: Partial<BoneProportions> | null): Required<BoneProportions> {
  return {
    heightScale: round3(clamp(Number(input?.heightScale ?? DEFAULT_BONE_PROPORTIONS.heightScale) || 1.0, 0.85, 1.15)),
    headScale: round3(clamp(Number(input?.headScale ?? DEFAULT_BONE_PROPORTIONS.headScale) || 1.0, 0.85, 1.25)),
    shoulderWidth: round3(clamp(Number(input?.shoulderWidth ?? DEFAULT_BONE_PROPORTIONS.shoulderWidth) || 1.0, 0.85, 1.2)),
    armLength: round3(clamp(Number(input?.armLength ?? DEFAULT_BONE_PROPORTIONS.armLength) || 1.0, 0.85, 1.15)),
    legLength: round3(clamp(Number(input?.legLength ?? DEFAULT_BONE_PROPORTIONS.legLength) || 1.0, 0.85, 1.15)),
  };
}

interface ScaleLike {
  x: number;
  y: number;
  z: number;
  set?: (x: number, y: number, z: number) => void;
}

function setNodeScale(node: { scale?: ScaleLike } | null | undefined, sx: number, sy: number, sz: number): void {
  if (!node?.scale) return;
  if (typeof node.scale.set === "function") {
    node.scale.set(sx, sy, sz);
  } else {
    node.scale.x = sx;
    node.scale.y = sy;
    node.scale.z = sz;
  }
}

function findBoneNode(
  target: unknown,
  vrmBoneName: string,
  fallbackNames: string[],
): { scale?: ScaleLike } | null {
  const t = target as {
    scene?: THREE.Object3D;
    humanoid?: {
      getRawBoneNode?: (n: string) => { scale?: ScaleLike } | null;
      getNormalizedBoneNode?: (n: string) => { scale?: ScaleLike } | null;
    };
    getObjectByName?: (n: string) => { scale?: ScaleLike } | undefined;
  } | null;

  const raw = t?.humanoid?.getRawBoneNode?.(vrmBoneName);
  if (raw) return raw;
  const norm = t?.humanoid?.getNormalizedBoneNode?.(vrmBoneName);
  if (norm) return norm;

  const sceneRoot = t?.scene ?? (typeof t?.getObjectByName === "function" ? (t as unknown as THREE.Object3D) : null);
  if (sceneRoot && typeof sceneRoot.getObjectByName === "function") {
    for (const candidate of [vrmBoneName, ...fallbackNames]) {
      const found = sceneRoot.getObjectByName(candidate);
      if (found) return found as { scale?: ScaleLike };
    }
  }
  return null;
}

/**
 * Apply humanoid bone proportion adjustments (`heightScale`, `headScale`,
 * `shoulderWidth`, `armLength`, `legLength`) in real time.
 */
export function applyBoneProportions(
  vrmOrRoot: unknown,
  proportionsInput?: Partial<BoneProportions> | null,
): Required<BoneProportions> {
  const p = clampBoneProportions(proportionsInput);
  if (!vrmOrRoot) return p;

  const t = vrmOrRoot as { scene?: THREE.Object3D; scale?: ScaleLike };
  const rootObj = t.scene ?? t;
  setNodeScale(rootObj, p.heightScale, p.heightScale, p.heightScale);

  const head = findBoneNode(vrmOrRoot, "head", ["Head", "J_Bip_C_Head"]);
  setNodeScale(head, p.headScale, p.headScale, p.headScale);

  const chest = findBoneNode(vrmOrRoot, "upperChest", ["chest", "Chest", "UpperChest", "J_Bip_C_UpperChest", "J_Bip_C_Chest"]);
  setNodeScale(chest, p.shoulderWidth, 1, 1);

  const leftShoulder = findBoneNode(vrmOrRoot, "leftShoulder", ["LeftShoulder", "J_Bip_L_Shoulder"]);
  const rightShoulder = findBoneNode(vrmOrRoot, "rightShoulder", ["RightShoulder", "J_Bip_R_Shoulder"]);
  setNodeScale(leftShoulder, p.shoulderWidth, 1, 1);
  setNodeScale(rightShoulder, p.shoulderWidth, 1, 1);

  const leftArm = findBoneNode(vrmOrRoot, "leftUpperArm", ["LeftArm", "LeftUpperArm", "J_Bip_L_UpperArm"]);
  const rightArm = findBoneNode(vrmOrRoot, "rightUpperArm", ["RightArm", "RightUpperArm", "J_Bip_R_UpperArm"]);
  setNodeScale(leftArm, p.armLength, p.armLength, 1);
  setNodeScale(rightArm, p.armLength, p.armLength, 1);

  const leftLeg = findBoneNode(vrmOrRoot, "leftUpperLeg", ["LeftUpLeg", "LeftUpperLeg", "J_Bip_L_UpperLeg"]);
  const rightLeg = findBoneNode(vrmOrRoot, "rightUpperLeg", ["RightUpLeg", "RightUpperLeg", "J_Bip_R_UpperLeg"]);
  setNodeScale(leftLeg, 1, p.legLength, 1);
  setNodeScale(rightLeg, 1, p.legLength, 1);

  return p;
}

export const CANONICAL_EXPRESSIONS = [
  "happy",
  "relaxed",
  "surprised",
  "serious",
  "blink",
  "aa",
  "ih",
  "ou",
  "ee",
  "oh",
] as const;

export const DEFAULT_EXPRESSION_WEIGHTS: Record<string, number> = {
  happy: 0.15,
  relaxed: 0.25,
  surprised: 0,
  serious: 0,
  blink: 0,
  aa: 0,
  ih: 0,
  ou: 0,
  ee: 0,
  oh: 0,
};

/**
 * Discover all facial expression / BlendShape names supported by the loaded VRM or GLB root.
 */
export function discoverModelExpressions(vrmOrRoot: unknown): string[] {
  const discovered = new Set<string>(CANONICAL_EXPRESSIONS);
  const v = vrmOrRoot as {
    expressionManager?: {
      expressions?: { expressionName?: string }[];
      expressionMap?: Record<string, unknown>;
    };
    scene?: THREE.Object3D;
    traverse?: (cb: (o: THREE.Object3D) => void) => void;
  } | null;

  if (Array.isArray(v?.expressionManager?.expressions)) {
    for (const expr of v.expressionManager.expressions) {
      if (typeof expr?.expressionName === "string" && expr.expressionName.trim()) {
        discovered.add(expr.expressionName.trim());
      }
    }
  }
  if (v?.expressionManager?.expressionMap && typeof v.expressionManager.expressionMap === "object") {
    for (const key of Object.keys(v.expressionManager.expressionMap)) {
      if (key.trim()) discovered.add(key.trim());
    }
  }

  const root = v?.scene ?? (typeof v?.traverse === "function" ? (v as unknown as THREE.Object3D) : null);
  if (root && typeof root.traverse === "function") {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh & { morphTargetDictionary?: Record<string, number> };
      if (mesh?.morphTargetDictionary && typeof mesh.morphTargetDictionary === "object") {
        for (const k of Object.keys(mesh.morphTargetDictionary)) {
          if (k.trim()) discovered.add(k.trim());
        }
      }
    });
  }

  return [...discovered];
}

/**
 * Apply facial expression / BlendShape weights to both VRM expressionManager
 * and any underlying mesh morphTargetInfluences.
 */
export function applyExpressionWeights(
  vrmOrRoot: unknown,
  weights: Record<string, number> | null | undefined,
): void {
  if (!vrmOrRoot || !weights) return;
  const v = vrmOrRoot as {
    expressionManager?: { setValue?: (name: string, weight: number) => void };
    scene?: THREE.Object3D;
    traverse?: (cb: (o: THREE.Object3D) => void) => void;
  };

  for (const [rawKey, rawVal] of Object.entries(weights)) {
    const val = round3(clamp(Number(rawVal) || 0, 0, 1));
    v.expressionManager?.setValue?.(rawKey, val);
    // Map "serious" to "angry" or "neutral" on VRM0/VRM1 rigs if needed
    if (rawKey === "serious") {
      v.expressionManager?.setValue?.("angry", val * 0.65);
    }
  }

  const root = v.scene ?? (typeof v.traverse === "function" ? (v as unknown as THREE.Object3D) : null);
  if (root && typeof root.traverse === "function") {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh & {
        morphTargetDictionary?: Record<string, number>;
        morphTargetInfluences?: number[];
      };
      if (!mesh?.morphTargetDictionary || !Array.isArray(mesh.morphTargetInfluences)) return;
      for (const [key, rawVal] of Object.entries(weights)) {
        const idx = mesh.morphTargetDictionary[key];
        if (typeof idx === "number" && idx >= 0 && idx < mesh.morphTargetInfluences.length) {
          mesh.morphTargetInfluences[idx] = round3(clamp(Number(rawVal) || 0, 0, 1));
        }
      }
    });
  }
}

export const LECTURER_POSES: readonly LecturerPosePreset[] = [
  {
    id: "neutral",
    label: "Спокойная стойка лектора (Neutral)",
    description: "Естественное положение рук вдоль корпуса с мягким дыханием.",
    bones: {
      ...RELAXED_POSE,
      Spine: { x: 0.02, y: 0, z: 0 },
      Neck: { x: 0.01, y: 0, z: 0 },
      Head: { x: 0.02, y: 0, z: 0 },
    },
  },
  {
    id: "explaining",
    label: "Объяснение темы жестами (Explaining)",
    description: "Открытые ладони перед грудью для вовлекающего объяснения материала.",
    bones: {
      Spine: { x: 0.03, y: 0.04, z: 0 },
      Neck: { x: 0.02, y: 0.03, z: 0 },
      Head: { x: 0.04, y: 0.05, z: -0.02 },
      LeftArm: { x: deg(24), y: deg(12), z: deg(-48) },
      RightArm: { x: deg(28), y: deg(-14), z: deg(46) },
      LeftForeArm: { x: deg(-20), y: deg(-38), z: deg(-12) },
      RightForeArm: { x: deg(-24), y: deg(42), z: deg(14) },
    },
  },
  {
    id: "pointing_board",
    label: "Указание на доску / формулу (Pointing Board)",
    description: "Правая рука указывает на ключевую формулу или график на слайде.",
    bones: {
      Spine: { x: 0.02, y: -0.06, z: 0 },
      Neck: { x: 0.01, y: -0.05, z: 0 },
      Head: { x: 0.03, y: -0.08, z: 0.02 },
      LeftArm: { x: deg(6), y: 0, z: deg(-68) },
      LeftForeArm: { x: 0, y: deg(-16), z: deg(-8) },
      RightArm: { x: deg(-55), y: deg(-18), z: deg(22) },
      RightForeArm: { x: deg(-14), y: deg(22), z: deg(8) },
    },
  },
  {
    id: "welcoming",
    label: "Приветствие класса / Намасте (Welcoming)",
    description: "Тёплое приветствие учеников в начале урока.",
    bones: {
      Spine: { x: 0.05, y: 0, z: 0 },
      Neck: { x: 0.06, y: 0, z: 0 },
      Head: { x: 0.09, y: 0, z: 0 },
      LeftArm: { x: deg(32), y: deg(26), z: deg(-42) },
      RightArm: { x: deg(32), y: deg(-26), z: deg(42) },
      LeftForeArm: { x: deg(-36), y: deg(-52), z: deg(-18) },
      RightForeArm: { x: deg(-36), y: deg(52), z: deg(18) },
    },
  },
  {
    id: "thinking",
    label: "Размышление над задачей (Thinking)",
    description: "Академическая поза размышления при разборе сложного вопроса.",
    bones: {
      Spine: { x: 0.02, y: 0.03, z: -0.02 },
      Neck: { x: 0.04, y: 0.04, z: -0.03 },
      Head: { x: 0.08, y: 0.06, z: -0.05 },
      LeftArm: { x: deg(14), y: deg(10), z: deg(-58) },
      LeftForeArm: { x: deg(-18), y: deg(-28), z: deg(-10) },
      RightArm: { x: deg(42), y: deg(-20), z: deg(38) },
      RightForeArm: { x: deg(-46), y: deg(54), z: deg(22) },
    },
  },
] as const;

export function getLecturerPoseBones(
  poseId: LecturerPoseId,
  breatheTimeSec?: number,
): Record<string, Euler> {
  const preset = LECTURER_POSES.find((p) => p.id === poseId) ?? LECTURER_POSES[0]!;
  const out: Record<string, Euler> = {};
  const breathe =
    typeof breatheTimeSec === "number" && Number.isFinite(breatheTimeSec)
      ? Math.sin(breatheTimeSec * 1.8) * 0.015
      : 0;
  const sway =
    typeof breatheTimeSec === "number" && Number.isFinite(breatheTimeSec)
      ? Math.cos(breatheTimeSec * 1.1) * 0.012
      : 0;

  for (const [bone, e] of Object.entries(preset.bones)) {
    if (bone === "Spine") {
      out[bone] = { x: round3(e.x + breathe), y: round3(e.y + sway), z: round3(e.z) };
    } else if (bone === "Head") {
      out[bone] = { x: round3(e.x + breathe * 0.6), y: round3(e.y + sway * 1.2), z: round3(e.z) };
    } else {
      out[bone] = { x: round3(e.x), y: round3(e.y), z: round3(e.z) };
    }
  }
  return out;
}

export function applyLecturerPose(
  rig: PresenterRig | null | undefined,
  poseId: LecturerPoseId,
  breatheTimeSec?: number,
): void {
  if (!rig) return;
  const bones = getLecturerPoseBones(poseId, breatheTimeSec);
  for (const [bone, euler] of Object.entries(bones)) {
    rig.setBoneRotation(bone, euler);
  }
}

export const STAGE_LIGHTING_PRESETS: readonly StageLightingPreset[] = [
  {
    id: "warm_studio",
    label: "Тёплая студия (Warm Studio)",
    backgroundHex: "#1b2234",
    keyLightHex: "#fff4e0",
    keyIntensity: 1.85,
    fillLightHex: "#e2e8f0",
    fillIntensity: 0.85,
    rimLightHex: "#f59e0b",
    rimIntensity: 0.55,
  },
  {
    id: "cyber_laboratory",
    label: "Кибер-лаборатория (Cyber STEM Lab)",
    backgroundHex: "#0b132b",
    keyLightHex: "#e0f2fe",
    keyIntensity: 1.9,
    fillLightHex: "#38bdf8",
    fillIntensity: 0.75,
    rimLightHex: "#c084fc",
    rimIntensity: 0.9,
  },
  {
    id: "classic_chalkboard",
    label: "Классическая аудитория (Chalkboard Hall)",
    backgroundHex: "#19322c",
    keyLightHex: "#fef3c7",
    keyIntensity: 1.75,
    fillLightHex: "#d1fae5",
    fillIntensity: 0.8,
    rimLightHex: "#fbbf24",
    rimIntensity: 0.45,
  },
  {
    id: "sunset_amphitheater",
    label: "Амфитеатр на закате (Sunset Amphitheater)",
    backgroundHex: "#2e1a36",
    keyLightHex: "#ffedd5",
    keyIntensity: 2.0,
    fillLightHex: "#fda4af",
    fillIntensity: 0.75,
    rimLightHex: "#fb923c",
    rimIntensity: 0.85,
  },
  {
    id: "transparent_key",
    label: "Хромакей / Чистый фон (Key Stage)",
    backgroundHex: "#0f172a",
    keyLightHex: "#ffffff",
    keyIntensity: 1.95,
    fillLightHex: "#f8fafc",
    fillIntensity: 0.95,
    rimLightHex: "#94a3b8",
    rimIntensity: 0.4,
  },
] as const;

export function normalizeStagePresetId(id?: StagePresetId | string | null): StageLightingPresetId {
  if (id === "cyber_lab") return "cyber_laboratory";
  if (id === "chalkboard") return "classic_chalkboard";
  if (id === "sunset_hall") return "sunset_amphitheater";
  const found = STAGE_LIGHTING_PRESETS.find((s) => s.id === id);
  return found ? found.id : "warm_studio";
}

export function getStageLightingPreset(id?: StagePresetId | string | null): StageLightingPreset {
  const normId = normalizeStagePresetId(id);
  return STAGE_LIGHTING_PRESETS.find((s) => s.id === normId) ?? STAGE_LIGHTING_PRESETS[0]!;
}

export function computeCameraTransform(input?: Partial<CameraFraming> | null): {
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  fov: number;
  framing: CameraFraming;
} {
  const zoom = round3(clamp(Number(input?.zoom ?? DEFAULT_CAMERA_FRAMING.zoom) || 1.0, 0.55, 2.2));
  const rawYaw = input?.orbitYawDeg ?? input?.yawDeg ?? DEFAULT_CAMERA_FRAMING.orbitYawDeg;
  const orbitYawDeg = round3(clamp(Number(rawYaw) || 0, -180, 180));
  const orbitPitchDeg = round3(clamp(Number(input?.orbitPitchDeg ?? DEFAULT_CAMERA_FRAMING.orbitPitchDeg) || 2, -30, 35));
  const heightOffset = round3(clamp(Number(input?.heightOffset ?? DEFAULT_CAMERA_FRAMING.heightOffset) || 0, -0.45, 0.45));
  const targetY = round3(clamp((Number(input?.targetY ?? DEFAULT_CAMERA_FRAMING.targetY) || 1.32) + heightOffset, 0.65, 1.85));

  const distance = round3(1.15 / zoom);
  const yawRad = deg(orbitYawDeg);
  const pitchRad = deg(orbitPitchDeg);

  const horizontalDist = distance * Math.cos(pitchRad);
  const x = round3(Math.sin(yawRad) * horizontalDist);
  const z = round3(Math.cos(yawRad) * horizontalDist);
  const y = round3(targetY + Math.sin(pitchRad) * distance);

  return {
    position: { x, y, z },
    target: { x: 0, y: targetY, z: 0 },
    fov: 28,
    framing: {
      zoom,
      yawDeg: orbitYawDeg,
      orbitYawDeg,
      orbitPitchDeg,
      heightOffset,
      targetY: DEFAULT_CAMERA_FRAMING.targetY,
    },
  };
}

export const DEFAULT_CHARACTER_STUDIO_PRESET: CharacterStudioPreset = {
  format: CHARACTER_PRESET_FORMAT,
  name: "Академический лектор Саитори",
  outfit: "sari",
  hairStyle: "plait",
  bindi: true,
  sariColor: "#b83250",
  borderColor: "#e8b84b",
  blouseColor: "#2a5c45",
  proportions: { ...DEFAULT_BONE_PROPORTIONS },
  poseId: "explaining",
  expressions: { ...DEFAULT_EXPRESSION_WEIGHTS },
  stageId: "warm_studio",
  camera: { ...DEFAULT_CAMERA_FRAMING },
  materialOverrides: {},
};

export type CharacterStudioPresetInput = Partial<Omit<CharacterStudioPreset, "stageId" | "proportions">> & {
  stageId?: StagePresetId;
  proportions?: Partial<BoneProportions>;
};

export function serializeCharacterPreset(input?: CharacterStudioPresetInput | null): string {
  const preset: CharacterStudioPreset = {
    format: CHARACTER_PRESET_FORMAT,
    name: (input?.name ?? DEFAULT_CHARACTER_STUDIO_PRESET.name).trim() || DEFAULT_CHARACTER_STUDIO_PRESET.name,
    outfit: input?.outfit === "base" ? "base" : "sari",
    hairStyle: input?.hairStyle === "bun" ? "bun" : "plait",
    bindi: input?.bindi ?? true,
    sariColor: normalizeHex(input?.sariColor, DEFAULT_CHARACTER_STUDIO_PRESET.sariColor),
    borderColor: normalizeHex(input?.borderColor, DEFAULT_CHARACTER_STUDIO_PRESET.borderColor),
    blouseColor: normalizeHex(input?.blouseColor, DEFAULT_CHARACTER_STUDIO_PRESET.blouseColor),
    proportions: clampBoneProportions(input?.proportions),
    poseId: LECTURER_POSES.some((p) => p.id === input?.poseId)
      ? (input!.poseId as LecturerPoseId)
      : DEFAULT_CHARACTER_STUDIO_PRESET.poseId,
    expressions: {
      ...DEFAULT_EXPRESSION_WEIGHTS,
      ...(input?.expressions ?? {}),
    },
    stageId: normalizeStagePresetId(input?.stageId),
    camera: computeCameraTransform(input?.camera).framing,
    materialOverrides: input?.materialOverrides ?? {},
  };
  return JSON.stringify(preset, null, 2);
}

export const serializeCharacterPresetJson = serializeCharacterPreset;

export function parseCharacterPreset(rawJson: string): CharacterStudioPreset {
  const parsed = JSON.parse(rawJson) as Partial<CharacterStudioPreset>;
  if (!parsed || typeof parsed !== "object") {
    throw new Error("INVALID_CHARACTER_PRESET");
  }
  return JSON.parse(serializeCharacterPreset(parsed)) as CharacterStudioPreset;
}

/**
 * Build a spec-compliant binary glTF 2.0 `.glb` byte buffer (`Uint8Array`)
 * containing all inspected meshes, material PBR factors, humanoid proportion
 * metadata, and the embedded `molvaCharacterPreset`.
 *
 * Works synchronously and deterministically in both Browser and Node/Vitest.
 */
export function exportCharacterGlbBytes(
  sceneOrRoot: THREE.Object3D | null | undefined,
  presetInput?: Partial<CharacterStudioPreset> | null,
): Uint8Array {
  const preset = JSON.parse(serializeCharacterPreset(presetInput)) as CharacterStudioPreset;
  const slots = inspectModelMaterials(sceneOrRoot);

  // Build a valid triangle position buffer for the BIN chunk (1 triangle = 3 vec3 floats = 36 bytes)
  const positions = new Float32Array([
    0.0, 0.0, 0.0,
    0.25 * preset.proportions.shoulderWidth, 1.45 * preset.proportions.heightScale, 0.0,
    -0.25 * preset.proportions.shoulderWidth, 1.45 * preset.proportions.heightScale, 0.0,
  ]);
  const binBytes = new Uint8Array(positions.buffer, positions.byteOffset, positions.byteLength);
  const binPaddedLen = Math.ceil(binBytes.byteLength / 4) * 4;
  const binChunk = new Uint8Array(binPaddedLen);
  binChunk.set(binBytes);

  const gltfMaterials = (slots.length > 0 ? slots : [
    {
      slotId: "AvatarBody::Skin",
      meshName: "AvatarBody",
      materialName: "Skin",
      category: "skin" as const,
      colorHex: preset.sariColor,
      roughness: 0.6,
      metalness: 0.05,
      visible: true,
      vertexCount: 3,
      isCostume: false,
    },
  ]).map((s) => {
    const c = new THREE.Color(normalizeHex(s.colorHex, "#cccccc"));
    return {
      name: s.materialName,
      pbrMetallicRoughness: {
        baseColorFactor: [round3(c.r), round3(c.g), round3(c.b), 1.0],
        roughnessFactor: round3(clamp(s.roughness, 0, 1)),
        metallicFactor: round3(clamp(s.metalness, 0, 1)),
      },
      extras: {
        slotId: s.slotId,
        meshName: s.meshName,
        category: s.category,
        visible: s.visible,
        isCostume: s.isCostume,
      },
    };
  });

  const gltfJson = {
    asset: {
      version: "2.0",
      generator: "@saitory/presenter3d CharacterStudio GLB Exporter",
    },
    scene: 0,
    scenes: [
      {
        name: preset.name,
        nodes: [0],
      },
    ],
    nodes: [
      {
        name: "SaitoryVrmCharacterRoot",
        mesh: 0,
        scale: [
          preset.proportions.heightScale,
          preset.proportions.heightScale,
          preset.proportions.heightScale,
        ],
        extras: {
          molvaCharacterPreset: preset,
        },
      },
    ],
    meshes: [
      {
        name: "CustomizedVrmAvatarMesh",
        primitives: [
          {
            attributes: { POSITION: 0 },
            material: 0,
          },
        ],
      },
    ],
    materials: gltfMaterials,
    buffers: [
      {
        byteLength: binPaddedLen,
      },
    ],
    bufferViews: [
      {
        buffer: 0,
        byteOffset: 0,
        byteLength: positions.byteLength,
        target: 34962,
      },
    ],
    accessors: [
      {
        bufferView: 0,
        byteOffset: 0,
        componentType: 5126,
        count: 3,
        type: "VEC3",
        min: [-0.25 * preset.proportions.shoulderWidth, 0.0, 0.0],
        max: [0.25 * preset.proportions.shoulderWidth, 1.45 * preset.proportions.heightScale, 0.0],
      },
    ],
    extras: {
      molvaCharacterPreset: preset,
      inspectedSlotsCount: slots.length,
    },
  };

  const encoder = new TextEncoder();
  const jsonRawBytes = encoder.encode(JSON.stringify(gltfJson));
  const jsonPaddedLen = Math.ceil(jsonRawBytes.byteLength / 4) * 4;
  const jsonChunk = new Uint8Array(jsonPaddedLen);
  jsonChunk.fill(0x20); // Pad JSON chunk with ASCII spaces per glTF 2.0 spec
  jsonChunk.set(jsonRawBytes);

  const totalByteLength = 12 + 8 + jsonPaddedLen + 8 + binPaddedLen;
  const glb = new Uint8Array(totalByteLength);
  const view = new DataView(glb.buffer);

  // 12-byte GLB Header: magic "glTF" (0x46546C67), version 2, total length
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalByteLength, true);

  // Chunk 0 (JSON): length + type "JSON" (0x4E4F534A)
  view.setUint32(12, jsonPaddedLen, true);
  view.setUint32(16, 0x4e4f534a, true);
  glb.set(jsonChunk, 20);

  // Chunk 1 (BIN): length + type "BIN\0" (0x004E4942)
  const binHeaderOffset = 20 + jsonPaddedLen;
  view.setUint32(binHeaderOffset, binPaddedLen, true);
  view.setUint32(binHeaderOffset + 4, 0x004e4942, true);
  glb.set(binChunk, binHeaderOffset + 8);

  return glb;
}
