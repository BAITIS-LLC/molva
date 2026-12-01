/**
 * V-9c «Сари для ведущей» (Слава 23.10): a stylized sari, a traditional
 * hairstyle (centre parting + long plait) and an optional bindi, generated
 * procedurally and fitted to the loaded VRM body at runtime.
 *
 * Fitting: the body surface is sampled by ray casts around the vertical body
 * axis at many heights (and around each upper-arm axis), so the garments hug
 * this particular model without hand-made meshes. Garments that must follow
 * the body (blouse, sari wrap, sleeves, pallu) are
 * attached rigidly to the matching bones (chest, spine, hips, upper arms);
 * hair and bindi ride the head bone.
 *
 * Style: toon shading in the base palette, no religious symbols. The bindi is
 * a cultural adornment, but because it can signal religion it is OFF by
 * default and switched on only by the teacher who designs this presenter.
 */
import * as THREE from "three";
import { MeshBVH, acceleratedRaycast } from "three-mesh-bvh";

export interface SariOptions {
  sari?: string;      // main drape colour
  border?: string;    // zari border / pallu edge
  blouse?: string;    // choli
  hair?: string;
  bindi?: boolean;    // off by default
  bindiColor?: string;
  hairStyle?: "plait" | "bun";
}
export const SARI_DEFAULTS: Required<SariOptions> = {
  sari: "#0E7C86", border: "#F5A400", blouse: "#9A0050", hair: "#2B1D1C",
  bindi: false, bindiColor: "#8B1538", hairStyle: "plait",
};

/** Minimal view of a three-vrm VRM we need. */
export interface VrmForCostume {
  scene: THREE.Object3D;
  humanoid: { getRawBoneNode(name: string): THREE.Object3D | null };
}

const toon = (color: string, side: THREE.Side = THREE.FrontSide) => {
  const grad = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255, 200, 200, 200, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter;
  grad.needsUpdate = true;
  return new THREE.MeshToonMaterial({ color: new THREE.Color(color), gradientMap: grad, side });
};

const wpos = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());

/**
 * Body meshes of the VRM baked into static world-space copies for ray casting
 * (casting against a SkinnedMesh re-skins every vertex per ray — far too slow
 * for thousands of samples). Built once per dressing, never added to the scene.
 */
function bodyMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const v = new THREE.Vector3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData.costume) return;
    const src = m.geometry.getAttribute("position") as THREE.BufferAttribute;
    const pos = new Float32Array(src.count * 3);
    for (let i = 0; i < src.count; i++) {
      m.getVertexPosition(i, v); // applies skinning + morphs for SkinnedMesh
      v.applyMatrix4(m.matrixWorld);
      pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    if (m.geometry.index) g.setIndex(m.geometry.index);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    (g as THREE.BufferGeometry & { boundsTree?: MeshBVH }).boundsTree = new MeshBVH(g); // three-mesh-bvh (MIT)
    const baked = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    baked.raycast = acceleratedRaycast;
    baked.userData.src = m;
    baked.updateMatrixWorld(true);
    out.push(baked);
  });
  return out;
}

/**
 * Distance from `center` to the body surface along horizontal direction
 * `dir` (cast inward from outside). Returns null when nothing is hit.
 */
function surfaceRadius(ray: THREE.Raycaster, meshes: THREE.Mesh[], center: THREE.Vector3, dir: THREE.Vector3, reach = 0.6): number | null {
  const from = center.clone().addScaledVector(dir, reach);
  ray.set(from, dir.clone().negate());
  ray.far = reach;
  const hit = ray.intersectObjects(meshes, false)[0];
  return hit ? reach - hit.distance : null;
}

interface Ring { y: number; r: number[] } // radius per angle

/** Sample rings of body radius around a vertical axis through (cx, cz). */
function sampleRings(meshes: THREE.Mesh[], cx: number, cz: number, ys: number[], n: number, minR: number, maxR = Infinity): Ring[] {
  const ray = new THREE.Raycaster();
  return ys.map((y) => {
    const r: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const d = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
      r.push(Math.max(minR, surfaceRadius(ray, meshes, new THREE.Vector3(cx, y, cz), d) ?? minR));
    }
    // arms / hands hit by a ray read as huge radii — clamp to the ring's median
    const sorted = r.slice().sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)]!;
    // outliers become gaps, filled by interpolating the nearest good neighbours
    const bad = r.map((v) => (maxR < Infinity ? v > maxR : v > med * 2.0));
    const filled = r.map((v, i) => {
      if (!bad[i]) return v;
      let a = i, b = i, sa = 0, sb = 0;
      while (bad[a] && sa < n) { a = (a + n - 1) % n; sa++; }
      while (bad[b] && sb < n) { b = (b + 1) % n; sb++; }
      if (bad[a] || bad[b]) return med * 1.2;
      return r[a]! + (r[b]! - r[a]!) * (sa / (sa + sb));
    });
    return { y, r: filled };
  });
}

/** Smooth radii around the ring and along height (removes arm/finger spikes). */
function smoothRings(rings: Ring[], passes = 2): Ring[] {
  let cur = rings.map((g) => ({ y: g.y, r: g.r.slice() }));
  for (let p = 0; p < passes; p++) {
    cur = cur.map((g, gi) => ({
      y: g.y,
      r: g.r.map((v, i, a) => {
        const n = a.length;
        const around = (a[(i + n - 1) % n]! + 2 * v + a[(i + 1) % n]!) / 4;
        const up = cur[gi + 1]?.r[i] ?? v, down = cur[gi - 1]?.r[i] ?? v;
        return (around * 2 + up + down) / 4;
      }),
    }));
  }
  return cur;
}

/** Build a tube surface from rings (rings × angles), optional cap flags. */
function ringGeometry(rings: Ring[], cx: number, cz: number, inflate: (ri: number, ai: number, r: number) => number): THREE.BufferGeometry {
  const n = rings[0]!.r.length;
  const pos: number[] = [], idx: number[] = [], uv: number[] = [];
  rings.forEach((g, ri) => {
    for (let i = 0; i <= n; i++) {
      const ai = i % n;
      const a = (ai / n) * Math.PI * 2;
      const r = inflate(ri, ai, g.r[ai]!);
      pos.push(cx + Math.sin(a) * r, g.y, cz + Math.cos(a) * r);
      uv.push(i / n, ri / (rings.length - 1));
    }
  });
  for (let ri = 0; ri < rings.length - 1; ri++) {
    for (let i = 0; i < n; i++) {
      const a = ri * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Skin a garment to the body like the skin beneath it: every garment vertex
 * copies the skin weights of the nearest body vertex (closest point via the
 * BVH, then the nearest corner of that triangle). The garment then deforms
 * exactly as the body does when arms, shoulders and spine move — no poking
 * through at the shoulders. Geometry comes in scene-local rest-pose coords.
 */
function skinToBody(geoSceneLocal: THREE.BufferGeometry, mat: THREE.Material, root: THREE.Object3D, baked: THREE.Mesh[]): THREE.SkinnedMesh {
  const bodyBaked = baked
    .filter((b) => (b.userData.src as THREE.SkinnedMesh).isSkinnedMesh)
    .sort((a, b) => (b.geometry.getAttribute("position").count) - (a.geometry.getAttribute("position").count))[0];
  if (!bodyBaked) throw new Error("COSTUME_NO_SKIN");
  const body = bodyBaked.userData.src as THREE.SkinnedMesh;
  const bvh = (bodyBaked.geometry as THREE.BufferGeometry & { boundsTree: MeshBVH }).boundsTree;
  const bpos = bodyBaked.geometry.getAttribute("position") as THREE.BufferAttribute;
  const bidx = bodyBaked.geometry.index!;
  const sI = body.geometry.getAttribute("skinIndex") as THREE.BufferAttribute;
  const sW = body.geometry.getAttribute("skinWeight") as THREE.BufferAttribute;
  const g = geoSceneLocal;
  g.applyMatrix4(root.matrixWorld); // → world (rest pose)
  const p = g.getAttribute("position") as THREE.BufferAttribute;
  const si = new Uint16Array(p.count * 4), sw = new Float32Array(p.count * 4);
  const v = new THREE.Vector3(), c = new THREE.Vector3();
  const hit = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const h = bvh.closestPointToPoint(v, hit as never);
    let best = 0;
    if (h) {
      let bd = Infinity;
      for (let k = 0; k < 3; k++) {
        const vi = bidx.getX(h.faceIndex * 3 + k);
        const d = c.fromBufferAttribute(bpos, vi).distanceToSquared(v);
        if (d < bd) { bd = d; best = vi; }
      }
    }
    for (let k = 0; k < 4; k++) { si[i * 4 + k] = sI.getComponent(best, k); sw[i * 4 + k] = sW.getComponent(best, k); }
  }
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
  g.applyMatrix4(new THREE.Matrix4().copy(body.matrixWorld).invert()); // → body-local bind space
  g.computeVertexNormals();
  const m = new THREE.SkinnedMesh(g, mat);
  m.userData.costume = true;
  m.frustumCulled = false;
  body.parent!.add(m);
  m.position.copy(body.position); m.quaternion.copy(body.quaternion); m.scale.copy(body.scale);
  m.updateMatrixWorld(true);
  m.bindMode = body.bindMode;
  m.bind(body.skeleton, body.bindMatrix.clone());
  return m;
}

/** Dress a VRM presenter. Call right after load, in rest pose. Returns the added objects. */
export function dressSari(vrm: VrmForCostume, opts: SariOptions = {}): THREE.Object3D[] {
  const o = { ...SARI_DEFAULTS, ...opts };
  const H = (n: string) => vrm.humanoid.getRawBoneNode(n);
  const hips = H("hips"), spine = H("spine"), chest = H("chest"), upper = H("upperChest") ?? chest, neck = H("neck"), head = H("head");
  const lUA = H("leftUpperArm"), rUA = H("rightUpperArm"), lLA = H("leftLowerArm"), rLA = H("rightLowerArm");
  if (!hips || !spine || !chest || !upper || !neck || !head || !lUA || !rUA || !lLA || !rLA) throw new Error("COSTUME_BONES_MISSING");
  vrm.scene.updateMatrixWorld(true);
  const meshes = bodyMeshes(vrm.scene);
  if (!meshes.length) throw new Error("COSTUME_NO_BODY");
  const added: THREE.Object3D[] = [];
  const root = vrm.scene;
  // world → scene-local
  const toLocal = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const yHips = wpos(hips).y, yNeck = wpos(neck).y, yHead = wpos(head).y;
  const yShoulder = wpos(lUA).y;
  const c = wpos(spine);
  const down = new THREE.Raycaster(new THREE.Vector3(wpos(head).x, yHead + 0.6, wpos(head).z), new THREE.Vector3(0, -1, 0));
  const yTop = down.intersectObjects(meshes, false)[0]?.point.y ?? yHead + 0.2;
  const lFoot = H("leftFoot"), rFoot = H("rightFoot");
  const yFloor = Math.min(lFoot ? wpos(lFoot).y : 0.08, rFoot ? wpos(rFoot).y : 0.08) - 0.06;
  const N = 64;

  const garmentsW: THREE.BufferGeometry[] = [];
  // ---- 1. blouse (choli): from under-bust to shoulders, short ----
  const blouseYs: number[] = [];
  const yBlouseBottom = yHips + (yShoulder - yHips) * 0.5;
  for (let i = 0; i <= 10; i++) blouseYs.push(yBlouseBottom + ((yShoulder - 0.05) - yBlouseBottom) * (i / 10));
  // lower blouse: rings up to just under the shoulders
  const armRoot = Math.abs(wpos(lUA).x - c.x) + 0.035; // beyond this a T-pose ray is on the arm
  const blouseRings = smoothRings(sampleRings(meshes, c.x, c.z, blouseYs, N, 0.04, armRoot), 4);
  const yTopRing = blouseRings[blouseRings.length - 1]!.y;
  const blouseGeo = ringGeometry(blouseRings, c.x, c.z, (_ri, _ai, r) => r + 0.012);
  garmentsW.push(blouseGeo.clone()); // world copy: the pallu is laid on top of these
  blouseGeo.applyMatrix4(toLocal);
  added.push(skinToBody(blouseGeo, toon(o.blouse, THREE.DoubleSide), root, meshes));

  // shoulder yoke: shrink-wrapped from a point inside the upper chest — every
  // direction of the upper hemisphere is ray-cast onto the body from outside.
  // Directions that land on the neck fold onto a round neckline; directions
  // that land on the T-pose arm are pulled in to a shoulder cap.
  {
    const C = new THREE.Vector3(c.x, yTopRing, c.z);
    const nk = wpos(neck);
    const yCollar = yNeck + 0.045;
    const collar = sampleRings(meshes, nk.x, nk.z, [yCollar], N, 0.03, 0.08)[0]!.r;
    const AU = N, AV = 14;
    const pos: number[] = [];
    const ray = new THREE.Raycaster();
    const capR = armRoot + 0.015;
    for (let iv = 0; iv <= AV; iv++) {
      const th = (iv / AV) * (Math.PI / 2); // 0 = up … π/2 = horizontal (joins the lower blouse)
      for (let iu = 0; iu <= AU; iu++) {
        const ph = ((iu % AU) / AU) * Math.PI * 2;
        const d = new THREE.Vector3(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph));
        // cast from inside outwards: the first surface crossed is the skin above C
        ray.set(C, d);
        ray.far = 0.6;
        const h = ray.intersectObjects(meshes, false)[0];
        let q = h ? h.point.clone().addScaledVector(d, 0.014) : C.clone().addScaledVector(d, 0.1);
        // neckline: directions that leave through the neck/head fold onto a round collar
        const azq = Math.atan2(q.x - nk.x, q.z - nk.z);
        const aiq = ((Math.round((azq / (Math.PI * 2)) * N) % N) + N) % N;
        const onNeck = Math.hypot(q.x - nk.x, q.z - nk.z) < collar[aiq]! + 0.015;
        if (q.y > yCollar && onNeck) {
          const az = azq;
          const rr = collar[aiq]! + 0.012;
          q = new THREE.Vector3(nk.x + Math.sin(az) * rr, yCollar, nk.z + Math.cos(az) * rr);
        }
        // shoulder cap: hits far out on the arm are pulled in to the shoulder
        const dh = Math.hypot(q.x - C.x, q.z - C.z);
        if (dh > capR) { q.x = C.x + ((q.x - C.x) / dh) * capR; q.z = C.z + ((q.z - C.z) / dh) * capR; }
        pos.push(q.x, q.y, q.z);
      }
    }
    const idx: number[] = [];
    for (let iv = 0; iv < AV; iv++) for (let iu = 0; iu < AU; iu++) {
      const a0 = iv * (AU + 1) + iu, b0 = a0 + 1, c0 = a0 + AU + 1, d0 = c0 + 1;
      idx.push(a0, c0, b0, b0, c0, d0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    garmentsW.push(g.clone()); // world copy: the pallu is laid on top of these
    g.applyMatrix4(toLocal);
    added.push(skinToBody(g, toon(o.blouse, THREE.DoubleSide), root, meshes));
  }

  // ---- 2. sleeves: short tubes on the upper arms ----
  for (const [ua, la] of [[lUA, lLA], [rUA, rLA]] as const) {
    const a = wpos(ua), b = wpos(la);
    const axis = b.clone().sub(a);
    const len = axis.length() * 0.42;
    axis.normalize();
    const ray = new THREE.Raycaster();
    const perpA = new THREE.Vector3(0, 1, 0).cross(axis).normalize();
    const perpB = axis.clone().cross(perpA).normalize();
    const rings: { center: THREE.Vector3; r: number[] }[] = [];
    for (let s = 0; s <= 4; s++) {
      const center = a.clone().addScaledVector(axis, 0.06 + (len * s) / 4);
      const r: number[] = [];
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        const d = perpA.clone().multiplyScalar(Math.cos(ang)).addScaledVector(perpB, Math.sin(ang));
        r.push(Math.max(0.03, surfaceRadius(ray, meshes, center, d, 0.2) ?? 0.04));
      }
      rings.push({ center, r });
    }
    const pos: number[] = [], idx: number[] = [];
    rings.forEach((g, ri) => {
      for (let i = 0; i <= 16; i++) {
        const ang = ((i % 16) / 16) * Math.PI * 2;
        const rr = g.r[i % 16]! + 0.012 + (ri === 0 ? 0.004 : 0);
        const d = perpA.clone().multiplyScalar(Math.cos(ang)).addScaledVector(perpB, Math.sin(ang));
        const pt = g.center.clone().addScaledVector(d, rr);
        pos.push(pt.x, pt.y, pt.z);
      }
    });
    for (let ri = 0; ri < rings.length - 1; ri++) for (let i = 0; i < 16; i++) {
      const p0 = ri * 17 + i, p1 = p0 + 1, p2 = p0 + 17, p3 = p2 + 1;
      idx.push(p0, p1, p2, p1, p3, p2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.applyMatrix4(toLocal);
    added.push(skinToBody(g, toon(o.blouse, THREE.DoubleSide), root, meshes));
  }

  // ---- 3. sari wrap: waist → floor, pleated in front, border at the hem ----
  const yWaist = yBlouseBottom - 0.035;
  const skirtYs: number[] = [];
  const steps = 60;
  for (let i = 0; i <= steps; i++) skirtYs.push(yWaist + 0.03 - ((yWaist + 0.03 - (yFloor + 0.015)) * i) / steps);
  skirtYs.reverse(); // bottom → top
  const coarseYs = skirtYs.filter((_, i) => i % 4 === 0 || i === skirtYs.length - 1);
  const coarse = sampleRings(meshes, c.x, c.z, coarseYs.map((y) => Math.max(y, yHips - 0.08)), N, 0.06);
  const sampled: Ring[] = skirtYs.map((y) => {
    let k = 0;
    while (k < coarseYs.length - 2 && y > coarseYs[k + 1]!) k++;
    const t = THREE.MathUtils.clamp((y - coarseYs[k]!) / ((coarseYs[k + 1]! - coarseYs[k]!) || 1), 0, 1);
    return { y, r: coarse[k]!.r.map((v, i) => v + (coarse[k + 1]!.r[i]! - v) * t) };
  });
  // envelope: never narrower than the widest hip ring below the waist, flare to the hem
  const hipMax = sampled.reduce((m, g) => g.r.map((v, i) => Math.max(v, m[i] ?? 0)), [] as number[]);
  const skirtRings: Ring[] = skirtYs.map((y, ri) => {
    const tFromTop = (skirtYs[skirtYs.length - 1]! - y) / (skirtYs[skirtYs.length - 1]! - skirtYs[0]!);
    const top = sampled[ri]!.r;
    return { y, r: top.map((v, i) => (tFromTop < 0.18 ? Math.max(v, hipMax[i]! * (0.85 + tFromTop)) : hipMax[i]! * (1.02 + tFromTop * 0.18))) };
  });
  const sk = smoothRings(skirtRings, 3);
  const skirtGeo = ringGeometry(sk, c.x, c.z, (ri, ai, r) => {
    // front pleats: angles near the front (ai≈0) get a soft fan of folds
    const a = (ai / N) * Math.PI * 2;
    const front = Math.max(0, Math.cos(a));
    const t = ri / (sk.length - 1);
    return r + 0.015 + front * (1 - t) * 0.012 * Math.max(0, Math.sin(a * 9 * Math.PI / 2));
  });
  // colour: border band at the hem and a thin one at the waist
  {
    const p = skirtGeo.getAttribute("position") as THREE.BufferAttribute;
    const cols: number[] = [];
    const main = new THREE.Color(o.sari), brd = new THREE.Color(o.border);
    for (let v = 0; v < p.count; v++) {
      const y = p.getY(v);
      const fromHem = (y - skirtYs[0]!) / (skirtYs[skirtYs.length - 1]! - skirtYs[0]!);
      const col = fromHem < 0.08 || (fromHem > 0.1 && fromHem < 0.115) ? brd : main;
      cols.push(col.r, col.g, col.b);
    }
    skirtGeo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  }
  garmentsW.push(skirtGeo.clone()); // world copy: the pallu is laid on top of these
  skirtGeo.applyMatrix4(toLocal);
  const skirtMat = toon("#ffffff", THREE.DoubleSide);
  skirtMat.vertexColors = true;
  added.push(skinToBody(skirtGeo, skirtMat, root, meshes));

  // midriff cover: between blouse and skirt (modest, school presenter)
  {
    const ys: number[] = [];
    for (let i = 0; i <= 4; i++) ys.push(yWaist + ((yBlouseBottom + 0.02) - yWaist) * (i / 4));
    const rings = smoothRings(sampleRings(meshes, c.x, c.z, ys, N, 0.05), 1);
    const g = ringGeometry(rings, c.x, c.z, (_ri, _ai, r) => r + 0.01);
    garmentsW.push(g.clone()); // world copy: the pallu is laid on top of these
    g.applyMatrix4(toLocal);
    added.push(skinToBody(g, toon(o.sari, THREE.DoubleSide), root, meshes));
  }

  // ---- 4. pallu: one continuous ribbon draped over the finished garments ----
  // A centreline runs from the right hip across the chest, over the top of the
  // LEFT shoulder (between the neck and the shoulder cap — never at the throat)
  // and down the back to the waist, where it is tucked in. Every ribbon vertex is ray-cast from inside the torso
  // onto the OUTERMOST garment shell and lifted a little, so the sash lies on
  // top of blouse, yoke and wrap instead of being cut out of them (no doubled
  // layers, no z-fighting). The grid is then relaxed and pushed back out, so
  // seams between the shells do not show as creases. Gathered narrow over the
  // shoulder, wide on the chest and the back; zari border on both edges.
  {
    const lx = Math.sign(wpos(lUA).x - c.x) || 1;
    const sx = Math.abs(wpos(lUA).x - c.x);
    const nk = wpos(neck);
    const rayN = new THREE.Raycaster();
    const neckR = surfaceRadius(rayN, meshes, new THREE.Vector3(nk.x, yNeck + 0.02, nk.z), new THREE.Vector3(lx, 0, 0), 0.2) ?? 0.05;
    const inner = c.x + lx * (neckR + 0.045), outer = c.x + lx * (armRoot - 0.03); // stay off the sleeve seam
    const xs = (inner + outer) / 2;                                   // centre of the sash on the shoulder
    const wShoulder = Math.max(0.05, Math.min(0.09, Math.abs(outer - inner) * 0.85));
    // outermost garment shells as static, ray-castable meshes
    const shells = garmentsW.map((gw) => {
      const g = gw.clone();
      (g as THREE.BufferGeometry & { boundsTree?: MeshBVH }).boundsTree = new MeshBVH(g);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      m.raycast = acceleratedRaycast;
      m.updateMatrixWorld(true);
      return m;
    });
    const LIFT = 0.011;
    const ray = new THREE.Raycaster();
    const origin = (q: THREE.Vector3) =>
      new THREE.Vector3(c.x + (q.x - c.x) * 0.35, Math.min(q.y, yTopRing - 0.05), c.z);
    /** Radius along O→dir to the outside of the outermost garment, plus lift. */
    const reachOut = (O: THREE.Vector3, dir: THREE.Vector3): number => {
      ray.set(O, dir); ray.far = 0.5;
      let r = 0;
      for (const h of ray.intersectObjects(shells, false)) r = Math.max(r, h.distance);
      const b = ray.intersectObjects(meshes, false)[0];
      return Math.max(r + LIFT, b ? b.distance + 0.03 : 0.12);
    };
    const project = (q: THREE.Vector3): { p: THREE.Vector3; d: THREE.Vector3; O: THREE.Vector3 } => {
      const O = origin(q);
      const d = q.clone().sub(O).normalize();
      return { p: O.clone().addScaledVector(d, reachOut(O, d)), d, O };
    };
    // direction targets (front is +z) → surface guide points → smooth centreline
    const zf = c.z + 0.3, zb = c.z - 0.3;
    const targets = [
      new THREE.Vector3(c.x - lx * sx * 1.05, yWaist + 0.015, zf),        // right hip (tucked at the waist)
      new THREE.Vector3(c.x - lx * sx * 0.25, yBlouseBottom + 0.02, zf),
      new THREE.Vector3(xs - lx * 0.01, yTopRing - 0.03, zf),           // up the chest towards the shoulder
      new THREE.Vector3(xs, yShoulder + 0.4, c.z + 0.02),               // on top of the left shoulder
      new THREE.Vector3(xs + lx * 0.005, yTopRing - 0.03, zb),
      new THREE.Vector3(xs - lx * 0.02, yBlouseBottom, zb),
      new THREE.Vector3(xs - lx * 0.04, yWaist + 0.015, zb),            // end tucked in at the back waist (teacher's style)
    ];
    const curve = new THREE.CatmullRomCurve3(targets.map((t) => project(t).p), false, "centripetal");
    const NU = 80;
    // ±0.82 appears twice: a hard seam between the zari border and the body of the sash
    const VS = [-1, -0.91, -0.82, -0.82, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.82, 0.82, 0.91, 1];
    const isBorder = (iv: number) => iv <= 2 || iv >= VS.length - 3;
    const NV = VS.length;
    // centreline on the surface
    const ctr: { p: THREE.Vector3; d: THREE.Vector3 }[] = [];
    for (let iu = 0; iu <= NU; iu++) ctr.push(project(curve.getPoint(iu / NU)));
    // width: gathered over the shoulder (u≈0.5), wide on chest and back
    const width = (u: number) => {
      const t = THREE.MathUtils.smoothstep(Math.abs(u - 0.5), 0.04, 0.2);
      return wShoulder + ((u < 0.5 ? 0.17 : 0.2) - wShoulder) * t;
    };
    const grid: THREE.Vector3[] = [];
    let prevSide: THREE.Vector3 | null = null;
    for (let iu = 0; iu <= NU; iu++) {
      const a = ctr[Math.max(0, iu - 1)]!.p, b = ctr[Math.min(NU, iu + 1)]!.p;
      const T = b.clone().sub(a).normalize();
      const side = T.clone().cross(ctr[iu]!.d).normalize();
      if (prevSide && side.dot(prevSide) < 0) side.negate();
      prevSide = side;
      const w = width(iu / NU);
      for (const v of VS) grid.push(project(ctr[iu]!.p.clone().addScaledVector(side, (v * w) / 2)).p);
    }
    // relax (Laplacian), then push every vertex back outside the shells
    const at = (iu: number, iv: number) => grid[iu * NV + iv]!;
    for (let pass = 0; pass < 10; pass++) {
      const next = grid.map((v) => v.clone());
      for (let iu = 1; iu < NU; iu++) for (let iv = 0; iv < NV; iv++) {
        const s = at(iu - 1, iv).clone().add(at(iu + 1, iv));
        let k = 2;
        if (iv > 0 && iv < NV - 1) { s.add(at(iu, iv - 1)).add(at(iu, iv + 1)); k = 4; }
        next[iu * NV + iv]!.lerp(s.multiplyScalar(1 / k), 0.5);
      }
      for (let i = 0; i < grid.length; i++) {
        const q = next[i]!;
        const O = origin(q), d = q.clone().sub(O);
        const len = d.length(); d.normalize();
        const need = reachOut(O, d);
        grid[i]!.copy(len < need ? O.addScaledVector(d, need) : q);
      }
      for (let iu = 0; iu <= NU; iu++) { at(iu, 3).copy(at(iu, 2)); at(iu, NV - 3).copy(at(iu, NV - 4)); } // keep seams closed
    }
    const pos: number[] = [], cols: number[] = [], idx: number[] = [];
    const main = new THREE.Color(o.sari).offsetHSL(0, 0.02, 0.05), brd = new THREE.Color(o.border);
    for (let iu = 0; iu <= NU; iu++) for (let iv = 0; iv < NV; iv++) {
      const v = at(iu, iv);
      pos.push(v.x, v.y, v.z);
      const col = isBorder(iv) ? brd : main;
      cols.push(col.r, col.g, col.b);
    }
    for (let iu = 0; iu < NU; iu++) for (let iv = 0; iv < NV - 1; iv++) {
      const a = iu * NV + iv, b = a + 1, cc = a + NV, dd = cc + 1;
      idx.push(a, cc, b, b, cc, dd);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    g.setIndex(idx);
    g.applyMatrix4(toLocal);
    const mat = toon("#ffffff", THREE.DoubleSide);
    mat.vertexColors = true;
    added.push(skinToBody(g, mat, root, meshes));
  }

  // ---- 5. hair: cap with a centre parting + plait (or bun), rigid on the head ----
  {
    const hc = new THREE.Vector3(wpos(head).x, (yHead + yTop) / 2 + 0.005, wpos(head).z);
    // head radii by ray casts (sides, back, top)
    const ray = new THREE.Raycaster();
    const rx = surfaceRadius(ray, meshes, hc, new THREE.Vector3(1, 0, 0), 0.25) ?? 0.08;
    const rz = surfaceRadius(ray, meshes, hc, new THREE.Vector3(0, 0, -1), 0.25) ?? 0.09;
    const ry = yTop - hc.y;
    const hairMat = toon(o.hair, THREE.DoubleSide);
    const group = new THREE.Group();
    group.userData.costume = true;
    const plait = new THREE.Group(); // the part of the plait below the neck follows the back, not the head
    plait.userData.costume = true;
    // cap: shrink-wrapped onto the real head — every direction of a sphere grid
    // is ray-cast onto the skull and pushed out a little. Coverage follows the
    // reference look: centre parting, hairline on the upper forehead, sides
    // sweeping down over the temples and the tops of the ears, back to the nape.
    // lowest covered height (unit-sphere y) by azimuth around the head (0 = face)
    const minY = (d: THREE.Vector3) => {
      const az = Math.abs(Math.atan2(d.x, d.z));
      if (az < 0.95) return Math.max(0.22 - 1.0 * Math.sin(az) ** 2, -0.2); // forehead → temples
      if (az < 1.6) return -0.45;  // around the top of the ears
      if (az < 2.3) return -0.62;  // behind the ears
      return -0.97;                // back of the head to the nape
    };
    const SEG_U = 48, SEG_V = 32;
    const verts: THREE.Vector3[] = [];
    const rr = new THREE.Raycaster();
    for (let iv = 0; iv <= SEG_V; iv++) {
      const th = (iv / SEG_V) * Math.PI;
      for (let iu = 0; iu <= SEG_U; iu++) {
        const ph = (iu / SEG_U) * Math.PI * 2;
        const d = new THREE.Vector3(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph));
        // fold directions below the hairline onto it → a smooth hairline edge
        const my = minY(d);
        if (d.y < my) {
          const h = Math.sqrt(Math.max(0, 1 - my * my)), hz = Math.hypot(d.x, d.z) || 1;
          d.set((d.x / hz) * h, my, (d.z / hz) * h);
        }
        rr.set(hc.clone().addScaledVector(d, 0.4), d.clone().negate());
        rr.far = 0.4;
        const hit = rr.intersectObjects(meshes, false)[0];
        // T-pose arms/shoulders can catch low rays — never let hair leave the head's neighbourhood
        const rMax = Math.max(rx, rz, ry) * 1.25;
        const r = hit && 0.4 - hit.distance <= rMax ? 0.4 - hit.distance : Math.min(rMax, Math.max(rx, rz));
        const ax = Math.abs(d.x);
        const parting = d.z > 0.2 && d.y > 0.25 && ax < 0.035 ? -0.014 : 0;
        const puff = ax > 0.5 && d.y > -0.75 && d.y < 0.15 ? 0.012 * (1 - Math.abs(d.y + 0.3) / 0.45) : 0;
        const back = d.z < 0 && d.y < 0 ? 0.01 : 0;
        verts.push(hc.clone().addScaledVector(d, r + 0.016 + parting + Math.max(0, puff) + back));
      }
    }
    const capPos: number[] = [], capIdx: number[] = [];
    for (const v of verts) capPos.push(v.x - hc.x, v.y - hc.y, v.z - hc.z);
    const W = SEG_U + 1;
    for (let iv = 0; iv < SEG_V; iv++) for (let iu = 0; iu < SEG_U; iu++) {
      const a = iv * W + iu, b = a + 1, cc = a + W, dd = cc + 1;
      capIdx.push(a, cc, b, b, cc, dd);
    }
    const cap = new THREE.BufferGeometry();
    cap.setAttribute("position", new THREE.Float32BufferAttribute(capPos, 3));
    cap.setIndex(capIdx);
    cap.computeVertexNormals();
    const capMesh = new THREE.Mesh(cap, hairMat);
    capMesh.position.copy(hc);
    group.add(capMesh);
    const nape = new THREE.Vector3(hc.x, hc.y - ry * 0.55, hc.z - rz * 0.9);
    if (o.hairStyle === "bun") {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(rx * 0.55, 20, 14), hairMat);
      bun.position.copy(nape).add(new THREE.Vector3(0, 0.01, -0.03));
      group.add(bun);
    } else {
      // long plait (choti): alternating lobes down the back to the waist
      const lobes = 14;
      const yEnd = yBlouseBottom - 0.04;
      for (let i = 0; i < lobes; i++) {
        const t = i / (lobes - 1);
        const s = 0.03 * (1 - t * 0.45);
        const lobe = new THREE.Mesh(new THREE.SphereGeometry(s, 12, 8), hairMat);
        lobe.scale.set(1.1, 1.5, 0.8);
        const y = nape.y - (nape.y - yEnd) * t;
        const zBack = back(y);
        // lies on top of the pallu at the back; below the neck it rides the upper chest
        lobe.position.set(hc.x + (i % 2 ? 0.008 : -0.008), y, zBack - (y < yNeck ? 0.055 : 0.015) - s * 0.6);
        (y < yNeck ? plait : group).add(lobe);
      }
      // tassel tie at the end in the border colour
      const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.04, 10), toon(o.border));
      tie.position.set(hc.x, yEnd - 0.03, back(yEnd) - 0.07);
      plait.add(tie);
    }
    root.add(group);
    group.updateMatrixWorld(true);
    head.attach(group); // rigid on the head, keeps world placement
    if (plait.children.length) { root.add(plait); plait.updateMatrixWorld(true); upper.attach(plait); added.push(plait); }
    added.push(group);

    function back(y: number): number {
      const r = new THREE.Raycaster();
      r.set(new THREE.Vector3(hc.x, y, hc.z - 0.6), new THREE.Vector3(0, 0, 1));
      const hit = r.intersectObjects(meshes, false)[0];
      return hit ? hit.point.z : hc.z - rz;
    }
  }

  // ---- 6. bindi (optional, off by default) ----
  if (o.bindi) {
    const le = H("leftEye"), re = H("rightEye");
    const eyeY = le && re ? (wpos(le).y + wpos(re).y) / 2 : yHead + (yTop - yHead) * 0.35;
    const y = eyeY + 0.028;
    const ray = new THREE.Raycaster();
    const x = wpos(head).x;
    ray.set(new THREE.Vector3(x, y, wpos(head).z + 0.5), new THREE.Vector3(0, 0, -1));
    const hit = ray.intersectObjects(meshes, false)[0];
    if (hit) {
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0045, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(o.bindiColor) }));
      dot.position.copy(hit.point).add(new THREE.Vector3(0, 0, 0.0015));
      const n = hit.face?.normal ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 0, 1);
      dot.lookAt(dot.position.clone().add(n));
      dot.userData.costume = true;
      root.add(dot);
      dot.updateMatrixWorld(true);
      head.attach(dot);
      added.push(dot);
    }
  }
  return added;
}

export {
  type ModelMaterialSlot,
  type MaterialSlotOverride,
  type MaterialSlotCategory,
  inspectModelMaterials,
  applyMaterialOverrides,
  applyModelMaterialOverrides,
  classifyMaterialCategory,
  serializeCharacterPreset,
  serializeCharacterPresetJson,
  parseCharacterPreset,
  exportCharacterGlbBytes,
} from "./character-studio";

