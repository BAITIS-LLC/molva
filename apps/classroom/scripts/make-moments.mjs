/**
 * Generates the Lottie "moment" animations (victory, level up, card up) in both
 * art styles, as small JSON files in src/moments/. Original artwork built from
 * code in the base palettes, so there is no third-party licence to track.
 *
 *   node scripts/make-moments.mjs
 */
import { writeFileSync } from "node:fs";

const FR = 30, W = 400, H = 400;
const hex = (h) => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1]; };
const st = (k) => ({ a: 0, k });
/** keyframes: [[t, value], ...] with an ease-out-back-ish curve by default */
const kf = (frames, ease = "out") => ({
  a: 1,
  k: frames.map(([t, v], i) => i < frames.length - 1
    ? { t, s: Array.isArray(v) ? v : [v], o: { x: [0.33], y: ease === "back" ? [0] : [0] }, i: { x: [0.2], y: ease === "back" ? [1.35] : [1] } }
    : { t, s: Array.isArray(v) ? v : [v] }),
});
const tr = () => ({ ty: "tr", p: st([0, 0]), a: st([0, 0]), s: st([100, 100]), r: st(0), o: st(100), sk: st(0), sa: st(0) });
const fill = (c) => ({ ty: "fl", c: st(hex(c)), o: st(100), r: 1 });
const stroke = (c, w) => ({ ty: "st", c: st(hex(c)), o: st(100), w: st(w), lc: 2, lj: 2, ml: 4 });
const star = (pts, outer, inner) => ({ ty: "sr", sy: 1, d: 1, pt: st(pts), p: st([0, 0]), r: st(0), ir: st(inner), is: st(0), or: st(outer), os: st(0) });
const ell = (w, h) => ({ ty: "el", d: 1, p: st([0, 0]), s: st([w, h]) });
const rect = (w, h, r = 2) => ({ ty: "rc", d: 1, p: st([0, 0]), s: st([w, h]), r: st(r) });
const group = (items) => ({ ty: "gr", it: [...items, tr()] });
let IND = 1;
/** One shape layer with animated transform. */
function layer({ shapes, p = [W / 2, H / 2], s = [100, 100], r = 0, o = 100, ip = 0, op = 90 }) {
  const val = (v, dim) => (v && v.a === 1 ? v : st(dim === 1 ? v : v));
  return { ddd: 0, ind: IND++, ty: 4, nm: `l${IND}`, sr: 1, ks: { o: val(o, 1), r: val(r, 1), p: val(p), a: st([0, 0, 0]), s: val(s) }, ao: 0, shapes, ip, op, st: 0, bm: 0 };
}
const comp = (nm, layers, op = 75) => ({ v: "5.7.4", fr: FR, ip: 0, op, w: W, h: H, nm, ddd: 0, assets: [], layers: layers.reverse() });
const rnd = (() => { let x = 7; return () => ((x = (x * 16807) % 2147483647) / 2147483647); })();

const PAL = {
  kids: { a: "#FFC233", b: "#36B5A0", c: "#E66B45", d: "#C62F72", e: "#7161A8", ink: "#282252", cream: "#FFF3D6", inkW: 4 },
  teen: { a: "#FFD23F", b: "#21D4FD", c: "#FF5A36", d: "#FF2E7E", e: "#8CFF3A", ink: "#15121F", cream: "#FFF6E8", inkW: 7 },
};

/** Victory: a burst that punches in, slow rays, a big star (kids) or jagged shard burst (teen), falling confetti. */
function victory(style) {
  const P = PAL[style]; IND = 1; const L = [];
  const colors = [P.a, P.b, P.c, P.d, P.e];
  // rays
  L.push(layer({ shapes: Array.from({ length: 12 }, (_, i) => group([{ ...rect(16, 150, 8), p: st([0, -110]) }, fill(i % 2 ? P.a : P.cream)])).map((g, i) => ({ ...g, it: [...g.it.slice(0, -1), { ...tr(), r: st(i * 30) }] })),
    s: kf([[0, [0, 0]], [12, [100, 100]]], "back"), r: kf([[0, 0], [75, 40]]), o: kf([[0, 0], [6, 70], [60, 70], [75, 0]]) }));
  // centre
  if (style === "kids") {
    L.push(layer({ shapes: [group([star(5, 92, 40), fill(P.a), stroke(P.ink, P.inkW)])], s: kf([[3, [0, 0]], [15, [118, 118]], [22, [100, 100]]], "back"), r: kf([[3, -40], [22, 0]]) }));
    L.push(layer({ shapes: [group([ell(30, 30), fill(P.cream)])], p: [W / 2 - 18, H / 2 - 16], s: kf([[10, [0, 0]], [18, [100, 100]]], "back") }));
  } else {
    L.push(layer({ shapes: [group([star(14, 140, 70), fill(P.d), stroke(P.ink, P.inkW)])], s: kf([[0, [0, 0]], [7, [125, 125]], [12, [100, 100]]], "back"), r: kf([[0, 0], [4, 8], [8, -6], [12, 0]]) }));
    L.push(layer({ shapes: [group([star(10, 96, 52), fill(P.a), stroke(P.ink, P.inkW)])], s: kf([[3, [0, 0]], [10, [120, 120]], [15, [100, 100]]], "back") }));
    // shards flying out
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2, d = 150 + rnd() * 40;
      L.push(layer({ shapes: [group([star(3, 16, 8), fill(colors[i % 5]), stroke(P.ink, 3)])],
        p: kf([[2, [W / 2, H / 2]], [20, [W / 2 + Math.cos(a) * d, H / 2 + Math.sin(a) * d]]]), r: kf([[2, 0], [20, 180 + i * 20]]), o: kf([[2, 100], [16, 100], [26, 0]]) }));
    }
  }
  // confetti
  for (let i = 0; i < 22; i++) {
    const x = 30 + rnd() * (W - 60), delay = Math.round(rnd() * 14) + 6, fall = 40 + Math.round(rnd() * 20);
    L.push(layer({ shapes: [group([style === "kids" ? ell(12, 12) : rect(8, 16, 1), fill(colors[i % 5]), ...(style === "teen" ? [stroke(P.ink, 2)] : [])])],
      p: kf([[delay, [x, -20]], [delay + fall, [x + (rnd() - 0.5) * 80, H + 20]]], "in"), r: kf([[delay, 0], [delay + fall, (rnd() - 0.5) * 720]]) }));
  }
  return comp(`${style}-victory`, L, 80);
}

/** Level up: an expanding ring, a rising chevron and sparks drifting up. */
function levelup(style) {
  const P = PAL[style]; IND = 1; const L = [];
  for (let k = 0; k < 2; k++) L.push(layer({ shapes: [group([ell(120, 120), stroke(k ? P.b : P.a, style === "teen" ? 10 : 8)])],
    s: kf([[k * 8, [20, 20]], [k * 8 + 24, [260, 260]]]), o: kf([[k * 8, 100], [k * 8 + 24, 0]]) }));
  const chevron = { ty: "sh", ks: st({ i: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]], v: [[-60, 20], [0, -40], [60, 20], [60, 50], [0, -10], [-60, 50]], c: true }) };
  for (let k = 0; k < 2; k++) L.push(layer({ shapes: [group([chevron, fill(k ? P.a : P.c), stroke(P.ink, P.inkW)])],
    p: kf([[4 + k * 5, [W / 2, H / 2 + 80 - k * 0]], [18 + k * 5, [W / 2, H / 2 - 10 - k * 50]]], "back"), o: kf([[4 + k * 5, 0], [10 + k * 5, 100], [60, 100], [72, 0]]), s: kf([[4 + k * 5, [60, 60]], [18 + k * 5, [100, 100]]], "back") }));
  for (let i = 0; i < 14; i++) {
    const x = W / 2 + (rnd() - 0.5) * 220, d = Math.round(rnd() * 20);
    L.push(layer({ shapes: [group([style === "kids" ? star(4, 9, 4) : star(4, 11, 3), fill([P.a, P.b, P.cream][i % 3]), ...(style === "teen" ? [stroke(P.ink, 2)] : [])])],
      p: kf([[d, [x, H - 40]], [d + 40, [x + (rnd() - 0.5) * 40, 60]]]), o: kf([[d, 0], [d + 6, 100], [d + 30, 100], [d + 40, 0]]), r: kf([[d, 0], [d + 40, 90]]) }));
  }
  return comp(`${style}-levelup`, L, 75);
}

/** Card up: a card silhouette flips in with a shine sweep and sparkles at its corners. */
function cardup(style) {
  const P = PAL[style]; IND = 1; const L = [];
  L.push(layer({ shapes: [group([star(16, 150, 110), fill(P.a)])], o: kf([[0, 0], [8, 45], [50, 45], [65, 0]]), r: kf([[0, 0], [65, 30]]), s: kf([[0, [40, 40]], [12, [100, 100]]], "back") }));
  // in Lottie the first group in the list is drawn on top: the art window comes before the card
  L.push(layer({ shapes: [group([{ ...rect(110, 90, 10), p: st([0, -30]) }, fill(style === "kids" ? P.b : P.d), stroke(P.ink, 3)]),
    group([{ ...rect(80, 10, 5), p: st([0, 50]) }, fill(style === "kids" ? P.ink : P.cream)]), group([{ ...rect(60, 10, 5), p: st([0, 72]) }, fill(style === "kids" ? P.ink : P.cream)]),
    group([rect(150, 210, 16), fill(style === "kids" ? P.cream : "#2A1A47"), stroke(style === "kids" ? P.ink : P.b, P.inkW)])],
    s: kf([[2, [0, 100]], [10, [110, 100]], [16, [100, 100]]], "back"), r: kf([[2, -12], [16, 0]]) }));
  L.push(layer({ shapes: [group([rect(26, 260, 2), fill("#FFFFFF")])], p: kf([[14, [W / 2 - 110, H / 2]], [30, [W / 2 + 110, H / 2]]]), r: st(20), o: kf([[14, 0], [18, 70], [28, 70], [30, 0]]) }));
  for (const [x, y, d] of [[-80, -110, 16], [80, -110, 20], [80, 110, 24], [-80, 110, 28]]) {
    L.push(layer({ shapes: [group([star(4, 18, 5), fill(P.a), ...(style === "teen" ? [stroke(P.ink, 2.5)] : [])])], p: [W / 2 + x, H / 2 + y],
      s: kf([[d, [0, 0]], [d + 6, [130, 130]], [d + 14, [0, 0]]]), r: kf([[d, 0], [d + 14, 90]]) }));
  }
  return comp(`${style}-cardup`, L, 65);
}

for (const style of ["kids", "teen"]) for (const [name, fn] of [["victory", victory], ["levelup", levelup], ["cardup", cardup]]) {
  const json = JSON.stringify(fn(style));
  writeFileSync(new URL(`../src/moments/${style}-${name}.json`, import.meta.url), json);
  console.log(`${style}-${name}.json ${json.length} bytes`);
}
