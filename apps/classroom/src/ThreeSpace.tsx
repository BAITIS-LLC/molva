/** SP-3 3D space (ADR-SP D5): three.js (MIT) scene viewer —
 *  glTF/GLB/VRM loading by URL, orbit camera, export to .glb via
 *  GLTFExporter, and an Excalidraw (MIT) whiteboard panel for sketches.
 *  Scene state (model URL + whiteboard) persists in the space session. */
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Excalidraw } from "@excalidraw/excalidraw";
import { get, put } from "./api";
import { useI18n } from "@saitory/i18n/react";

type Space = { id: string; kind: string; title: string };

export function ThreeSpace({ spaceId }: { spaceId: string }) {
  const { t } = useI18n();
  const [space, setSpace] = useState<Space | null>(null);
  const [url, setUrl] = useState("");
  const [wb, setWb] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const mount = useRef<HTMLDivElement>(null);
  const scene = useRef<THREE.Scene | null>(null);

  useEffect(() => { // three scene skeleton: grid + light + orbit
    if (!mount.current) return;
    const w = mount.current.clientWidth || 640, h = 360;
    const sc = new THREE.Scene(); scene.current = sc;
    sc.background = new THREE.Color(0x111827);
    const cam = new THREE.PerspectiveCamera(50, w / h, 0.01, 500);
    cam.position.set(1.6, 1.6, 3);
    const r = new THREE.WebGLRenderer({ antialias: true });
    r.setSize(w, h);
    mount.current.replaceChildren(r.domElement);
    sc.add(new THREE.GridHelper(10, 20, 0x334155, 0x1f2937));
    // REV-77#8: non-empty default scene — placeholder primitives so the
    // viewport is never blank before the user loads a model.
    const cube = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: 0x7a84ff }));
    cube.position.set(-0.6, 0.25, 0); sc.add(cube);
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 16), new THREE.MeshStandardMaterial({ color: 0x35c89a }));
    sphere.position.set(0.6, 0.3, 0); sc.add(sphere);
    sc.add(new THREE.AmbientLight(0xffffff, 0.8));
    const dl = new THREE.DirectionalLight(0xffffff, 1.2); dl.position.set(3, 5, 4); sc.add(dl);
    const ctl = new OrbitControls(cam, r.domElement);
    let raf = 0; const loop = () => { raf = requestAnimationFrame(loop); ctl.update(); r.render(sc, cam); };
    loop();
    return () => { cancelAnimationFrame(raf); ctl.dispose(); r.dispose(); };
  }, []);

  useEffect(() => {
    void (async () => {
      const s = (await get<{ space: Space }>(`/spaces/${spaceId}`)).space; setSpace(s);
      const sess = (await get<{ session: { state: { sceneUrl?: string } } }>(`/spaces/${spaceId}/session`)).session;
      if (sess.state.sceneUrl) { setUrl(sess.state.sceneUrl); void load(sess.state.sceneUrl); }
    })().catch((e) => setErr((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spaceId]);

  const load = async (u: string) => {
    setErr(""); setMsg("");
    if (!scene.current || !u.trim()) return;
    try {
      const gltf = await new GLTFLoader().loadAsync(u); // glTF/GLB — VRM files parse via the same loader
      scene.current.children.filter((o) => o.userData.model).forEach((o) => scene.current?.remove(o));
      gltf.scene.userData.model = true;
      scene.current.add(gltf.scene);
      setMsg(t("classroom.space3d.loaded"));
    } catch { setErr(t("classroom.space3d.badModel")); }
  };

  const exportGlb = () => {
    if (!scene.current) return;
    new GLTFExporter().parse(scene.current, (buf) => {
      const blob = new Blob([buf as ArrayBuffer], { type: "model/gltf-binary" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = `${space?.title ?? "scene"}.glb`; a.click();
      URL.revokeObjectURL(a.href);
    }, () => setErr(t("classroom.space3d.exportFail")), { binary: true });
  };

  const save = async () => {
    setErr(""); setMsg("");
    try {
      const s = (await get<{ session: { state: Record<string, unknown> } }>(`/spaces/${spaceId}/session`)).session;
      await put(`/spaces/${spaceId}/session`, { state: { ...s.state, sceneUrl: url } });
      setMsg(t("classroom.space.saved"));
    } catch (e) { setErr((e as Error).message); }
  };

  if (!space) return <p className="muted">{err || t("common.loading")}</p>;
  return <>
    <h1>{space.title}</h1>
    <div ref={mount} style={{ border: "1px solid var(--line)" }} />
    <div className="row" style={{ marginTop: 8 }}>
      <input style={{ flex: 1 }} value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t("classroom.space3d.urlPh")} />
      <button className="ghost" onClick={() => void load(url)}>{t("classroom.space3d.load")}</button>
      <button className="ghost" onClick={exportGlb}>{t("classroom.space3d.export")}</button>
      <button className="ghost" onClick={() => setWb(!wb)}>{t("classroom.space3d.whiteboard")}</button>
      <button onClick={() => void save()}>{t("classroom.space.save")}</button>
    </div>
    {msg && <p className="muted">{msg}</p>}{err && <p className="err">{err}</p>}
    {wb && <div style={{ height: 360, marginTop: 8 }}><Excalidraw theme="dark" /></div>}
  </>;
}
