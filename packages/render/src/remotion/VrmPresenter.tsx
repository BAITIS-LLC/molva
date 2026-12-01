import { useFrame, useThree } from "@react-three/fiber";
import { VRMLoaderPlugin, type VRM } from "@pixiv/three-vrm";
import { applyPresenterPose, dressPresenter, framePresenterCamera } from "@saitory/presenter3d";
import { ThreeCanvas } from "@remotion/three";
import { useEffect, useRef, useState } from "react";
import { useCurrentFrame, useDelayRender, useVideoConfig } from "remotion";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { PresenterLook } from "../manifest";
import { blinkAmount, mouthExpression, nodPitch } from "../presenter-pose";
import type { GestureMark, VisemeEvent } from "../visemes";

function tintFor(name: string, look: PresenterLook | undefined): string | undefined {
  if (!look) return undefined;
  const n = name.toLowerCase();
  if (look.slots) {
    for (const [id, hex] of Object.entries(look.slots)) {
      const key = id.toLowerCase();
      if (n === key || n.includes(key)) return hex;
    }
  }
  if (/(hair|bangs|plait|bun)/.test(n)) return look.hair;
  if (/(eye|iris|lash|brow|pupil)/.test(n)) return look.eyes;
  if (/(skin|face|body|ear|neck)/.test(n)) return look.skin;
  if (/(cloth|outfit|sari|blouse|dress|shirt|wear)/.test(n)) return look.outfit;
  if (/(bindi|jewel|acc|gold|metal|earring)/.test(n)) return look.accessory;
  return undefined;
}

function tintMaterial(mat: THREE.Material, hex: string) {
  const color = new THREE.Color(hex);
  const m = mat as THREE.Material & {
    color?: THREE.Color;
    uniforms?: { litFactor?: { value?: THREE.Color } };
  };
  if (m.color?.isColor) m.color.copy(color);
  const lit = m.uniforms?.litFactor?.value;
  if (lit?.isColor) lit.copy(color);
  mat.needsUpdate = true;
}

function applyLook(root: THREE.Object3D, look: PresenterLook | undefined) {
  if (!look) return;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const hex = tintFor(mat?.name || mesh.name || "", look);
      if (hex && mat) tintMaterial(mat, hex);
    }
  });
}

function poseVrm(
  vrm: VRM,
  frame: number,
  fps: number,
  visemes: readonly VisemeEvent[],
  blinks: readonly number[],
  gestures: readonly GestureMark[],
) {
  applyPresenterPose(vrm, frame, fps, {
    nod: nodPitch(frame, gestures),
    blink: blinkAmount(frame, blinks),
    mouth: mouthExpression(frame, visemes),
  });
}

function VrmModel({
  url,
  look,
  visemes,
  blinks,
  gestures,
}: {
  url: string;
  look: PresenterLook | undefined;
  visemes: readonly VisemeEvent[];
  blinks: readonly number[];
  gestures: readonly GestureMark[];
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { delayRender, continueRender } = useDelayRender();
  const advance = useThree((s) => s.advance);
  const [vrm, setVrm] = useState<VRM | null>(null);
  const hold = useRef<number | null>(null);
  const released = useRef(false);
  const framed = useRef(false);

  const release = () => {
    if (released.current || hold.current === null) return;
    released.current = true;
    continueRender(hold.current);
  };

  useEffect(() => {
    let alive = true;
    released.current = false;
    hold.current = delayRender("Loading presenter VRM");
    const loader = new GLTFLoader();
    loader.setCrossOrigin("anonymous");
    loader.register((parser) => new VRMLoaderPlugin(parser));
    loader.load(
      url,
      (gltf) => {
        if (!alive) return;
        const loaded = gltf.userData.vrm as VRM | undefined;
        if (!loaded) {
          release();
          return;
        }
        dressPresenter(loaded, { ...(look?.outfit ? { outfit: look.outfit } : {}), ...(look?.accessory ? { accessory: look.accessory } : {}) });
        applyLook(loaded.scene, look);
        console.info("PRESENTER_VRM_READY");
        setVrm(loaded);
      },
      undefined,
      () => {
        if (!alive) return;
        console.info("PRESENTER_VRM_FALLBACK");
        release();
      },
    );
    return () => {
      alive = false;
      release();
    };
    // The look is reapplied below when it changes; reloading the file would restart the hold.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, delayRender, continueRender]);

  useEffect(() => {
    if (!vrm) return;
    framed.current = false;
    applyLook(vrm.scene, look);
    advance(0);
  }, [vrm, look, advance]);

  useFrame(({ camera }) => {
    const cam = camera as THREE.PerspectiveCamera;
    if (!vrm) {
      cam.lookAt(0, 1.2, 0);
      return;
    }
    if (!framed.current) {
      framePresenterCamera(vrm, cam);
      framed.current = true;
    }
    poseVrm(vrm, frame, fps, visemes, blinks, gestures);
    release();
  });

  if (!vrm) return <FallbackBust look={look} />;
  return <primitive object={vrm.scene} />;
}

function FallbackBust({ look }: { look: PresenterLook | undefined }) {
  const skin = look?.skin ?? "#f4cbb2";
  const hair = look?.hair ?? "#2b1d1c";
  const outfit = look?.outfit ?? "#b83250";
  return (
    <group position={[0, 1.05, 0]}>
      <mesh position={[0, 0.35, 0]}>
        <sphereGeometry args={[0.12, 24, 16]} />
        <meshStandardMaterial color={skin} />
      </mesh>
      <mesh position={[0, 0.48, 0.02]}>
        <sphereGeometry args={[0.11, 20, 12]} />
        <meshStandardMaterial color={hair} />
      </mesh>
      <mesh position={[0, 0.05, 0]}>
        <boxGeometry args={[0.28, 0.38, 0.14]} />
        <meshStandardMaterial color={outfit} />
      </mesh>
    </group>
  );
}

/** Real VRM mesh, posed from `useCurrentFrame()` so a headless still matches the player. */
export function VrmPresenter({
  url,
  width,
  height,
  look,
  visemes,
  blinks,
  gestures,
}: {
  url: string;
  width: number;
  height: number;
  look?: PresenterLook | undefined;
  visemes: VisemeEvent[];
  blinks: number[];
  gestures: GestureMark[];
}) {
  return (
    <ThreeCanvas
      width={Math.max(2, Math.round(width))}
      height={Math.max(2, Math.round(height))}
      gl={{ alpha: true, antialias: false, preserveDrawingBuffer: true }}
      dpr={1}
      camera={{ fov: 28, position: [0, 1.32, 0.88], near: 0.05, far: 20 }}
      style={{ width: "100%", height: "100%", backgroundColor: "transparent" }}
      onCreated={({ gl, scene }) => {
        gl.setClearColor(0x000000, 0);
        scene.background = null;
      }}
    >
      <ambientLight intensity={0.8} />
      <directionalLight position={[0.35, 1.7, 1.1]} intensity={1.2} />
      <VrmModel url={url} look={look} visemes={visemes} blinks={blinks} gestures={gestures} />
    </ThreeCanvas>
  );
}
