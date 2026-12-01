import { VRMLoaderPlugin, VRMUtils, type VRM } from "@pixiv/three-vrm";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { dressSari } from "./costume";
import { applyPresenterPose } from "./frame-pose";
import { applyPresenterOwnership } from "./presenter-meta";
import { RELAXED_POSE } from "./mocap";
import { vrmRig } from "./rig";

export interface PresenterDress {
  outfit?: string;
  accessory?: string;
}

/** Dress and relax the loaded VRM. The model file itself is not written. */
export function dressPresenter(vrm: VRM, look: PresenterDress = {}): void {
  applyPresenterOwnership(vrm.meta);
  if (vrm.meta?.metaVersion === "0") VRMUtils.rotateVRM0(vrm);
  vrm.scene.traverse((obj) => {
    obj.frustumCulled = false;
  });
  try {
    dressSari(vrm as never, {
      sari: look.outfit ?? "#b83250",
      border: look.accessory ?? "#e8b84b",
      blouse: "#2a5c45",
      bindi: true,
      hairStyle: "plait",
    });
    const rig = vrmRig(vrm);
    for (const [bone, euler] of Object.entries(RELAXED_POSE)) rig.setBoneRotation(bone, euler);
  } catch {
    /* A model without the expected bones still renders. */
  }
}

/** Bust framing used by the composition and the classroom canvas. */
export function framePresenterCamera(vrm: VRM, camera: THREE.PerspectiveCamera): void {
  vrm.update(0);
  const box = new THREE.Box3().setFromObject(vrm.scene);
  const size = box.getSize(new THREE.Vector3());
  const lookY = box.max.y - size.y * 0.2;
  camera.fov = 32;
  camera.position.set(0, lookY + size.y * 0.04, Math.max(box.max.z, 0.2) + size.y * 0.9);
  camera.lookAt(0, lookY, 0);
  camera.updateProjectionMatrix();
}

/**
 * Draw the presenter into a canvas. The pose is the same frame function the
 * video uses. Returns a dispose function.
 */
export function mountVrmCompanion(canvas: HTMLCanvasElement, opts: {
  url: string;
  fps?: number;
  look?: PresenterDress;
  speaking?: () => boolean;
}): () => void {
  const fps = opts.fps ?? 30;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 20);
  scene.add(new THREE.AmbientLight(0xffffff, 0.8));
  const key = new THREE.DirectionalLight(0xffffff, 1.2);
  key.position.set(0.35, 1.7, 1.1);
  scene.add(key);
  let vrm: VRM | null = null;
  let alive = true;
  const loader = new GLTFLoader();
  loader.setCrossOrigin("anonymous");
  loader.register((parser) => new VRMLoaderPlugin(parser));
  loader.load(opts.url, (gltf) => {
    if (!alive) return;
    const loaded = gltf.userData.vrm as VRM | undefined;
    if (!loaded) return;
    dressPresenter(loaded, opts.look ?? {});
    scene.add(loaded.scene);
    framePresenterCamera(loaded, camera);
    vrm = loaded;
  });
  const t0 = performance.now();
  let raf = 0;
  const tick = () => {
    if (!alive) return;
    const frame = Math.floor(((performance.now() - t0) / 1000) * fps);
    if (vrm) {
      const speaking = opts.speaking?.() ?? false;
      applyPresenterPose(vrm, frame, fps, speaking ? { mouth: { aa: 0.55, ih: 0, ou: 0, ee: 0, oh: 0 } } : undefined);
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  };
  const resize = () => {
    const w = Math.max(2, canvas.clientWidth || canvas.width || 160);
    const h = Math.max(2, canvas.clientHeight || canvas.height || 220);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);
  ro?.observe(canvas);
  raf = requestAnimationFrame(tick);
  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    ro?.disconnect();
    renderer.dispose();
  };
}
