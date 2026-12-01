/**
 * The face of a project or event card. Drawn from the item's id, so the same project always
 * looks the same; the colours and the sign say which discipline it belongs to, and the scene
 * follows the visitor's skin (skin.ts): a sunset valley without lore, a neon night for «Сигнал»,
 * a forest at dusk with an embroidered band for «Молва». Plain geometry only, no symbols.
 */
import type { ReactNode } from "react";
import { useSkin, type SkinId } from "./skin";

const COVERS: Record<string, [string, string, string, string, string]> = {
  "game-design": ["#E9533A", "#FFB07A", "#8A4F68", "#4E2F4B", "#FFE7C4"],
  "game-engines": ["#3B4A7A", "#9A86C4", "#2D2F55", "#1D1E38", "#FFC46B"],
  "3d-art": ["#2F6F73", "#8FD0B8", "#1F4B52", "#143338", "#FBE3C8"],
  "animation": ["#F0668A", "#FFC2A8", "#A3476A", "#5E2A48", "#FFF0D6"],
  "visual-design": ["#F2A53C", "#FFE3A8", "#C4551F", "#7A3413", "#FFF7E6"],
  "sound-design": ["#6B4FA0", "#C39BE0", "#3F2E66", "#261B40", "#FFD3A1"],
  "storytelling": ["#B8532A", "#F2A774", "#5A3B33", "#35211D", "#FBE3C8"],
  "other": ["#5B5E6E", "#A7AABB", "#3A3C49", "#24252E", "#FF8347"],
};
/** «Сигнал»: the neon of each discipline over one night sky */
const NEON: Record<string, string> = {
  "game-design": "#FBBF24", "game-engines": "#2DD4BF", "3d-art": "#60A5FA", "animation": "#F0ABFC",
  "visual-design": "#A3E635", "sound-design": "#A78BFA", "storytelling": "#FDBA74", "other": "#7EEAD9",
};
/** «Молва»: the thread of each discipline over one forest */
const THREAD: Record<string, string> = {
  "game-design": "#E8C468", "game-engines": "#F3A08F", "3d-art": "#C9E89A", "animation": "#F4F1C9",
  "visual-design": "#E8C468", "sound-design": "#F3A08F", "storytelling": "#F4F1C9", "other": "#E8C468",
};

function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1000) / 1000; };
}

/** The sign of a discipline, about 56 units across, centred on (0,0). */
function Sign({ discipline }: { discipline: string }) {
  switch (discipline) {
    case "game-engines": { // a gear: the dwarves' forge, code
      const teeth = Array.from({ length: 8 }, (_, i) => <rect key={i} x="-5" y="-29" width="10" height="11" rx="2" transform={`rotate(${i * 45})`} />);
      return <g>{teeth}<circle r="20" /><circle r="8" className="cv-hole" /></g>;
    }
    case "animation": // crystal spires: the elves' light, motion
      return <g><path d="M0 -30 L9 0 L0 28 L-9 0 Z" /><path d="M-20 -8 L-14 6 L-20 24 L-26 6 Z" /><path d="M20 -14 L26 2 L20 22 L14 2 Z" /></g>;
    case "3d-art": // a polyhedron in wireframe
      return <g className="cv-wire"><path d="M0 -28 L24 -14 L24 14 L0 28 L-24 14 L-24 -14 Z" /><path d="M0 -28 L0 0 M24 -14 L0 0 M-24 -14 L0 0 M0 0 L0 28" /></g>;
    case "visual-design": // a tree of branches
      return <g className="cv-wire"><path d="M0 28 V2 M0 8 L-16 -8 M0 2 L14 -12 M-16 -8 L-22 -20 M-16 -8 L-6 -22 M14 -12 L8 -26 M14 -12 L24 -20" /><circle cx="-22" cy="-22" r="4" /><circle cx="-6" cy="-25" r="4" /><circle cx="8" cy="-29" r="4" /><circle cx="25" cy="-22" r="4" /></g>;
    case "sound-design": // waves from a point
      return <g className="cv-wire"><circle cx="-18" r="5" /><path d="M-6 -12 A16 16 0 0 1 -6 12 M4 -22 A28 28 0 0 1 4 22 M14 -30 A40 40 0 0 1 14 30" /></g>;
    case "storytelling": // an open book
      return <g><path d="M-2 -18 L-28 -24 L-28 18 L-2 24 Z" /><path d="M2 -18 L28 -24 L28 18 L2 24 Z" /></g>;
    case "game-design": // a die, seen from a corner
      return <g><path d="M0 -28 L24 -14 L0 0 L-24 -14 Z" /><path d="M-24 -14 L0 0 L0 28 L-24 14 Z" className="cv-shade" /><path d="M24 -14 L0 0 L0 28 L24 14 Z" className="cv-shade2" /><circle cx="0" cy="-14" r="3" className="cv-hole" /></g>;
    default: // a monolith
      return <g><path d="M-10 28 L-12 -24 L0 -30 L12 -24 L10 28 Z" /></g>;
  }
}

export function ProjectCover({ seed, discipline }: { seed: string; discipline: string }) {
  const skin = useSkin().id;
  return <CoverArt seed={seed} discipline={discipline} skin={skin} />;
}

export function CoverArt({ seed, discipline, skin }: { seed: string; discipline: string; skin: SkinId }) {
  const rnd = seeded(seed);
  const d = COVERS[discipline] ? discipline : "other";
  const gid = `pc-${skin}-${seed.replace(/[^A-Za-z0-9]/g, "").slice(0, 10)}`;
  const ridge = (base: number, amp: number) => {
    let p = `M0 ${base + rnd() * amp}`;
    for (let x = 40; x <= 320; x += 40) p += ` Q${x - 20} ${base - amp + rnd() * amp * 2} ${x} ${base - amp / 2 + rnd() * amp}`;
    return `${p} V160 H0 Z`;
  };
  const svg = (children: ReactNode) => <svg className="lg-cover" viewBox="0 0 320 160" preserveAspectRatio="xMidYMid slice" aria-hidden focusable="false" data-skin-cover={skin}>{children}</svg>;

  if (skin === "signal") {
    const c = NEON[d]!, gx = 70 + rnd() * 180, horizon = 98;
    const stars = Array.from({ length: 18 }, () => [rnd() * 320, rnd() * 80, 0.5 + rnd() * 1.1] as const);
    const fans = Array.from({ length: 13 }, (_, i) => -480 + i * 80);
    return svg(<>
      <defs>
        <linearGradient id={`${gid}-s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0B1020" /><stop offset=".7" stopColor="#1C2058" /><stop offset="1" stopColor="#3A2F78" /></linearGradient>
        <filter id={`${gid}-g`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      <rect width="320" height="160" fill={`url(#${gid}-s)`} />
      {stars.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill="#E6F0FF" opacity={0.35 + r / 3} />)}
      <circle cx={gx} cy={horizon - 4} r="54" fill={c} opacity=".12" />
      <path d={ridge(horizon - 6, 10)} fill="#151842" />
      <rect y={horizon} width="320" height={160 - horizon} fill="#0A0D1E" />
      <g stroke={c} strokeWidth="1" opacity=".55">
        {[0, 6, 14, 26, 42, 62].map((y) => <line key={y} x1="0" x2="320" y1={horizon + y} y2={horizon + y} />)}
        {fans.map((x) => <line key={x} x1={160} y1={horizon} x2={160 + x * 1.6} y2={160} />)}
      </g>
      <g transform={`translate(${gx} ${horizon - 38}) scale(1.05)`} fill="none" stroke={c} strokeWidth="2.6" strokeLinejoin="round" filter={`url(#${gid}-g)`} className="cv-sign cv-neon">
        <Sign discipline={d} />
      </g>
    </>);
  }

  if (skin === "slavic") {
    const t = THREAD[d]!, gx = 60 + rnd() * 200;
    const spruce = (x: number, base: number, h: number, fill: string) =>
      <path key={`${x}-${base}`} d={`M${x} ${base - h} L${x + h * 0.32} ${base - h * 0.45} L${x + h * 0.18} ${base - h * 0.45} L${x + h * 0.42} ${base} L${x - h * 0.42} ${base} L${x - h * 0.18} ${base - h * 0.45} L${x - h * 0.32} ${base - h * 0.45} Z`} fill={fill} />;
    const back = Array.from({ length: 11 }, (_, i) => spruce(i * 32 + rnd() * 16, 122, 34 + rnd() * 22, "#24543A"));
    const front = Array.from({ length: 8 }, (_, i) => spruce(i * 44 + rnd() * 20, 140, 44 + rnd() * 26, "#123322"));
    return svg(<>
      <defs><linearGradient id={`${gid}-s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1F5A3C" /><stop offset=".65" stopColor="#3FA06A" /><stop offset="1" stopColor="#BDE8B0" /></linearGradient>
        <pattern id={`${gid}-b`} width="16" height="12" patternUnits="userSpaceOnUse"><rect width="16" height="12" fill="#0D1410" /><path d="M0 6 L4 2 L8 6 L4 10 Z M8 6 L12 2 L16 6 L12 10 Z" fill="#A9483A" /><path d="M4 4.5 L5.5 6 L4 7.5 L2.5 6 Z M12 4.5 L13.5 6 L12 7.5 L10.5 6 Z" fill="#E8C468" /></pattern></defs>
      <rect width="320" height="160" fill={`url(#${gid}-s)`} />
      <circle cx={gx} cy="48" r="30" fill="#F4F1C9" opacity=".22" />
      <g transform={`translate(${gx} 50) scale(.74)`} fill={t} color={t} stroke="none" className="cv-sign cv-thread"><Sign discipline={d} /></g>
      <path d={ridge(112, 8)} fill="#3E7A52" />
      {back}{front}
      <rect y="140" width="320" height="20" fill="#0D1410" />
      <rect y="144" width="320" height="12" fill={`url(#${gid}-b)`} />
    </>);
  }

  const [a, b, r1, r2, sun] = COVERS[d]!;
  const sx = 60 + rnd() * 200, sy = 40 + rnd() * 34, sr = 16 + rnd() * 16;
  return svg(<>
    <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient></defs>
    <rect width="320" height="160" fill={`url(#${gid})`} />
    <circle cx={sx} cy={sy} r={sr} fill={sun} opacity=".92" />
    <path d={ridge(104, 18)} fill={r1} /><path d={ridge(132, 14)} fill={r2} />
  </>);
}
