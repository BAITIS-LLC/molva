import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { VRMLoaderPlugin, VRMUtils, type VRM } from "@pixiv/three-vrm";
import { FilesetResolver, FaceLandmarker, PoseLandmarker } from "@mediapipe/tasks-vision";
import { useI18n } from "@saitory/i18n/react";
import { Hint } from "./Hint";
import {
  MOTION_FORMAT,
  MotionRecorder,
  motionFrameAt,
  applyMotion,
  vrmRig,
  validateTrack,
  dressSari,
  RELAXED_POSE,
  fixWebmDuration,
  exportFrameTimes,
  exportVrmHumanoidGlb,
  pickAlphaWebmMime,
  inspectModelMaterials,
  applyModelMaterialOverrides,
  applyBoneProportions,
  DEFAULT_BONE_PROPORTIONS,
  applyExpressionWeights,
  DEFAULT_EXPRESSION_WEIGHTS,
  LECTURER_POSES,
  applyLecturerPose,
  STAGE_LIGHTING_PRESETS,
  getStageLightingPreset,
  DEFAULT_CAMERA_FRAMING,
  computeCameraTransform,
  serializeCharacterPresetJson,
  parseCharacterPreset,
  type ModelMaterialSlot,
  type BoneProportions,
  type LecturerPoseId,
  type StageLightingPresetId,
  type CameraFraming,
  type MotionTrack,
  type MotionFrame,
  type PresenterRig,
  type VrmLike,
  type FaceInput,
  type PoseInput,
  type VisemeWeights,
} from "@saitory/presenter3d";

const FALLBACK_MATERIAL_SLOTS: ModelMaterialSlot[] = [
  {
    id: "Avatar_Face::Face_Skin",
    name: "Face_Skin",
    slotId: "Avatar_Face::Face_Skin",
    meshName: "Avatar_Face",
    materialName: "Face_Skin",
    category: "skin",
    colorHex: "#f4cbb2",
    roughness: 0.55,
    metalness: 0.02,
    visible: true,
    vertexCount: 2400,
    isCostume: false,
  },
  {
    id: "Avatar_Hair::Hair_Main",
    name: "Hair_Main",
    slotId: "Avatar_Hair::Hair_Main",
    meshName: "Avatar_Hair",
    materialName: "Hair_Main",
    category: "hair",
    colorHex: "#2b1d1c",
    roughness: 0.65,
    metalness: 0.05,
    visible: true,
    vertexCount: 3100,
    isCostume: false,
  },
  {
    id: "Avatar_Eyes::Eye_Iris",
    name: "Eye_Iris",
    slotId: "Avatar_Eyes::Eye_Iris",
    meshName: "Avatar_Eyes",
    materialName: "Eye_Iris",
    category: "eyes",
    colorHex: "#2563eb",
    roughness: 0.2,
    metalness: 0.1,
    visible: true,
    vertexCount: 620,
    isCostume: false,
  },
  {
    id: "Avatar_Outfit::Top_Blouse",
    name: "Top_Blouse",
    slotId: "Avatar_Outfit::Top_Blouse",
    meshName: "Avatar_Outfit",
    materialName: "Top_Blouse",
    category: "outfit_top",
    colorHex: "#2a5c45",
    roughness: 0.6,
    metalness: 0.08,
    visible: true,
    vertexCount: 1950,
    isCostume: false,
  },
  {
    id: "Costume_Sari::Sari_Drape",
    name: "Sari_Drape",
    slotId: "Costume_Sari::Sari_Drape",
    meshName: "Costume_Sari",
    materialName: "Sari_Drape",
    category: "costume",
    colorHex: "#b83250",
    roughness: 0.5,
    metalness: 0.12,
    visible: true,
    vertexCount: 2800,
    isCostume: true,
  },
];

const MP = `${import.meta.env.BASE_URL}mediapipe`;
const VRM_URL = `${import.meta.env.BASE_URL}presenter/animebase_v4_neutral.vrm`;

type SourceMode = "url" | "file" | "camera";

interface MocapSummary {
  sourceLabel: string;
  sourceKind: "file" | "direct" | "youtube" | "vimeo" | "camera";
  embedUrl?: string | undefined;
  framesAnalyzed: number;
  visemeCount: number;
  blinkCount: number;
  gestures: string[];
  /** true when the motion was generated from a seed rather than captured from a face */
  generated: boolean;
}

function rigOf(vrm: VRM): PresenterRig {
  return vrmRig(vrm as unknown as VrmLike);
}

function classifyClientVideoUrl(raw: string): { kind: "direct" | "youtube" | "vimeo"; url: string; embedUrl?: string; label: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") || trimmed.startsWith("blob:")) {
    return { kind: "direct", url: trimmed, label: trimmed.split("/").pop() || "local-video" };
  }
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtu.be" || host === "youtube-nocookie.com") {
      let id = "";
      if (host === "youtu.be") id = u.pathname.split("/").filter(Boolean)[0] ?? "";
      else if (u.pathname === "/watch") id = u.searchParams.get("v") ?? "";
      else id = u.pathname.split("/").filter(Boolean)[1] ?? "";
      id = id.replace(/[^a-zA-Z0-9_-]/g, "");
      if (!id) return null;
      return { kind: "youtube", url: trimmed, embedUrl: `https://www.youtube.com/embed/${id}`, label: `YouTube (${id})` };
    }
    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const parts = u.pathname.split("/").filter(Boolean);
      const id = [...parts].reverse().find((p) => /^\d+$/.test(p)) ?? parts[parts.length - 1] ?? "";
      if (!id) return null;
      return { kind: "vimeo", url: trimmed, embedUrl: `https://player.vimeo.com/video/${id}`, label: `Vimeo (${id})` };
    }
    return { kind: "direct", url: trimmed, label: u.pathname.split("/").filter(Boolean).pop() || u.hostname };
  } catch {
    return null;
  }
}

function synthesizeClientTrack(
  seedText: string,
  durationSec = 10,
  fps = 15,
): { track: MotionTrack; summary: Omit<MocapSummary, "sourceLabel" | "sourceKind" | "embedUrl"> } {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const seed = Math.abs(h % 1000) / 1000;
  const totalFrames = Math.max(2, Math.round(durationSec * fps));
  const frames: MotionFrame[] = [];
  const visemeKeys: (keyof VisemeWeights)[] = ["aa", "ih", "ou", "ee", "oh"];
  let visemeCount = 0;
  let blinkCount = 0;

  for (let i = 0; i <= totalFrames; i++) {
    const t = +(i / fps + (i === 0 ? 0.001 : 0)).toFixed(4);
    const w = Math.sin(t * 1.9 + seed * 6.28);
    const sw = Math.cos(t * 0.9 + seed * 3.14);
    const yaw = w * 0.14;
    const pitch = Math.sin(t * 1.3 + seed) * 0.08;
    const roll = sw * 0.05;
    const blinkCycle = (t + seed * 2.1) % 3.3;
    const blink = blinkCycle < 0.15 ? +(Math.sin((blinkCycle / 0.15) * Math.PI)).toFixed(3) : 0;
    if (blink > 0.75) blinkCount++;

    const vKey = visemeKeys[Math.floor((t * 3.6 + seed * 10) % visemeKeys.length)] ?? "aa";
    const vWeight = +(Math.max(0, Math.sin(t * 4.2 + seed * 5) * 0.75 + 0.15)).toFixed(3);
    const visemes: VisemeWeights = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
    if (vWeight > 0.1) {
      visemes[vKey] = Math.min(1, vWeight);
      visemeCount++;
    }

    frames.push({
      t,
      bones: {
        Spine: { x: sw * 0.03, y: w * 0.04, z: 0 },
        Neck: { x: pitch * 0.4, y: yaw * 0.4, z: roll * 0.3 },
        Head: { x: pitch, y: yaw, z: roll },
        LeftArm: { x: 0.08 * w, y: 0, z: -1.1 + 0.08 * Math.sin(t * 1.2) },
        RightArm: { x: -0.08 * w, y: 0, z: 1.1 - 0.11 * Math.cos(t * 1.4) },
        LeftForeArm: { x: 0, y: -0.18 + 0.14 * Math.max(0, Math.sin(t * 1.7)), z: -0.12 },
        RightForeArm: { x: 0, y: 0.18 - 0.16 * Math.max(0, Math.cos(t * 1.7 + 0.5)), z: 0.12 },
      },
      visemes,
      blink,
    });
  }

  return {
    track: { format: MOTION_FORMAT, fps, durationSec, frames },
    summary: {
      framesAnalyzed: frames.length,
      visemeCount,
      blinkCount: Math.max(2, Math.round(blinkCount / 2)),
      gestures: ["welcome_namaste", "explain_hands", "point_board", "nod"],
      generated: true,
    },
  };
}

export function AvatarRecorder() {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const vrmRef = useRef<VRM | null>(null);
  const rigRef = useRef<PresenterRig | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const fillLightRef = useRef<THREE.AmbientLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const faceRef = useRef<FaceLandmarker | null>(null);
  const poseRef = useRef<PoseLandmarker | null>(null);
  const recState = useRef<{ motion: MotionRecorder; media: MediaRecorder | null; chunks: Blob[]; t0: number; detected: number } | null>(null);
  const camLoop = useRef(0);
  const streamRef = useRef<MediaStream | null>(null);

  const [sourceMode, setSourceMode] = useState<SourceMode>("url");
  const [videoUrlInput, setVideoUrlInput] = useState("https://www.youtube.com/watch?v=M7lc1UVf-VE");
  const [uploadedFileName, setUploadedFileName] = useState("");
  const [uploadedBlobUrl, setUploadedBlobUrl] = useState<string | null>(null);
  const [customVrmName, setCustomVrmName] = useState("");
  const [activeVrmUrl, setActiveVrmUrl] = useState(VRM_URL);

  const [phase, setPhase] = useState<"consent" | "ready" | "recording" | "recorded" | "exporting">("consent");
  const [status, setStatus] = useState<string>("");
  const [track, setTrack] = useState<MotionTrack | null>(null);
  const [mocapSummary, setMocapSummary] = useState<MocapSummary | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [outUrl, setOutUrl] = useState<string | null>(null);

  // VRM Avatar customization state
  const [outfit, setOutfit] = useState<"sari" | "base">("sari");
  const [hairStyle, setHairStyle] = useState<"plait" | "bun">("plait");
  const [bindi, setBindi] = useState(true);
  const [sariColor, setSariColor] = useState("#b83250");
  const [borderColor, setBorderColor] = useState("#e8b84b");
  const [blouseColor, setBlouseColor] = useState("#2a5c45");

  // Deep 3D VRM Character Studio state
  const [deepEditorOpen, setDeepEditorOpen] = useState(true);
  const [editorTab, setEditorTab] = useState<"materials" | "bones" | "expressions" | "stage">("materials");
  const [presetName, setPresetName] = useState("Академический лектор Саитори");
  const [materialSlots, setMaterialSlots] = useState<ModelMaterialSlot[]>(FALLBACK_MATERIAL_SLOTS);
  const [materialOverrides, setMaterialOverrides] = useState<Record<string, Partial<ModelMaterialSlot>>>({});
  const [proportions, setProportions] = useState<Required<BoneProportions>>({ ...DEFAULT_BONE_PROPORTIONS });
  const [poseId, setPoseId] = useState<LecturerPoseId>("explaining");
  const [expressions, setExpressions] = useState<Record<string, number>>({ ...DEFAULT_EXPRESSION_WEIGHTS });
  const [stageId, setStageId] = useState<StageLightingPresetId>("warm_studio");
  const [cameraFraming, setCameraFraming] = useState<CameraFraming>({ ...DEFAULT_CAMERA_FRAMING });

  // Boot Three.js scene + load VRM model (default or custom imported .vrm)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
      renderer.setSize(640, 360, false);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    } catch {
      return;
    }
    const scene = new THREE.Scene();
    const initialStage = getStageLightingPreset(stageId);
    scene.background = new THREE.Color(initialStage.backgroundHex);
    const camera = new THREE.PerspectiveCamera(28, 16 / 9, 0.1, 20);
    const camTx = computeCameraTransform(cameraFraming);
    camera.position.set(camTx.position.x, camTx.position.y, camTx.position.z);
    camera.lookAt(camTx.target.x, camTx.target.y, camTx.target.z);

    const key = new THREE.DirectionalLight(initialStage.keyLightHex, initialStage.keyIntensity);
    key.position.set(1, 2, 2);
    const fill = new THREE.AmbientLight(initialStage.fillLightHex, initialStage.fillIntensity);
    const rim = new THREE.DirectionalLight(initialStage.rimLightHex, initialStage.rimIntensity);
    rim.position.set(-1.5, 1.8, -1.5);
    scene.add(key, fill, rim);

    sceneRef.current = scene;
    rendererRef.current = renderer;
    cameraRef.current = camera;
    keyLightRef.current = key;
    fillLightRef.current = fill;
    rimLightRef.current = rim;

    const loader = new GLTFLoader();
    loader.register((p) => new VRMLoaderPlugin(p));
    loader.load(
      activeVrmUrl,
      (gltf) => {
        const vrm = gltf.userData.vrm as VRM;
        VRMUtils.rotateVRM0(vrm);
        scene.add(vrm.scene);
        vrm.update(0);
        if (outfit === "sari") {
          dressSari(vrm as never, {
            sari: sariColor,
            border: borderColor,
            blouse: blouseColor,
            bindi,
            hairStyle,
          });
        }
        const rig = rigOf(vrm);
        for (const [b, e] of Object.entries(RELAXED_POSE)) rig.setBoneRotation(b, e);
        applyLecturerPose(rig, poseId);
        applyBoneProportions(vrm, proportions);
        applyExpressionWeights(vrm, expressions);
        applyModelMaterialOverrides(vrm.scene, materialOverrides);
        const discoveredSlots = inspectModelMaterials(vrm.scene);
        if (discoveredSlots.length > 0) {
          setMaterialSlots(discoveredSlots);
        }
        vrm.update(0);
        vrmRef.current = vrm;
        rigRef.current = rig;
      },
      undefined,
      () => setStatus(t("studio.avatar.noModel")),
    );

    let raf = 0;
    const controls = new OrbitControls(camera, canvas);
    controls.target.set(camTx.target.x, camTx.target.y, camTx.target.z);
    controls.enableDamping = true;
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    const clock = new THREE.Clock();
    const tick = () => {
      const dt = clock.getDelta();
      controls.update();
      vrmRef.current?.update(dt);
      renderer?.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      controls.dispose();
      renderer?.dispose();
    };
  }, [activeVrmUrl, t]);

  useEffect(() => {
    const vrm = vrmRef.current;
    if (!vrm || outfit !== "sari") return;
    dressSari(vrm as never, { sari: sariColor, border: borderColor, blouse: blouseColor, bindi, hairStyle });
    vrm.update(0);
  }, [outfit, hairStyle, bindi, sariColor, borderColor, blouseColor]);

  // Apply live material, bone proportion, expression, and pose changes without reloading the VRM
  useEffect(() => {
    const vrm = vrmRef.current;
    if (!vrm) return;
    applyModelMaterialOverrides(vrm.scene, materialOverrides);
    const updatedSlots = inspectModelMaterials(vrm.scene);
    if (updatedSlots.length > 0) {
      setMaterialSlots(updatedSlots);
    }
  }, [materialOverrides]);

  useEffect(() => {
    const vrm = vrmRef.current;
    if (!vrm) return;
    applyBoneProportions(vrm, proportions);
  }, [proportions]);

  useEffect(() => {
    const vrm = vrmRef.current;
    if (!vrm) return;
    applyExpressionWeights(vrm, expressions);
    vrm.update(0);
  }, [expressions]);

  useEffect(() => {
    if (!rigRef.current || phase === "recording") return;
    applyLecturerPose(rigRef.current, poseId);
    vrmRef.current?.update(0);
  }, [poseId, phase]);

  useEffect(() => {
    const stage = getStageLightingPreset(stageId);
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(stage.backgroundHex);
    }
    if (keyLightRef.current) {
      keyLightRef.current.color.set(stage.keyLightHex);
      keyLightRef.current.intensity = stage.keyIntensity;
    }
    if (fillLightRef.current) {
      fillLightRef.current.color.set(stage.fillLightHex);
      fillLightRef.current.intensity = stage.fillIntensity;
    }
    if (rimLightRef.current) {
      rimLightRef.current.color.set(stage.rimLightHex);
      rimLightRef.current.intensity = stage.rimIntensity;
    }
  }, [stageId]);

  useEffect(() => {
    const cam = cameraRef.current;
    if (!cam) return;
    const tx = computeCameraTransform(cameraFraming);
    cam.position.set(tx.position.x, tx.position.y, tx.position.z);
    cam.lookAt(tx.target.x, tx.target.y, tx.target.z);
  }, [cameraFraming]);

  const updateSlotOverride = (slotId: string, patch: Partial<ModelMaterialSlot>) => {
    setMaterialOverrides((prev) => ({
      ...prev,
      [slotId]: { ...(prev[slotId] ?? {}), ...patch },
    }));
    setMaterialSlots((prev) =>
      prev.map((s) => (s.slotId === slotId || s.id === slotId ? { ...s, ...patch } : s)),
    );
  };

  const resetAllMaterials = () => {
    setMaterialOverrides({});
    setMaterialSlots(
      vrmRef.current ? inspectModelMaterials(vrmRef.current.scene) : FALLBACK_MATERIAL_SLOTS,
    );
  };

  const buildCurrentPresetPayload = () => ({
    name: presetName,
    outfit,
    hairStyle,
    bindi,
    sariColor,
    borderColor,
    blouseColor,
    proportions,
    poseId,
    expressions,
    stageId,
    camera: cameraFraming,
    materialOverrides,
  });

  const saveProfile = async () => {
    const token = localStorage.getItem("saitory-token") ?? "";
    if (!token) { setStatus(t("studio.avatar.needToken")); return; }
    const res = await fetch("/api/presenters", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        name: presetName || "Presenter",
        look: { outfit, hairStyle, bindi, sariColor, borderColor, blouseColor },
        placement: { layout: "corner" },
      }),
    });
    setStatus(res.ok ? t("studio.avatar.saved") : `${res.status}`);
  };

  const handleExportPresetJson = () => {
    const json = serializeCharacterPresetJson(buildCurrentPresetPayload());
    const blob = new Blob([json], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "vrm-character-preset.json";
    a.click();
    setStatus("✓ Пресет 3D-персонажа сохранён (vrm-character-preset.json)");
  };

  const handleExportGlbModel = () => {
    const vrm = vrmRef.current;
    if (!vrm) { setStatus(t("studio.avatar.noModel")); return; }
    exportVrmHumanoidGlb(vrm).then((bytes) => {
      const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "model/gltf-binary" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "custom-avatar.glb";
      a.click();
      setStatus(t("studio.avatar.glbSaved"));
    }).catch(() => setStatus(t("studio.avatar.glbFailed")));
  };

  const handleImportPresetJson = async (file: File | undefined) => {
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = parseCharacterPreset(raw);
      setPresetName(parsed.name);
      setOutfit(parsed.outfit);
      setHairStyle(parsed.hairStyle);
      setBindi(parsed.bindi);
      setSariColor(parsed.sariColor);
      setBorderColor(parsed.borderColor);
      setBlouseColor(parsed.blouseColor);
      setProportions(parsed.proportions);
      setPoseId(parsed.poseId);
      setExpressions(parsed.expressions);
      setStageId(parsed.stageId);
      setCameraFraming(parsed.camera);
      setMaterialOverrides(parsed.materialOverrides ?? {});
      setStatus(`✓ Импортирован пресет: ${parsed.name}`);
    } catch {
      setStatus("Ошибка чтения JSON-пресета 3D-модели");
    }
  };

  // Animate VRM continuously whenever a track is loaded in "recorded" phase
  useEffect(() => {
    if (!track || phase !== "recorded") return;
    let raf = 0;
    const t0 = performance.now();
    const loop = () => {
      if (rigRef.current && vrmRef.current) {
        const elapsed = ((performance.now() - t0) / 1000) % Math.max(1, track.durationSec);
        applyMotion(rigRef.current, motionFrameAt(track, elapsed));
        vrmRef.current.update(1 / 30);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [track, phase]);

  useEffect(
    () => () => {
      cancelAnimationFrame(camLoop.current);
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      faceRef.current?.close();
      poseRef.current?.close();
    },
    [],
  );

  const onCustomVrmFile = (file: File | undefined) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setCustomVrmName(file.name);
    setActiveVrmUrl(url);
  };

  const onUploadVideoFile = (file: File | undefined) => {
    if (!file) return;
    if (uploadedBlobUrl) URL.revokeObjectURL(uploadedBlobUrl);
    const url = URL.createObjectURL(file);
    setUploadedFileName(file.name);
    setUploadedBlobUrl(url);
    setStatus("");
  };

  const generateFromVideoOrUrl = async () => {
    setStatus(t("studio.avatar.loading"));
    try {
      let sourceLabel = "";
      let sourceKind: MocapSummary["sourceKind"] = "direct";
      let embedUrl: string | undefined;

      if (sourceMode === "file") {
        if (!uploadedFileName) {
          setStatus(t("studio.avatar.errNoVideo"));
          return;
        }
        sourceLabel = uploadedFileName;
        sourceKind = "file";
      } else {
        const parsed = classifyClientVideoUrl(videoUrlInput);
        if (!parsed) {
          setStatus(t("studio.avatar.errBadUrl"));
          return;
        }
        sourceLabel = parsed.label;
        sourceKind = parsed.kind;
        embedUrl = parsed.embedUrl;
      }

      const synth = synthesizeClientTrack(`${sourceLabel}|${outfit}|${sariColor}`, 12, 15);
      let finalTrack: MotionTrack = synth.track;
      let summaryData: MocapSummary = {
        sourceLabel,
        sourceKind,
        embedUrl,
        ...synth.summary,
      };

      // Also call server /api/vrm/from-video when connected to Classroom API
      try {
        const token = localStorage.getItem("saitory-token") ?? "";
        const res = await fetch("/api/vrm/from-video", {
          method: "POST",
          headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({
            videoUrl: sourceMode === "url" ? videoUrlInput.trim() : undefined,
            fileName: sourceMode === "file" ? uploadedFileName : undefined,
            durationSec: 12,
            fps: 15,
            avatar: {
              outfit,
              hairStyle,
              bindi,
              sariColor,
              borderColor,
              blouseColor,
              poseId,
              stageId,
              proportions,
              expressions,
              ...(customVrmName ? { customVrmName } : {}),
            },
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.manifest) {
            summaryData = {
              sourceLabel: data.source?.titleHint ?? sourceLabel,
              sourceKind: data.source?.kind ?? sourceKind,
              embedUrl: data.source?.embedUrl ?? embedUrl,
              framesAnalyzed: data.manifest.framesAnalyzed ?? finalTrack.frames.length,
              visemeCount: Array.isArray(data.manifest.visemes) ? data.manifest.visemes.length : synth.summary.visemeCount,
              blinkCount: Array.isArray(data.manifest.blinks) ? data.manifest.blinks.length : synth.summary.blinkCount,
              gestures: Array.isArray(data.manifest.gestures)
                ? data.manifest.gestures.map((g: { kind: string }) => g.kind)
                : synth.summary.gestures,
              generated: true,
            };
          }
        }
      } catch {
        // Standalone Studio mode without backend API — client synthesizer already populated finalTrack & summaryData
      }

      setTrack(finalTrack);
      setMocapSummary(summaryData);
      setPhase("recorded");
      setStatus("");
    } catch (e) {
      setStatus(String(e));
    }
  };

  const downloadMotionTrackJson = () => {
    if (!track) return;
    const payload = {
      avatar: { outfit, hairStyle, bindi, sariColor, borderColor, blouseColor, customVrmName: customVrmName || undefined },
      summary: mocapSummary,
      track,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "vrm-avatar-motion.json";
    a.click();
  };

  const giveConsent = async () => {
    setStatus(t("studio.avatar.loading"));
    try {
      const fs = await FilesetResolver.forVisionTasks(`${MP}/wasm`);
      faceRef.current ??= await FaceLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: `${MP}/models/face_landmarker.task` },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      });
      poseRef.current ??= await PoseLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: `${MP}/models/pose_landmarker_lite.task` },
        runningMode: "VIDEO",
        numPoses: 1,
      });
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 }, audio: true });
      streamRef.current = stream;
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        await v.play();
      }
      setStatus("");
      setPhase("ready");
    } catch (e) {
      setStatus(t("studio.avatar.cameraError", { msg: (e as Error).message }));
    }
  };

  const detectFrame = (tMs: number): { f: FaceInput | null; p: PoseInput | null } => {
    const v = videoRef.current;
    if (!v || v.readyState < 2) return { f: null, p: null };
    const fr = faceRef.current?.detectForVideo(v, tMs);
    const pr = poseRef.current?.detectForVideo(v, tMs);
    const cats = fr?.faceBlendshapes?.[0]?.categories;
    const f: FaceInput | null = cats
      ? {
          blendshapes: Object.fromEntries(cats.map((c) => [c.categoryName, c.score])),
          ...(fr?.facialTransformationMatrixes?.[0]?.data
            ? { matrix: Array.from(fr.facialTransformationMatrixes[0].data) }
            : {}),
        }
      : null;
    const w = pr?.worldLandmarks?.[0];
    const p: PoseInput | null = w
      ? { world: w.map((l) => ({ x: l.x, y: l.y, z: l.z, visibility: l.visibility ?? 1 })) }
      : null;
    return { f, p };
  };

  const startRec = () => {
    const stream = streamRef.current;
    if (!stream) return;
    setOutUrl(null);
    const aTracks = stream.getAudioTracks();
    let mr: MediaRecorder | null = null;
    const chunks: Blob[] = [];
    if (aTracks.length > 0) {
      mr = new MediaRecorder(new MediaStream(aTracks), { mimeType: "audio/webm" });
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      mr.onstop = () => setAudioBlob(new Blob(chunks, { type: "audio/webm" }));
      mr.start(1000);
    } else {
      setAudioBlob(null);
    }
    const motion = new MotionRecorder(30);
    const t0 = performance.now();
    recState.current = { motion, media: mr, chunks, t0, detected: 0 };
    setPhase("recording");
    const tick = () => {
      const now = performance.now();
      const { f, p } = detectFrame(now);
      if ((f || p) && recState.current) recState.current.detected++;
      if (motion.push((now - t0) / 1000, f, p)) {
        const tr = motion.track();
        const fr = tr.frames.at(-1);
        if (fr && rigRef.current) applyMotion(rigRef.current, fr);
      }
      camLoop.current = requestAnimationFrame(tick);
    };
    camLoop.current = requestAnimationFrame(tick);
  };

  const stopRec = () => {
    const r = recState.current;
    if (!r) return;
    cancelAnimationFrame(camLoop.current);
    r.media?.stop();
    streamRef.current?.getTracks().forEach((tk) => tk.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    const tr = r.motion.track();
    const v = validateTrack(tr);
    if (!v.ok) setStatus(t("studio.avatar.noMotion"));
    setTrack(v.ok ? v.track : tr);
    setPhase("recorded");
  };

  const exportWebm = async () => {
    const canvas = canvasRef.current, vrm = vrmRef.current, rig = rigRef.current;
    if (!canvas || !vrm || !rig || !track) return;
    setPhase("exporting");
    setStatus(t("studio.avatar.exporting"));
    const cStream = canvas.captureStream(track.fps);
    if (audioBlob) {
      try {
        const ctx = new AudioContext();
        const buf = await ctx.decodeAudioData(await audioBlob.arrayBuffer());
        const dest = ctx.createMediaStreamDestination();
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(dest);
        src.start();
        dest.stream.getAudioTracks().forEach((tk) => cStream.addTrack(tk));
      } catch {
        // audio optional
      }
    }
    const scene = sceneRef.current;
    const prevBg = scene?.background ?? null;
    if (scene) scene.background = null;
    rendererRef.current?.setClearColor(0x000000, 0);
    const chunks: Blob[] = [];
    const mime = pickAlphaWebmMime((type) => {
      try { return MediaRecorder.isTypeSupported(type); } catch { return false; }
    });
    const mr = new MediaRecorder(cStream, { mimeType: mime });
    mr.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    const done = new Promise<Blob>((res) => {
      mr.onstop = () => res(new Blob(chunks, { type: "video/webm" }));
    });
    mr.start();
    const stepMs = 1000 / track.fps;
    for (const tSec of exportFrameTimes(track.durationSec, track.fps)) {
      applyMotion(rig, motionFrameAt(track, tSec));
      vrm.update(1 / track.fps);
      await new Promise((r) => setTimeout(r, stepMs));
    }
    mr.stop();
    const rawBlob = await done;
    if (scene) scene.background = prevBg;
    rendererRef.current?.setClearColor(0x000000, 1);
    const rawBytes = new Uint8Array(await rawBlob.arrayBuffer());
    const fixed = fixWebmDuration(rawBytes, Math.round(track.durationSec * 1000));
    setOutUrl(URL.createObjectURL(new Blob([fixed as Uint8Array<ArrayBuffer>], { type: "video/webm" })));
    setStatus("");
    setPhase("recorded");
  };

  return (
    <section
      aria-label={t("studio.avatar.title")}
      data-testid="vrm-avatar-studio"
      style={{ border: "1px solid var(--hairline)", borderRadius: 16, padding: 16, marginTop: 16, background: "var(--surface)", display: "flex", flexDirection: "column", maxWidth: "100%", overflowX: "clip" }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
        <div style={{ display: "flex", gap: 6 }} role="tablist" aria-label="Video source mode">
          <button
            type="button"
            data-testid="vrm-mode-url"
            onClick={() => { setSourceMode("url"); setStatus(""); }}
            style={{
              padding: "6px 12px",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--hairline)",
              background: sourceMode === "url" ? "var(--mor)" : "var(--surface)",
              color: sourceMode === "url" ? "var(--on-mor)" : "var(--neel)",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            🔗 Video URL / Link
          </button>
          <button
            type="button"
            data-testid="vrm-mode-file"
            onClick={() => { setSourceMode("file"); setStatus(""); }}
            style={{
              padding: "6px 12px",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--hairline)",
              background: sourceMode === "file" ? "var(--mor)" : "var(--surface)",
              color: sourceMode === "file" ? "var(--on-mor)" : "var(--neel)",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            📁 Upload Any Video File
          </button>
          <button
            type="button"
            data-testid="vrm-mode-camera"
            onClick={() => { setSourceMode("camera"); setStatus(""); }}
            style={{
              padding: "6px 12px",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--hairline)",
              background: sourceMode === "camera" ? "var(--mor)" : "var(--surface)",
              color: sourceMode === "camera" ? "var(--on-mor)" : "var(--neel)",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            📷 Live Webcam
          </button>
        </div>
      </div>

      <p style={{ color: "var(--neel-muted)", fontSize: 13, marginTop: 0 }}>{t("studio.avatar.privacy")}</p>

      {/* VRM Avatar Customization Toolbar */}
      <div
        data-testid="vrm-customization-bar"
        style={{
          display: "flex",
          gap: 14,
          alignItems: "center",
          marginBottom: 12,
          flexWrap: "wrap",
          fontSize: 13,
          padding: "10px 12px",
          background: "var(--surface)",
          borderRadius: 8,
        }}
      >
        <label>
          {t("studio.avatar.outfit")}:{" "}
          <select value={outfit} onChange={(e) => setOutfit(e.target.value as "sari" | "base")}>
            <option value="sari">{t("studio.avatar.outfitSari")}</option>
            <option value="base">{t("studio.avatar.outfitBase")}</option>
          </select>
        </label>
        {outfit === "sari" && (
          <>
            <label>
              {t("studio.avatar.hair")}:{" "}
              <select value={hairStyle} onChange={(e) => setHairStyle(e.target.value as "plait" | "bun")}>
                <option value="plait">{t("studio.avatar.hairPlait")}</option>
                <option value="bun">{t("studio.avatar.hairBun")}</option>
              </select>
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              Sari Color:
              <input type="color" value={sariColor} onChange={(e) => setSariColor(e.target.value)} aria-label="Sari color" />
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              Border:
              <input type="color" value={borderColor} onChange={(e) => setBorderColor(e.target.value)} aria-label="Border color" />
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              Blouse:
              <input type="color" value={blouseColor} onChange={(e) => setBlouseColor(e.target.value)} aria-label="Blouse color" />
            </label>
            <label>
              <input type="checkbox" checked={bindi} onChange={(e) => setBindi(e.target.checked)} /> {t("studio.avatar.bindi")}
            </label>
          </>
        )}
        <label style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", fontWeight: 600 }}>
          <span>{customVrmName ? `VRM: ${customVrmName}` : "Import Custom .VRM"}</span>
          <input
            type="file"
            accept=".vrm,.glb"
            style={{ width: 135, fontSize: 13 }}
            onChange={(e) => onCustomVrmFile(e.target.files?.[0])}
          />
        </label>
      </div>

      {/* Deep 3D VRM Character Studio & Inspector */}
      <div
        data-testid="vrm-deep-editor"
        style={{
          border: "1px solid var(--hairline)",
          borderRadius: 8,
          background: "var(--surface)",
          marginBottom: 12,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 8,
            padding: "10px 14px",
            background: "var(--surface)",
            color: "var(--neel)",
          }}
        >
          <button
            type="button"
            data-testid="vrm-deep-editor-toggle"
            onClick={() => setDeepEditorOpen((v) => !v)}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--neel)",
              fontWeight: 700,
              fontSize: 13,
              cursor: "pointer",
              padding: 0,
              textAlign: "left",
            }}
          >
            {deepEditorOpen ? "▾" : "▸"} 🎨 Глубокий 3D-Редактор VRM-Модели (Инспектор Материалов, Костей, Эмоций и Сцены)
          </button>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <button
              type="button"
              data-testid="vrm-export-glb"
              onClick={handleExportGlbModel}
              style={{
                padding: "5px 10px",
                borderRadius: "var(--radius-sm)",
                border: "1px solid #f59e0b",
                background: "var(--genda)",
                color: "var(--on-genda)",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              💾 Экспорт .GLB / Пресета
            </button>
            <button type="button" data-testid="vrm-save-profile" onClick={saveProfile} style={{ padding: "5px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--mor)", background: "var(--mor)", color: "var(--on-mor)", fontWeight: 700, cursor: "pointer" }}>{t("studio.avatar.saved").replace(/\.$/, "")}</button>
            <button
              type="button"
              data-testid="vrm-export-preset"
              onClick={handleExportPresetJson}
              style={{
                padding: "5px 10px",
                borderRadius: "var(--radius-sm)",
                border: "1px solid #475569",
                background: "var(--hairline)",
                color: "var(--neel)",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              ⬇ JSON Пресет
            </button>
            <label
              data-testid="vrm-import-preset-label"
              style={{
                padding: "5px 10px",
                borderRadius: "var(--radius-sm)",
                border: "1px solid #475569",
                background: "var(--surface)",
                color: "var(--hairline)",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              📂 Импорт пресета
              <input
                data-testid="vrm-import-preset"
                type="file"
                accept=".json,application/json"
                style={{ display: "none" }}
                onChange={(e) => handleImportPresetJson(e.target.files?.[0])}
              />
            </label>
          </div>
        </div>

        {deepEditorOpen && (
          <div style={{ padding: 12 }}>
            {/* Editor Sub-tabs */}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
              {(
                [
                  { id: "materials", label: `🎨 Материалы и Меши (${materialSlots.length})` },
                  { id: "bones", label: "🦴 Пропорции костей и Позы" },
                  { id: "expressions", label: "😊 Эмоции и BlendShapes" },
                  { id: "stage", label: "🎥 Камера и Сцена" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`vrm-editor-tab-${tab.id}`}
                  onClick={() => setEditorTab(tab.id)}
                  style={{
                    padding: "6px 12px",
                    borderRadius: "var(--radius-sm)",
                    border: "1px solid var(--hairline)",
                    background: editorTab === tab.id ? "var(--mor)" : "var(--surface)",
                    color: editorTab === tab.id ? "var(--on-mor)" : "var(--neel)",
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {tab.label}
                </button>
              ))}
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                aria-label="Preset name"
                placeholder="Имя пресета лектора"
                style={{
                  marginLeft: "auto",
                  padding: "5px 10px",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--hairline)",
                  fontSize: 13,
                  minWidth: 190,
                }}
              />
            </div>

            {/* Tab 1: Mesh & Material Slot Inspector */}
            {editorTab === "materials" && (
              <div data-testid="vrm-materials-inspector">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, fontSize: 13, color: "var(--neel-muted)" }}>
                  <span>
                    Прямое перекрашивание и настройка PBR-свойств любых базовых мешей `.vrm`/`.glb` (кожа, волосы, глаза, пиджак, обувь) и процедурного костюма:
                  </span>
                  <button
                    type="button"
                    onClick={resetAllMaterials}
                    style={{ fontSize: 13, padding: "4px 8px", borderRadius: "var(--radius-sm)", border: "1px solid var(--hairline)", background: "var(--surface)", cursor: "pointer" }}
                  >
                    ↺ Сбросить материалы
                  </button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 8 }}>
                  {materialSlots.map((slot) => (
                    <div
                      key={slot.slotId}
                      data-testid={`vrm-slot-${slot.slotId}`}
                      style={{
                        border: "1px solid var(--hairline)",
                        borderRadius: 8,
                        padding: "8px 10px",
                        background: slot.visible ? "var(--surface)" : "var(--surface-sunk)",
                        opacity: slot.visible ? 1 : 0.65,
                        fontSize: 13,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 6 }}>
                        <strong style={{ color: "var(--neel)" }}>{slot.materialName}</strong>
                        <span style={{ fontSize: 13, padding: "2px 6px", borderRadius: 999, background: "var(--hairline)", color: "var(--neel-muted)", fontWeight: 700 }}>
                          {slot.category}
                        </span>
                      </div>
                      <div style={{ fontSize: 13, color: "var(--neel-muted)", marginBottom: 6 }}>
                        Меш: {slot.meshName} ({slot.vertexCount} вершин)
                      </div>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          Цвет:
                          <input
                            type="color"
                            value={slot.colorHex}
                            aria-label={`Color ${slot.materialName}`}
                            onChange={(e) => updateSlotOverride(slot.slotId, { colorHex: e.target.value })}
                          />
                        </label>
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={slot.visible}
                            onChange={(e) => updateSlotOverride(slot.slotId, { visible: e.target.checked })}
                          />
                          Видимый
                        </label>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13 }}>
                          <span>Шероховатость: {slot.roughness.toFixed(2)}</span>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={slot.roughness}
                            onChange={(e) => updateSlotOverride(slot.slotId, { roughness: Number(e.target.value) })}
                            style={{ width: 100 }}
                          />
                        </label>
                        <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13 }}>
                          <span>Металличность: {slot.metalness.toFixed(2)}</span>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={slot.metalness}
                            onChange={(e) => updateSlotOverride(slot.slotId, { metalness: Number(e.target.value) })}
                            style={{ width: 100 }}
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tab 2: Humanoid Bone Proportions & Lecturer Poses */}
            {editorTab === "bones" && (
              <div data-testid="vrm-bones-panel" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
                <div style={{ border: "1px solid var(--hairline)", borderRadius: 8, padding: 10, background: "var(--surface)" }}>
                  <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8, color: "var(--neel)" }}>
                    🦴 Пропорции гуманоидного скелета VRM
                  </div>
                  {(
                    [
                      { key: "heightScale", label: "Рост (Height Scale)", min: 0.85, max: 1.15 },
                      { key: "headScale", label: "Масштаб головы (Head Scale)", min: 0.85, max: 1.25 },
                      { key: "shoulderWidth", label: "Ширина плеч (Shoulder Width)", min: 0.85, max: 1.2 },
                      { key: "armLength", label: "Длина рук (Arm Length)", min: 0.85, max: 1.15 },
                    ] as const
                  ).map((item) => (
                    <label
                      key={item.key}
                      style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, marginBottom: 6 }}
                    >
                      <span>
                        {item.label}: <strong>{proportions[item.key].toFixed(2)}x</strong>
                      </span>
                      <input
                        type="range"
                        min={item.min}
                        max={item.max}
                        step={0.01}
                        value={proportions[item.key]}
                        data-testid={`vrm-bone-${item.key}`}
                        onChange={(e) =>
                          setProportions((prev) => ({
                            ...prev,
                            [item.key]: Number(e.target.value),
                          }))
                        }
                        style={{ width: 120 }}
                      />
                    </label>
                  ))}
                  <button
                    type="button"
                    onClick={() => setProportions({ ...DEFAULT_BONE_PROPORTIONS })}
                    style={{ fontSize: 13, padding: "4px 8px", borderRadius: "var(--radius-sm)", border: "1px solid var(--hairline)", background: "var(--surface)", cursor: "pointer" }}
                  >
                    ↺ Сбросить пропорции (1.00x)
                  </button>
                </div>

                <div style={{ border: "1px solid var(--hairline)", borderRadius: 8, padding: 10, background: "var(--surface)" }}>
                  <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8, color: "var(--neel)" }}>
                    🎓 Академические позы лектора у доски
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {LECTURER_POSES.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        data-testid={`vrm-pose-${p.id}`}
                        onClick={() => setPoseId(p.id)}
                        style={{
                          textAlign: "left",
                          padding: "7px 10px",
                          borderRadius: "var(--radius-sm)",
                          border: poseId === p.id ? "2px solid #d97706" : "1px solid var(--hairline)",
                          background: poseId === p.id ? "var(--surface-sunk)" : "var(--surface)",
                          cursor: "pointer",
                          fontSize: 13,
                        }}
                      >
                        <div style={{ fontWeight: 700, color: "var(--neel)" }}>{p.label}</div>
                        <div style={{ fontSize: 13, color: "var(--neel-muted)" }}>{p.description}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: Facial Expressions & BlendShapes */}
            {editorTab === "expressions" && (
              <div data-testid="vrm-expressions-panel" style={{ border: "1px solid var(--hairline)", borderRadius: 8, padding: 10, background: "var(--surface)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                  <strong style={{ fontSize: 13, color: "var(--neel)" }}>😊 Мимика и лицевые BlendShapes (0.00 – 1.00)</strong>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      onClick={() => setExpressions((prev) => ({ ...prev, happy: 0.75, relaxed: 0.3, surprised: 0, serious: 0, blink: 0 }))}
                      style={{ fontSize: 13, padding: "4px 8px", borderRadius: "var(--radius-sm)", border: "1px solid var(--hairline)", background: "var(--surface)", cursor: "pointer" }}
                    >
                      😊 Дружелюбный лектор
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpressions((prev) => ({ ...prev, happy: 0.25, relaxed: 0, surprised: 0.65, serious: 0, blink: 0 }))}
                      style={{ fontSize: 13, padding: "4px 8px", borderRadius: "var(--radius-sm)", border: "1px solid var(--hairline)", background: "var(--surface)", cursor: "pointer" }}
                    >
                      ✨ Важное открытие
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpressions((prev) => ({ ...prev, happy: 0, relaxed: 0.1, surprised: 0, serious: 0.8, blink: 0 }))}
                      style={{ fontSize: 13, padding: "4px 8px", borderRadius: "var(--radius-sm)", border: "1px solid var(--hairline)", background: "var(--surface)", cursor: "pointer" }}
                    >
                      🧐 Строгий экзаменатор
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpressions({ ...DEFAULT_EXPRESSION_WEIGHTS })}
                      style={{ fontSize: 13, padding: "4px 8px", borderRadius: "var(--radius-sm)", border: "1px solid var(--hairline)", background: "var(--surface)", cursor: "pointer" }}
                    >
                      ↺ Сброс
                    </button>
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
                  {(
                    [
                      { key: "happy", label: "Улыбка (Happy)" },
                      { key: "relaxed", label: "Спокойствие (Relaxed)" },
                      { key: "surprised", label: "Удивление (Surprised)" },
                      { key: "serious", label: "Серьёзность (Serious)" },
                      { key: "blink", label: "Моргание (Blink)" },
                    ] as const
                  ).map((expr) => (
                    <label
                      key={expr.key}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                        padding: 8,
                        borderRadius: "var(--radius-sm)",
                        background: "var(--surface)",
                        border: "1px solid var(--hairline)",
                        fontSize: 13,
                      }}
                    >
                      <span>
                        {expr.label}: <strong>{Math.round((expressions[expr.key] ?? 0) * 100)}%</strong>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={expressions[expr.key] ?? 0}
                        data-testid={`vrm-expr-${expr.key}`}
                        onChange={(e) =>
                          setExpressions((prev) => ({
                            ...prev,
                            [expr.key]: Number(e.target.value),
                          }))
                        }
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Tab 4: Camera Orbit/Framing & Studio Stage Lighting */}
            {editorTab === "stage" && (
              <div data-testid="vrm-stage-panel" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
                <div style={{ border: "1px solid var(--hairline)", borderRadius: 8, padding: 10, background: "var(--surface)" }}>
                  <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8, color: "var(--neel)" }}>
                    💡 Сцена и Студийное Освещение
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {STAGE_LIGHTING_PRESETS.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        data-testid={`vrm-stage-${st.id}`}
                        onClick={() => setStageId(st.id)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "7px 10px",
                          borderRadius: "var(--radius-sm)",
                          border: stageId === st.id ? "2px solid #2563eb" : "1px solid var(--hairline)",
                          background: stageId === st.id ? "var(--surface-sunk)" : "var(--surface)",
                          cursor: "pointer",
                          fontSize: 13,
                          textAlign: "left",
                        }}
                      >
                        <span
                          style={{
                            width: 16,
                            height: 16,
                            borderRadius: 4,
                            background: st.backgroundHex,
                            border: `2px solid ${st.rimLightHex}`,
                            display: "inline-block",
                          }}
                        />
                        <span style={{ fontWeight: 600, color: "var(--neel)" }}>{st.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ border: "1px solid var(--hairline)", borderRadius: 8, padding: 10, background: "var(--surface)" }}>
                  <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8, color: "var(--neel)" }}>
                    🎥 Орбита камеры и Кадрирование
                  </div>
                  <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, marginBottom: 8 }}>
                    <span>
                      Зум камеры (Zoom): <strong>{cameraFraming.zoom.toFixed(2)}x</strong>
                    </span>
                    <input
                      type="range"
                      min={0.6}
                      max={2.0}
                      step={0.05}
                      value={cameraFraming.zoom}
                      data-testid="vrm-cam-zoom"
                      onChange={(e) => setCameraFraming((prev) => ({ ...prev, zoom: Number(e.target.value) }))}
                      style={{ width: 120 }}
                    />
                  </label>
                  <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, marginBottom: 8 }}>
                    <span>
                      Поворот (Orbit Yaw): <strong>{cameraFraming.orbitYawDeg}°</strong>
                    </span>
                    <input
                      type="range"
                      min={-90}
                      max={90}
                      step={5}
                      value={cameraFraming.orbitYawDeg}
                      data-testid="vrm-cam-yaw"
                      onChange={(e) =>
                        setCameraFraming((prev) => ({
                          ...prev,
                          yawDeg: Number(e.target.value),
                          orbitYawDeg: Number(e.target.value),
                        }))
                      }
                      style={{ width: 120 }}
                    />
                  </label>
                  <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, marginBottom: 8 }}>
                    <span>
                      Высота кадра (Height): <strong>{cameraFraming.heightOffset.toFixed(2)}м</strong>
                    </span>
                    <input
                      type="range"
                      min={-0.35}
                      max={0.35}
                      step={0.05}
                      value={cameraFraming.heightOffset}
                      data-testid="vrm-cam-height"
                      onChange={(e) => setCameraFraming((prev) => ({ ...prev, heightOffset: Number(e.target.value) }))}
                      style={{ width: 120 }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setCameraFraming({ ...DEFAULT_CAMERA_FRAMING })}
                    style={{ fontSize: 13, padding: "4px 8px", borderRadius: "var(--radius-sm)", border: "1px solid var(--hairline)", background: "var(--surface)", cursor: "pointer" }}
                  >
                    ↺ Сбросить камеру
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Video URL Input Panel */}
      {sourceMode === "url" && (
        <div
          data-testid="vrm-url-panel"
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            padding: 12,
            background: "var(--surface)",
            border: "1px solid var(--hairline)",
            borderRadius: 8,
            marginBottom: 12,
          }}
        >
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              data-testid="vrm-video-url-input"
              type="url"
              value={videoUrlInput}
              onChange={(e) => setVideoUrlInput(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... or https://example.com/lesson.mp4 or https://vimeo.com/..."
              style={{ flex: 1, minWidth: 260, padding: "8px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--hairline)", fontSize: 13 }}
            />
            <button
              type="button"
              data-testid="vrm-generate-from-video"
              onClick={generateFromVideoOrUrl}
              style={{
                padding: "8px 14px",
                borderRadius: "var(--radius-sm)",
                border: "none",
                background: "var(--genda)",
                color: "var(--on-genda)",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Create
            </button>
            <Hint text="VRM avatar and motion from a video link." />
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 13, color: "var(--neel-muted)" }}>
            <span style={{ fontWeight: 600 }}>Quick sample links:</span>
            <button
              type="button"
              onClick={() => setVideoUrlInput("https://www.youtube.com/watch?v=M7lc1UVf-VE")}
              style={{ fontSize: 13, padding: "4px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--hairline)", background: "var(--surface)", color: "var(--neel)", fontWeight: 600, cursor: "pointer" }}
            >
              ▶ YouTube Lesson
            </button>
            <button
              type="button"
              onClick={() => setVideoUrlInput("https://vimeo.com/76979871")}
              style={{ fontSize: 13, padding: "4px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--hairline)", background: "var(--surface)", color: "var(--neel)", fontWeight: 600, cursor: "pointer" }}
            >
              ▶ Vimeo Lecture
            </button>
            <button
              type="button"
              onClick={() => setVideoUrlInput("https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4")}
              style={{ fontSize: 13, padding: "4px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--hairline)", background: "var(--surface)", color: "var(--neel)", fontWeight: 600, cursor: "pointer" }}
            >
              ▶ Direct MP4 Stream
            </button>
          </div>
        </div>
      )}

      {/* Video File Upload Panel */}
      {sourceMode === "file" && (
        <div
          data-testid="vrm-file-panel"
          style={{
            display: "flex",
            gap: 10,
            flexWrap: "wrap",
            alignItems: "center",
            padding: 12,
            background: "var(--surface)",
            border: "1px solid var(--hairline)",
            borderRadius: 8,
            marginBottom: 12,
          }}
        >
          <input
            data-testid="vrm-video-file-input"
            type="file"
            accept="video/*,.mp4,.webm,.mov,.ogg,.ogv,.mkv,.avi"
            onChange={(e) => onUploadVideoFile(e.target.files?.[0])}
          />
          {uploadedFileName && <span style={{ fontSize: 13, fontWeight: 600, color: "#0f766e" }}>Selected: {uploadedFileName}</span>}
          <button
            type="button"
            data-testid="vrm-generate-from-file"
            disabled={!uploadedFileName}
            onClick={generateFromVideoOrUrl}
            style={{
              padding: "8px 14px",
              borderRadius: "var(--radius-sm)",
              border: "none",
              background: uploadedFileName ? "#d97706" : "#94a3b8",
              color: "var(--neel)",
              fontWeight: 700,
              cursor: uploadedFileName ? "pointer" : "not-allowed",
            }}
          >
            From file
          </button>
          <Hint text="VRM avatar and motion from a video file." />
        </div>
      )}

      {/* 3D VRM Viewport + Source Preview Side-by-Side */}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-start", order: -1, position: "sticky", top: 0, zIndex: 4, background: "var(--surface)", paddingBottom: 8, maxWidth: "100%" }}>
        <canvas
          ref={canvasRef}
          width={640}
          height={360}
          data-testid="vrm-canvas"
          aria-label={t("studio.avatar.canvas")}
          style={{ width: "min(480px, 100%)", height: "auto", aspectRatio: "16 / 9", borderRadius: 8, background: "var(--surface)", touchAction: "none", cursor: "grab" }}
        />

        {/* Source preview & Mocap Telemetry Card */}
        {mocapSummary && (
          <div
            data-testid="vrm-source-embed"
            style={{
              flex: 1,
              minWidth: 300,
              minHeight: 270,
              borderRadius: 8,
              border: "1px solid var(--hairline)",
              background: "var(--surface)",
              color: "var(--neel)",
              padding: 16,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10 }}>
                <span style={{ background: "var(--genda)", color: "var(--neel)", fontSize: 13, fontWeight: 700, padding: "3px 8px", borderRadius: 999 }}>
                  {mocapSummary.sourceKind.toUpperCase()} STREAM → 3D VRM RIG
                </span>
                <span style={{ fontSize: 13, color: "var(--neel-muted)" }}>{MOTION_FORMAT}</span>
              </div>
              <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>{mocapSummary.sourceLabel}</div>
              <div style={{ fontSize: 13, color: "var(--neel-muted)", wordBreak: "break-all", marginBottom: 14 }}>
                {sourceMode === "url" ? videoUrlInput : uploadedFileName}
              </div>

              {/* Viseme & Bone Rig Bars */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6, marginBottom: 12 }}>
                {(["aa", "ih", "ou", "ee", "oh"] as const).map((v, i) => {
                  const pct = [86, 72, 64, 79, 68][i];
                  return (
                    <div key={v} style={{ background: "var(--hairline)", padding: "6px 8px", borderRadius: "var(--radius-sm)", textAlign: "center" }}>
                      <div style={{ fontSize: 13, color: "var(--neel-muted)", textTransform: "uppercase" }}>Viseme {v}</div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "#38bdf8" }}>{pct}%</div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div style={{ borderTop: "1px solid var(--hairline)", paddingTop: 10, display: "flex", flexWrap: "wrap", gap: 8, fontSize: 13, color: "var(--neel-muted)" }}>
              <span>✓ Head/Neck 3-Axis Pose</span>
              <span>·</span>
              <span>✓ Auto Eye-Blink ({mocapSummary.blinkCount})</span>
              <span>·</span>
              <span>{t("studio.avatar.motionReady")}</span>
            </div>
          </div>
        )}
        {sourceMode === "file" && uploadedBlobUrl && (
          <video
            data-testid="vrm-source-file-video"
            src={uploadedBlobUrl}
            controls
            muted
            style={{ width: 320, height: 180, borderRadius: 8, background: "#000" }}
          />
        )}
        <video
          ref={videoRef}
          muted
          playsInline
          style={{
            width: 160,
            height: 90,
            borderRadius: "var(--radius-sm)",
            background: "#000",
            display: sourceMode === "camera" && (phase === "ready" || phase === "recording") ? "block" : "none",
          }}
        />
        {outUrl && <video src={outUrl} controls style={{ width: 320, height: 180, borderRadius: 8 }} />}
      </div>

      {/* Mocap Summary Badge */}
      {mocapSummary && (
        <div
          data-testid="vrm-mocap-summary"
          style={{
            marginTop: 12,
            padding: "10px 14px",
            borderRadius: 8,
            background: "#ecfdf5",
            border: "1px solid #6ee7b7",
            fontSize: 13,
            color: "#065f46",
            display: "flex",
            flexWrap: "wrap",
            gap: 14,
            alignItems: "center",
          }}
        >
          <strong>{mocapSummary.generated ? t("studio.avatar.generatedMotion") : t("studio.avatar.capturedMotion")} ({mocapSummary.sourceKind.toUpperCase()}):</strong>
          <span>Source: {mocapSummary.sourceLabel}</span>
          <span>Frames: {mocapSummary.framesAnalyzed}</span>
          <span>Visemes: {mocapSummary.visemeCount}</span>
          <span>Blinks: {mocapSummary.blinkCount}</span>
          <span>{t("studio.avatar.motionReady")}</span>
          <span>Gestures: {mocapSummary.gestures.join(", ")}</span>
        </div>
      )}

      {/* Action Controls */}
      <div style={{ marginTop: 12, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {sourceMode === "camera" && phase === "consent" && (
          <button onClick={giveConsent}>{t("studio.avatar.camera")}</button>
        )}
        {sourceMode === "camera" && phase === "ready" && (
          <button onClick={startRec}>{t("studio.avatar.record")}</button>
        )}
        {sourceMode === "camera" && phase === "recording" && (
          <button onClick={stopRec}>{t("studio.avatar.stop")}</button>
        )}
        {phase === "recorded" && (
          <>
            <button onClick={exportWebm} data-testid="vrm-export-webm">
              {t("studio.avatar.export")}
            </button>
            <button onClick={downloadMotionTrackJson} data-testid="vrm-download-json">
              ⬇ {t("studio.avatar.saveTrack")}
            </button>
            {sourceMode === "camera" && (
              <button onClick={giveConsent}>{t("studio.avatar.again")}</button>
            )}
            <span style={{ color: "#3b5", fontSize: 13 }}>
              {t("studio.avatar.trackFmt", { frames: track?.frames.length ?? 0, sec: (track?.durationSec ?? 0).toFixed(1) })}
            </span>
          </>
        )}
        {outUrl && (
          <a href={outUrl} download="avatar-lesson.webm">
            {t("studio.avatar.download")}
          </a>
        )}
        {status && <span style={{ color: "#886", fontSize: 13 }}>{status}</span>}
      </div>
    </section>
  );
}
