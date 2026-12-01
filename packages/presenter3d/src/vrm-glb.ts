import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { PRESENTER_MODEL_META } from "./presenter-meta";

const HUMANOID_BONES = [
  "hips", "spine", "chest", "upperChest", "neck", "head",
  "leftShoulder", "rightShoulder", "leftUpperArm", "rightUpperArm",
  "leftLowerArm", "rightLowerArm", "leftHand", "rightHand",
  "leftUpperLeg", "rightUpperLeg", "leftLowerLeg", "rightLowerLeg",
  "leftFoot", "rightFoot", "leftToes", "rightToes", "leftEye", "rightEye", "jaw",
] as const;

export interface HumanoidSource {
  scene: { traverse?: (fn: (obj: unknown) => void) => void };
  humanoid?: { getRawBoneNode(name: string): { name?: string } | null | undefined };
}

/** Bone name → glTF node name, from the loaded VRM humanoid. */
export function humanoidBoneNodes(vrm: HumanoidSource): Record<string, string> {
  const out: Record<string, string> = {};
  for (const bone of HUMANOID_BONES) {
    const node = vrm.humanoid?.getRawBoneNode(bone as never);
    if (node?.name) out[bone] = node.name;
  }
  return out;
}

interface GltfDoc {
  nodes?: { name?: string }[];
  extensionsUsed?: string[];
  extensions?: Record<string, unknown>;
}

/** Insert a VRMC_vrm 1.0 humanoid block into a binary glTF of `vrm.scene`. */
export function patchGlbHumanoid(glb: Uint8Array, boneToNodeName: Record<string, string>): Uint8Array {
  if (glb.length < 20 || glb[0] !== 0x67) return glb;
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const jsonLen = view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a) return glb;
  const jsonStart = 20;
  const doc = JSON.parse(new TextDecoder().decode(glb.subarray(jsonStart, jsonStart + jsonLen))) as GltfDoc;
  const nodes = doc.nodes ?? [];
  const humanBones: Record<string, { node: number }> = {};
  for (const [bone, name] of Object.entries(boneToNodeName)) {
    const index = nodes.findIndex((node) => node.name === name);
    if (index >= 0) humanBones[bone] = { node: index };
  }
  doc.extensionsUsed = [...new Set([...(doc.extensionsUsed ?? []), "VRMC_vrm"])];
  doc.extensions = {
    ...(doc.extensions ?? {}),
    VRMC_vrm: {
      specVersion: "1.0",
      meta: {
        name: "Saitory presenter",
        authors: [...PRESENTER_MODEL_META.authors],
        licenseUrl: "https://vrm.dev/licenses/1.0/",
        avatarPermission: "everyone",
        commercialUsage: PRESENTER_MODEL_META.commercialUsage,
        creditNotation: "required",
        modification: PRESENTER_MODEL_META.modification,
        allowExcessivelyViolentUsage: false,
        allowExcessivelySexualUsage: false,
        allowPoliticalOrReligiousUsage: false,
        allowAntisocialOrHateUsage: false,
      },
      humanoid: { humanBones },
    },
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(doc));
  const padded = Math.ceil(jsonBytes.length / 4) * 4;
  const jsonChunk = new Uint8Array(padded);
  jsonChunk.set(jsonBytes);
  jsonChunk.fill(0x20, jsonBytes.length);
  const rest = glb.subarray(jsonStart + jsonLen);
  const total = 12 + 8 + jsonChunk.length + rest.length;
  const out = new Uint8Array(total);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, 0x46546c67, true);
  outView.setUint32(4, 2, true);
  outView.setUint32(8, total, true);
  outView.setUint32(12, jsonChunk.length, true);
  outView.setUint32(16, 0x4e4f534a, true);
  out.set(jsonChunk, 20);
  out.set(rest, 20 + jsonChunk.length);
  return out;
}

/** GLTFExporter of the VRM scene, then the humanoid extension so the file reloads as a VRM. */
export async function exportVrmHumanoidGlb(vrm: HumanoidSource & { scene: import("three").Object3D }): Promise<Uint8Array> {
  const gltf = await new Promise<ArrayBuffer>((resolve, reject) => {
    new GLTFExporter().parse(
      vrm.scene,
      (out) => {
        if (out instanceof ArrayBuffer) resolve(out);
        else reject(new Error("GLB_EXPECTED"));
      },
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
      { binary: true },
    );
  });
  return patchGlbHumanoid(new Uint8Array(gltf), humanoidBoneNodes(vrm));
}
