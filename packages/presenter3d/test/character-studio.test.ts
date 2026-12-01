import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  inspectModelMaterials,
  applyMaterialOverrides,
  applyModelMaterialOverrides,
  classifyMaterialCategory,
  applyBoneProportions,
  clampBoneProportions,
  discoverModelExpressions,
  applyExpressionWeights,
  LECTURER_POSES,
  getLecturerPoseBones,
  applyLecturerPose,
  STAGE_LIGHTING_PRESETS,
  getStageLightingPreset,
  normalizeStagePresetId,
  computeCameraTransform,
  serializeCharacterPreset,
  serializeCharacterPresetJson,
  parseCharacterPreset,
  exportCharacterGlbBytes,
  vrmRig,
  type VrmLike,
} from "../src";

function buildMockAvatarScene() {
  const root = new THREE.Group();
  root.name = "MockVrmRoot";

  const hairGeo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
  const hairMat = new THREE.MeshStandardMaterial({ color: "#2b1d1c", roughness: 0.7, metalness: 0.05 });
  hairMat.name = "Hair_Main";
  const hairMesh = new THREE.Mesh(hairGeo, hairMat);
  hairMesh.name = "Avatar_Hair";
  root.add(hairMesh);

  const faceGeo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
  const faceMat = new THREE.MeshStandardMaterial({ color: "#f1c27d", roughness: 0.55, metalness: 0.0 });
  faceMat.name = "Face_Skin";
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  faceMesh.name = "Avatar_Face";
  (faceMesh as THREE.Mesh & { morphTargetDictionary?: Record<string, number>; morphTargetInfluences?: number[] }).morphTargetDictionary = {
    happy: 0,
    surprised: 1,
    custom_wink: 2,
  };
  (faceMesh as THREE.Mesh & { morphTargetInfluences?: number[] }).morphTargetInfluences = [0, 0, 0];
  root.add(faceMesh);

  const outfitGeo = new THREE.BoxGeometry(0.3, 0.4, 0.2);
  const outfitMat = new THREE.MeshStandardMaterial({ color: "#1e40af", roughness: 0.65, metalness: 0.1 });
  outfitMat.name = "SchoolJacket_Top";
  const outfitMesh = new THREE.Mesh(outfitGeo, outfitMat);
  outfitMesh.name = "Base_Jacket";
  root.add(outfitMesh);

  const sariGeo = new THREE.BoxGeometry(0.35, 0.5, 0.25);
  const sariMat = new THREE.MeshStandardMaterial({ color: "#b83250", roughness: 0.5, metalness: 0.15 });
  sariMat.name = "SariDrape";
  const sariMesh = new THREE.Mesh(sariGeo, sariMat);
  sariMesh.name = "Costume_Sari";
  sariMesh.userData.costume = true;
  root.add(sariMesh);

  return { root, hairMesh, hairMat, faceMesh, faceMat, outfitMesh, outfitMat, sariMesh, sariMat };
}

describe("Character Studio & Deep 3D VRM Inspector (@saitory/presenter3d)", () => {
  it("inspects base and costume meshes/materials and classifies categories accurately", () => {
    const { root } = buildMockAvatarScene();
    const slots = inspectModelMaterials(root);
    expect(slots).toHaveLength(4);

    const hair = slots.find((s) => s.meshName === "Avatar_Hair")!;
    expect(hair.id).toBe("Avatar_Hair::Hair_Main");
    expect(hair.slotId).toBe("Avatar_Hair::Hair_Main");
    expect(hair.name).toBe("Hair_Main");
    expect(hair.materialName).toBe("Hair_Main");
    expect(hair.category).toBe("hair");
    expect(hair.colorHex).toBe("#2b1d1c");
    expect(hair.isCostume).toBe(false);

    const skin = slots.find((s) => s.meshName === "Avatar_Face")!;
    expect(skin.category).toBe("skin");

    const top = slots.find((s) => s.meshName === "Base_Jacket")!;
    expect(top.category).toBe("outfit_top");

    const costume = slots.find((s) => s.meshName === "Costume_Sari")!;
    expect(costume.category).toBe("costume");
    expect(costume.isCostume).toBe(true);

    expect(classifyMaterialCategory("Shoe_L", "LeatherBoot")).toBe("shoes");
    expect(classifyMaterialCategory("SkirtMesh", "PleatedBottom")).toBe("outfit_bottom");
    expect(classifyMaterialCategory("Iris_L", "EyeMat")).toBe("eyes");
  });

  it("applies live material overrides (colorHex, roughness, metalness, visibility) to base and costume slots", () => {
    const { root, outfitMesh, outfitMat, hairMat } = buildMockAvatarScene();
    const count = applyMaterialOverrides(root, {
      "Base_Jacket::SchoolJacket_Top": {
        colorHex: "#10b981",
        roughness: 0.25,
        metalness: 0.4,
        visible: false,
      },
      "Avatar_Hair::Hair_Main": {
        colorHex: "#7c2d12",
      },
    });
    expect(count).toBe(2);
    expect(`#${outfitMat.color.getHexString()}`).toBe("#10b981");
    expect(outfitMat.roughness).toBe(0.25);
    expect(outfitMat.metalness).toBe(0.4);
    expect(outfitMesh.visible).toBe(false);
    expect(`#${hairMat.color.getHexString()}`).toBe("#7c2d12");

    applyModelMaterialOverrides(root, {
      "Avatar_Hair::Hair_Main": { colorHex: "#2563eb", roughness: 0.4, metalness: 0.2, visible: true },
    });
    expect(`#${hairMat.color.getHexString()}`).toBe("#2563eb");
    expect(hairMat.roughness).toBe(0.4);
    expect(hairMat.metalness).toBe(0.2);
  });

  it("clamps and applies humanoid bone proportions (height, head, shoulders, arms, legs)", () => {
    const rawBones: Record<string, THREE.Object3D> = {
      head: new THREE.Object3D(),
      upperChest: new THREE.Object3D(),
      leftShoulder: new THREE.Object3D(),
      rightShoulder: new THREE.Object3D(),
      leftUpperArm: new THREE.Object3D(),
      rightUpperArm: new THREE.Object3D(),
      leftUpperLeg: new THREE.Object3D(),
      rightUpperLeg: new THREE.Object3D(),
    };
    const mockVrm = {
      scene: new THREE.Group(),
      humanoid: {
        getRawBoneNode: (name: string) => rawBones[name] ?? null,
      },
    };

    const applied = applyBoneProportions(mockVrm, {
      heightScale: 1.12,
      headScale: 1.18,
      shoulderWidth: 1.15,
      armLength: 0.92,
      legLength: 1.08,
    });

    expect(applied.heightScale).toBe(1.12);
    expect(mockVrm.scene.scale.y).toBeCloseTo(1.12, 3);
    expect(rawBones.head!.scale.x).toBeCloseTo(1.18, 3);
    expect(rawBones.leftShoulder!.scale.x).toBeCloseTo(1.15, 3);
    expect(rawBones.leftUpperArm!.scale.y).toBeCloseTo(0.92, 3);
    expect(rawBones.rightUpperLeg!.scale.y).toBeCloseTo(1.08, 3);

    const clamped = clampBoneProportions({ heightScale: 5, headScale: 0.1 });
    expect(clamped.heightScale).toBe(1.15);
    expect(clamped.headScale).toBe(0.85);
  });

  it("discovers canonical + custom morph expressions and applies weights to both VRM and morph targets", () => {
    const { root, faceMesh } = buildMockAvatarScene();
    const exprValues: Record<string, number> = {};
    const mockVrm = {
      scene: root,
      expressionManager: {
        expressions: [{ expressionName: "custom_smile" }],
        setValue: (name: string, w: number) => {
          exprValues[name] = w;
        },
      },
    };

    const list = discoverModelExpressions(mockVrm);
    expect(list).toContain("happy");
    expect(list).toContain("custom_smile");
    expect(list).toContain("custom_wink");

    applyExpressionWeights(mockVrm, { happy: 0.8, custom_wink: 0.65, serious: 0.5 });
    expect(exprValues.happy).toBe(0.8);
    expect(exprValues.angry).toBeCloseTo(0.325, 3);
    const influences = (faceMesh as unknown as { morphTargetInfluences: number[] }).morphTargetInfluences;
    expect(influences[0]).toBe(0.8);
    expect(influences[2]).toBe(0.65);
  });

  it("provides lecturer pose presets and drives a PresenterRig with breathing motion", () => {
    expect(LECTURER_POSES.map((p) => p.id)).toEqual([
      "neutral",
      "explaining",
      "pointing_board",
      "welcoming",
      "thinking",
    ]);

    const bones: Record<string, { rotation: { x: number; y: number; z: number } }> = {
      spine: { rotation: { x: 0, y: 0, z: 0 } },
      head: { rotation: { x: 0, y: 0, z: 0 } },
      rightUpperArm: { rotation: { x: 0, y: 0, z: 0 } },
    };
    const vrm: VrmLike = {
      humanoid: {
        getNormalizedBoneNode: (n) => (bones[n] ? { name: n, rotation: bones[n]!.rotation } : null),
      },
      update: () => {},
    };
    const rig = vrmRig(vrm);
    applyLecturerPose(rig, "pointing_board", 1.2);
    expect(bones.rightUpperArm!.rotation.x).toBeLessThan(-0.5);
    const poseA = getLecturerPoseBones("explaining", 0);
    const poseB = getLecturerPoseBones("explaining", 0.9);
    expect(poseA.Spine!.x).not.toBe(poseB.Spine!.x);
  });

  it("computes camera orbit transform and stage lighting presets (including short aliases)", () => {
    const cam = computeCameraTransform({ zoom: 1.5, yawDeg: 30, orbitPitchDeg: 10, heightOffset: 0.1 });
    expect(cam.position.z).toBeGreaterThan(0.5);
    expect(cam.position.x).toBeGreaterThan(0.2);
    expect(cam.target.y).toBeCloseTo(1.42, 2);

    expect(STAGE_LIGHTING_PRESETS.length).toBeGreaterThanOrEqual(5);
    expect(normalizeStagePresetId("cyber_lab")).toBe("cyber_laboratory");
    expect(normalizeStagePresetId("chalkboard")).toBe("classic_chalkboard");
    expect(normalizeStagePresetId("sunset_hall")).toBe("sunset_amphitheater");
    const cyber = getStageLightingPreset("cyber_lab");
    expect(cyber.backgroundHex).toBe("#0b132b");
  });

  it("serializes/parses character studio presets and exports valid binary glTF 2.0 (.glb) bytes", () => {
    const { root } = buildMockAvatarScene();
    const json = serializeCharacterPresetJson({
      name: "Профессор Физики",
      outfit: "base",
      poseId: "pointing_board",
      stageId: "chalkboard",
      proportions: { heightScale: 1.05, headScale: 1.0, shoulderWidth: 1.1, armLength: 1.0, legLength: 1.0 },
    });
    expect(typeof serializeCharacterPreset).toBe("function");
    const parsed = parseCharacterPreset(json);
    expect(parsed.name).toBe("Профессор Физики");
    expect(parsed.outfit).toBe("base");
    expect(parsed.poseId).toBe("pointing_board");
    expect(parsed.proportions.shoulderWidth).toBe(1.1);

    const glbBytes = exportCharacterGlbBytes(root, parsed);
    expect(glbBytes.byteLength).toBeGreaterThan(200);
    const view = new DataView(glbBytes.buffer, glbBytes.byteOffset, glbBytes.byteLength);
    // Magic "glTF" = 0x46546C67, version = 2
    expect(view.getUint32(0, true)).toBe(0x46546c67);
    expect(view.getUint32(4, true)).toBe(2);
    expect(view.getUint32(8, true)).toBe(glbBytes.byteLength);
    // JSON chunk header = 0x4E4F534A
    expect(view.getUint32(16, true)).toBe(0x4e4f534a);
  });
});
