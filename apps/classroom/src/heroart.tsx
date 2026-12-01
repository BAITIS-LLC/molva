import { ApprovedFigure, ApprovedItem, modelFor, approvedItemFor } from "./ApprovedArt";
import { useId } from "react";
import { useArtStyle } from "./artStyle";
import { TeenFigure, TeenPortrait } from "./heroart-teen";

/**
 * The platform's minimal character language, based on the approved reference:
 * broad silhouettes, flat colour, one indigo outline and simple dark eyes.
 * Every size uses these same shapes. No raster images, ears, noses or belts.
 */
export interface PortraitLook {
  model?: "scout" | "mage" | "robot" | "custom";
  body: string; hair: string; color: string; outfit: string;
  item?: string | null; expression?: string;
  params?: { irisScale?: number; lipScale?: number; browTilt?: number; skinTone?: number };
}

export const HERO_INK = "#282252";
export const HERO_CREAM = "#FFF3D6";
const HAIR_DARK = HERO_INK;
const ACCENT: Record<string, string> = {
  amber: "#FFC233", teal: "#36B5A0", crimson: "#C62F72", indigo: "#7161A8", olive: "#86A84B",
};
const SKIN = ["#F6C98E", "#E6AA67", "#C88A50", "#A66A3D", "#7B4D2D"];

export function lerp(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}
function skin(t: number): string {
  return SKIN[Math.min(SKIN.length - 1, Math.max(0, Math.round(t * (SKIN.length - 1))))]!;
}
const line = { stroke: HERO_INK, strokeWidth: 3.2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

function Flower({ x, y }: { x: number; y: number }) {
  return <g transform={`translate(${x} ${y})`} {...line} strokeWidth={2.3}>
    {[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="0" cy="-6" rx="4.2" ry="6.2" fill="#E66B45" transform={`rotate(${a})`} />)}
    <circle r="4" fill="#FFC233" />
  </g>;
}
function HairBack({ kind }: { kind: string }) {
  if (kind === "braid") return <g fill={HAIR_DARK} {...line}>
    <path d="M-27 -4Q-48 20-40 49L-22 41-18 7Z" />
    <ellipse cx="-36" cy="32" rx="10" ry="13" /><ellipse cx="-35" cy="49" rx="8" ry="10" />
  </g>;
  if (kind === "curly") return <path d="M-34 5Q-45 -32-17 -46Q12 -59 34 -33Q44 -15 32 17L20 25-22 22Z" fill={HAIR_DARK} {...line} />;
  return null;
}
function Hair({ kind, color }: { kind: string; color: string }) {
  if (kind === "turban") return <g {...line}>
    <path d="M-34 -8Q-40 -40-9 -49Q22 -56 36 -27L32 -9Q5 -29-34 -8Z" fill={color} />
    <path d="M-29 -29Q2 -44 29 -26M-18 -43Q8 -42 32 -20" fill="none" stroke={HERO_CREAM} strokeWidth={3} />
    <path d="M4 -48l6 -8 5 9" fill="#FFC233" />
  </g>;
  return <g>
    <path d={kind === "shaved" ? "M-32 -8Q-35 -35 0 -42Q31 -40 33 -9Q13 -28-5 -27Q-20 -25-32 -8Z" : kind === "curly" ? "M-35 1Q-46 -8-35 -23Q-45 -37-24 -44Q-12 -57 5 -48Q26 -53 36 -33Q47 -17 32 1L26 -17Q8 -13-5 -31Q-14 -13-34 -6Z" : "M-34 -6Q-41 -34-16 -46Q12 -57 33 -32Q39 -22 33 -6L26 -17Q8 -13-5 -31Q-14 -13-34 -6Z"} fill={HAIR_DARK} {...line} />
    {kind !== "shaved" && <path d="M-5 -31Q0 -42 13 -42" fill="none" stroke="#FFC233" strokeWidth={2.4} strokeLinecap="round" />}
    {kind === "braid" && <Flower x={-32} y={-15} />}
  </g>;
}
function Face({ look, tone, facing = "front" }: { look: PortraitLook; tone: string; facing?: "front" | "right" }) {
  const p = look.params ?? {};
  const expr = look.expression ?? "neutral";
  const iris = Math.min(1.45, Math.max(0.75, p.irisScale ?? 1));
  const mouth = Math.min(1.5, Math.max(0.7, p.lipScale ?? 1));
  const tilt = Math.min(1, Math.max(-1, p.browTilt ?? 0));
  const brow = expr === "angry" ? 7 : expr === "sad" ? -6 : tilt * 6;
  // three-quarter view: in battle the hero turns toward the opponent, so the eyes,
  // brows and mouth move to that side and the far cheek gets narrower
  const turn = facing === "right" ? 6 : 0;
  return <g>
    <path d="M-33 -7Q-36 -31-14 -42Q10 -51 28 -32Q37 -21 32 3Q29 27 1 30Q-26 28-32 7Z" fill={tone} {...line} />
    <g transform={`translate(${turn} 0)`}>
    {expr === "happy" ? <g fill="none" {...line} strokeWidth={2.8}>
      <path d={`M-19 1q${5 * iris} -7 ${10 * iris} 0M9 1q${5 * iris} -7 ${10 * iris} 0`} />
    </g> : <g fill={HERO_INK}>
      <ellipse cx={-13 + (facing === "right" ? 1.5 : 0)} cy="0" rx={3.1 * iris} ry={expr === "surprised" ? 5.3 : 4.4} />
      <ellipse cx={14 + (facing === "right" ? 1.5 : 0)} cy="0" rx={3.1 * iris} ry={expr === "surprised" ? 5.3 : 4.4} />
    </g>}
    <path d={`M-19 -10l10 ${-brow / 3}M9 ${-10 - brow / 3}l10 ${brow / 3}`} fill="none" {...line} strokeWidth={2.5} />
    <ellipse cx="-20" cy="10" rx="5" ry="3" fill="#E66B45" opacity={0.22} /><ellipse cx={turn ? 19 : 21} cy="10" rx={turn ? 3 : 5} ry="3" fill="#E66B45" opacity={0.22} />
    {expr === "surprised" ? <ellipse cx="1" cy="17" rx={3.5 * mouth} ry="4.5" fill={HERO_INK} />
      : <path d={expr === "sad" || expr === "angry" ? `M${-6 * mouth} 19Q0 14 ${6 * mouth} 19` : `M${-6 * mouth} 16Q1 ${expr === "happy" ? 25 : 21} ${7 * mouth} 16`} fill="none" {...line} strokeWidth={2.6} />}
    </g>
    <Hair kind={look.hair} color={HERO_INK} />
  </g>;
}
function Item({ name, accent }: { name: string; accent: string }) {
  if (name === "scholar_cap") return <g transform="translate(0 -50)" {...line}><path d="M-19 -3L0 -12 19 -3 0 6Z" fill={HERO_INK} /><path d="M13 0v10" fill="none" stroke={accent} /></g>;
  if (name === "quill") return <path d="M28 -42q16 -11 10 9q-5 12-12 15q6 -12 2 -24Z" fill={accent} {...line} />;
  if (name === "mastermind_pin") return <path d="M-21 39l6 -6 6 6-6 6Z" fill={HERO_CREAM} {...line} strokeWidth={2} />;
  return null;
}

export type BattleRole = "guardian" | "healer" | "scout" | "sage";
/** Role headgear, so a teammate's role reads from the face alone (head-local coordinates). */
export function RoleHeadgear({ role }: { role: BattleRole }) {
  if (role === "guardian") return <g {...line} data-role-gear="guardian">
    <path d="M-35 -6Q-38 -48 0 -52Q38 -48 35 -6L26 -10Q24 -34 0 -36Q-24 -34-26 -10Z" fill="#9FB4C8" />
    <path d="M-4 -36H4V-4H-4Z" fill="#9FB4C8" strokeWidth={2.4} />
    <path d="M-2 -52Q0 -66 12 -70Q8 -58 6 -51" fill="#C62F72" strokeWidth={2.4} />
  </g>;
  if (role === "healer") return <g {...line} strokeWidth={2.2} data-role-gear="healer">
    <path d="M-33 -18Q0 -40 33 -18" fill="none" stroke="#2E8A5B" strokeWidth={3} />
    {[-28, -16, -4, 8, 20, 30].map((x, i) => <ellipse key={x} cx={x} cy={-24 - (i % 2 ? 6 : 2) + Math.abs(x) / 6} rx="6" ry="3.6" fill={i % 2 ? "#36B5A0" : "#86A84B"} transform={`rotate(${x * 1.4} ${x} ${-24 + Math.abs(x) / 6})`} />)}
    <circle cx="0" cy="-36" r="4" fill="#FFF3D6" />
  </g>;
  if (role === "scout") return <g {...line} data-role-gear="scout">
    <path d="M-38 10Q-44 -48 0 -54Q44 -48 38 10Q34 -18 26 -24Q0 -38-26 -24Q-34 -18-38 10Z" fill="#E66B45" />
    <path d="M-24 -26Q0 -38 24 -26" fill="none" stroke="#FFF3D6" strokeWidth={2.4} />
  </g>;
  return <g {...line} data-role-gear="sage">
    <path d="M-30 -36L0 -50 30 -36 0 -24Z" fill="#7161A8" />
    <path d="M-18 -31V-22Q0 -14 18 -22V-31" fill="#7161A8" />
    <path d="M22 -34v14" fill="none" stroke="#FFC233" strokeWidth={2.6} /><circle cx="22" cy="-18" r="3" fill="#FFC233" strokeWidth={1.6} />
  </g>;
}

export function HeroPortrait(props: { look: PortraitLook; size?: number; label?: string; role?: BattleRole | null }) {
  const style = useArtStyle();
  if (style === "teen" && props.look.model !== "custom") return <ApprovedFigure model={modelFor(props.look)} look={props.look} size={props.size ?? 96} label={props.label} portrait role={props.role} />;
  return style === "teen" ? <TeenPortrait {...props} /> : <KidsPortrait {...props} />;
}
function KidsPortrait({ look, size = 96, label, role }: { look: PortraitLook; size?: number; label?: string; role?: BattleRole | null }) {
  const accent = ACCENT[look.color] ?? ACCENT.amber;
  const clip = useId();
  return <svg viewBox="0 0 96 96" width={size} height={size} role={label ? "img" : undefined} aria-hidden={label ? undefined : true}
    aria-label={label} data-hero-portrait data-role={role ?? undefined} data-style="minimal-4-1" data-expression={look.expression ?? "neutral"} data-hair={look.hair} data-outfit={look.outfit}>
    <defs><clipPath id={clip}><circle cx="48" cy="48" r="45" /></clipPath></defs>
    <circle cx="48" cy="48" r="46" fill={HERO_CREAM} stroke={HERO_INK} strokeWidth={2} />
    <g clipPath={`url(#${clip})`}>
      <path d="M10 77Q47 26 87 77" fill="none" stroke="#FFFFFF" strokeWidth={12} opacity={0.7} />
      <g transform="translate(48 44) scale(.79)">
        <path d="M-44 67Q-43 35-15 30L15 30Q43 35 44 67Z" fill={accent} {...line} />
        <path d="M-13 28L0 41 13 28" fill="none" stroke={HERO_CREAM} strokeWidth={4} strokeLinejoin="round" />
        <path d="M-8 22v14H8V22" fill={skin(look.params?.skinTone ?? 0.5)} {...line} />
        <HairBack kind={look.hair} />
        <Face look={look} tone={skin(look.params?.skinTone ?? 0.5)} />
        {role ? <RoleHeadgear role={role} /> : look.item && <Item name={look.item} accent={accent} />}
      </g>
    </g>
  </svg>;
}

/* ===========================================================================
 * V-12 My hero: full-body figure (paper doll) in the HeroPortrait style +
 * gear layers drawn from VISUAL ids ("<shape>:<color>") — the only thing a
 * teammate ever receives about someone's gear. Flat shapes, one outline colour.
 * ======================================================================== */
const INK = HERO_INK;
const GEAR_COLOR: Record<string, string> = {
  sand: "#FFF3D6", wood: "#A66A3D", teal: "#36B5A0", indigo: "#7161A8", brass: "#E66B45", marigold: "#FFC233",
  leaf: "#36B5A0", crimson: "#C62F72", rust: "#E66B45", gold: "#FFC233", silver: "#FFF3D6", mint: "#36B5A0",
};
export type GearVisuals = Partial<Record<"head" | "armor" | "cloak" | "main" | "off" | "ring1" | "ring2" | "amulet" | "bracelet" | "earrings", string>>;
export const vis = (v: string | undefined) => { const [shape, col] = (v ?? "").split(":"); return { shape: shape ?? "", c: GEAR_COLOR[col ?? ""] ?? "#888888" }; };
const sw = { stroke: INK, strokeWidth: 2.4, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

/** One gear shape at a local origin — shared by the figure and the bag icons. */
export function GearShape({ v, mode }: { v: string; mode: "figure" | "icon" }) {
  const { shape, c } = vis(v);
  const dark = lerp(c, "#000000", 0.25), light = lerp(c, "#FFFFFF", 0.45);
  switch (shape) {
    // ---- main / off hand ----
    case "staff": return <g {...sw}><path d="M0 -38 L0 38" stroke={dark} strokeWidth="4.5" /><path d="M0 -38 L0 38" stroke={c} strokeWidth="2.6" />
      {c === GEAR_COLOR.leaf ? <><path d="M0 -38 q-9 -4 -10 -12 q8 1 10 9" fill={c} /><path d="M0 -38 q9 -4 10 -12 q-8 1 -10 9" fill={light} /></> : <circle cx="0" cy="-40" r="4.5" fill={light} />}</g>;
    case "bow": return <g {...sw} fill="none"><path d="M-4 -36 Q14 0 -4 36" stroke={dark} strokeWidth="4" /><path d="M-4 -36 Q14 0 -4 36" stroke={c} strokeWidth="2.4" /><path d="M-4 -36 L-4 36" strokeWidth="1" /></g>;
    case "book": return <g {...sw}><rect x="-10" y="-13" width="20" height="26" rx="3" fill={c} /><path d="M-6 -13 v26" stroke={light} strokeWidth="2" /><rect x="0" y="-6" width="6" height="6" rx="1.5" fill={GEAR_COLOR.marigold} /></g>;
    case "compass": return <g {...sw}><circle r="10" fill={c} /><circle r="6.5" fill="#FFFBF4" /><path d="M0 -5 L2 0 L0 5 L-2 0 Z" fill={GEAR_COLOR.crimson} strokeWidth="1" /></g>;
    case "shield": return <g {...sw}><path d="M0 -18 L14 -12 V0 C14 10 7 16 0 19 C-7 16 -14 10 -14 0 V-12 Z" fill={c} /><path d="M0 -12 L8 -8 V0 C8 6 4 10 0 12 C-4 10 -8 6 -8 0 V-8 Z" fill={light} strokeWidth="1" /></g>;
    case "lantern": return <g {...sw}><path d="M-5 -16 q5 -6 10 0" fill="none" /><rect x="-8" y="-14" width="16" height="22" rx="3" fill={dark} /><rect x="-5" y="-10" width="10" height="14" rx="2" fill="#FFE08A" />
      <rect x="-9" y="8" width="18" height="4" rx="1.5" fill={c} /></g>;
    // ---- head ----
    case "headband": return <g {...sw}><path d="M-27 -14 Q0 -24 27 -14 L27 -8 Q0 -18 -27 -8 Z" fill={c} /></g>;
    case "hood": return <g {...sw}><path d="M-33 4 Q-36 -44 0 -48 Q36 -44 33 4 Q30 -12 24 -18 Q0 -30 -24 -18 Q-30 -12 -33 4 Z" fill={c} /></g>;
    case "circlet": return <g {...sw}><path d="M-26 -17 Q0 -27 26 -17" fill="none" stroke={INK} strokeWidth="5" /><path d="M-26 -17 Q0 -27 26 -17" fill="none" stroke={c} strokeWidth="3" /><path d="M0 -29 l4 5 -4 5 -4 -5 Z" fill={GEAR_COLOR.teal} /></g>;
    case "crest": return <g {...sw}><path d="M-26 -17 Q0 -27 26 -17" fill="none" stroke={INK} strokeWidth="5" /><path d="M-26 -17 Q0 -27 26 -17" fill="none" stroke={GEAR_COLOR.gold} strokeWidth="3" />
      <path d="M2 -24 Q14 -46 26 -52 Q22 -36 8 -22 Z" fill={c} /><path d="M6 -26 Q16 -40 22 -46" fill="none" stroke={light} strokeWidth="1.4" /></g>;
    // ---- body ----
    case "tunic": return <g {...sw}><path d="M-17 0 L17 0 L21 44 L-21 44 Z" fill={c} /><path d="M-6 0 L0 10 L6 0" fill="none" stroke={light} strokeWidth="2.5" /></g>;
    case "jerkin": return <g {...sw}><path d="M-18 0 L18 0 L21 44 L-21 44 Z" fill={c} /><path d="M-7 0 L0 13 L7 0" fill={light} /></g>;
    case "scale": return <g {...sw}><path d="M-18 0 L18 0 L21 44 L-21 44 Z" fill={c} />
      <path d="M-9 13Q0 25 9 13" fill="none" stroke={light} strokeWidth="3" /></g>;
    case "cloak": return <g {...sw}><path d="M-22 -4 Q0 -10 22 -4 L34 70 Q0 78 -34 70 Z" fill={c} /><path d="M-22 -4 Q0 -10 22 -4" fill="none" stroke={dark} strokeWidth="3" /></g>;
    // ---- jewellery ----
    case "pendant": return <g {...sw}><path d="M-9 -8 Q0 4 9 -8" fill="none" strokeWidth="1" /><path d="M0 0 l5 6 -5 6 -5 -6 Z" fill={c} /></g>;
    case "ring": return <g {...sw}><circle r="3.4" fill="none" stroke={INK} strokeWidth="3" /><circle r="3.4" fill="none" stroke={c} strokeWidth="1.8" /><circle cx="0" cy="-3.4" r="1.6" fill={light} strokeWidth="0.8" /></g>;
    case "bracer": return <g {...sw}><rect x="-5" y="-6" width="10" height="12" rx="2.5" fill={c} /><path d="M-5 0 H5" stroke={light} strokeWidth="1" /></g>;
    case "band": return <g {...sw}><rect x="-5" y="-2.5" width="10" height="5" rx="2.5" fill={c} /></g>;
    case "studs": return <g {...sw}><circle r="2.2" fill={c} strokeWidth="1" /></g>;
    case "hoops": return <g {...sw}><circle cy="3" r="3.4" fill="none" stroke={c} strokeWidth="1.6" /></g>;
    default: return mode === "icon" ? <circle r="6" fill={c} {...sw} /> : null;
  }
}

/** A bag/slot icon for a gear visual (procedural until the art arrives). */
export function GearIcon({ visual, size = 44, label }: { visual: string; size?: number; label?: string }) {
  const style = useArtStyle();
  const approved = approvedItemFor(visual);
  if (style === "teen" && approved) return <ApprovedItem item={approved} size={size} label={label} />;
  const { shape } = vis(visual);
  const long = shape === "staff" || shape === "bow";   // long items lie diagonally so they read at icon size
  const scale = long ? 0.56 : shape === "cloak" ? 0.42 : ["hood", "crest", "headband", "circlet"].includes(shape) ? 0.55
    : ["tunic", "jerkin", "scale"].includes(shape) ? 0.62 : ["ring", "studs", "hoops", "band"].includes(shape) ? 2.6 : ["bracer", "pendant"].includes(shape) ? 1.8 : 1.1;
  const dy = ["tunic", "jerkin", "scale"].includes(shape) ? -22 : shape === "cloak" ? -34 : ["hood", "crest", "headband", "circlet"].includes(shape) ? 22 : shape === "pendant" ? -3 : 0;
  return <svg viewBox="-24 -24 48 48" width={size} height={size} data-gear-icon={visual} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <g transform={`${long ? "rotate(40) " : ""}scale(${scale}) translate(0 ${dy})`}><GearShape v={visual} mode="icon" /></g>
  </svg>;
}

/** Where the hands are on the 180×240 figure (end of each arm). */
const HAND = { main: { x: 44, y: 145 }, off: { x: 135, y: 141 } };
/** Where each held shape is gripped, in its own coordinates, and how big it is in the hand. */
const GRIP: Record<string, { x: number; y: number; scale?: number; fist?: boolean }> = {
  staff: { x: 0, y: -4, scale: 1.3 },   // held a little above the middle, so it reaches the ground
  bow: { x: 3, y: 0, scale: 1.1 },
  book: { x: 0, y: -12 },               // carried by the top edge
  compass: { x: 0, y: -9 },
  lantern: { x: 0, y: -16 },            // by its handle
  shield: { x: -3, y: 0, fist: false }, // worn on the forearm: the shield covers the hand
};
/** A held item placed so the grip point sits in the hand, with the fist drawn over the handle. */
export function HeldItem({ v, hand, tone }: { v: string; hand: { x: number; y: number }; tone: string }) {
  const { shape } = vis(v);
  const g = GRIP[shape] ?? { x: 0, y: 0 };
  const k = g.scale ?? 1;
  return <g data-held={shape}>
    <g transform={`translate(${hand.x} ${hand.y}) scale(${k}) translate(${-g.x} ${-g.y})`}><GearShape v={v} mode="figure" /></g>
    {g.fist !== false && <g {...line} strokeWidth={2.6}>
      <ellipse cx={hand.x} cy={hand.y} rx="7.5" ry="6.5" fill={tone} />
      <path d={`M${hand.x - 5} ${hand.y - 1}h10`} fill="none" strokeWidth={1.6} opacity={0.55} />
    </g>}
  </g>;
}

/** Full-body paper doll. The silhouette, face and palette match HeroPortrait. */
export function HeroFigure(props: { look: PortraitLook; gear?: GearVisuals; size?: number; label?: string; facing?: "front" | "right" }) {
  const style = useArtStyle();
  if (style === "teen" && props.look.model !== "custom") return <ApprovedFigure model={modelFor(props.look)} look={props.look} size={props.size} label={props.label} gear={props.gear ?? {}} />;
  return style === "teen" ? <TeenFigure {...props} /> : <KidsFigure {...props} />;
}
function KidsFigure({ look, gear = {}, size = 200, label, facing = "front" }: { look: PortraitLook; gear?: GearVisuals; size?: number; label?: string; facing?: "front" | "right" }) {
  const tone = skin(look.params?.skinTone ?? 0.5);
  const accent = ACCENT[look.color] ?? ACCENT.amber;
  const bw = look.body === "sturdy" ? 1.1 : look.body === "tall" ? 0.93 : 1;
  // the starter "plain tunic" takes the hero's own colour, so beginners don't all look alike
  const bodyFill = gear.armor && !/^tunic:sand$/.test(gear.armor) ? vis(gear.armor).c : accent;
  const robe = look.outfit === "robe";
  // trousers and boots take a deep shade of the hero's colour (not plain ink), so the
  // figure reads as clothed and every hero has its own palette
  const legs = lerp(accent, HERO_INK, 0.62), boots = lerp(accent, HERO_INK, 0.82);
  const sleeve = lerp(bodyFill, HERO_INK, 0.12), trim = lerp(bodyFill, "#FFFFFF", 0.55);
  return <svg viewBox="0 0 180 240" width={size * 0.75} height={size} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}
    data-hero-figure data-style="minimal-4-2" data-gear={Object.values(gear).join(" ")}>
    <ellipse cx="90" cy="222" rx="44" ry="7" fill={HERO_INK} opacity={0.2} />
    <g className="hero-body" transform={`translate(90 0) scale(${bw} 1) translate(-90 0)`}>
      {gear.cloak && <path d="M61 89Q90 79 119 89L138 192Q90 208 42 192Z" fill={vis(gear.cloak).c} {...line} />}
      <path d="M64 148L61 204H78L89 157L99 204H117L114 148Z" fill={legs} {...line} />
      <path d="M59 200H80V217H52Q49 208 59 200ZM98 200H118Q129 208 126 217H98Z" fill={boots} {...line} />
      <path d="M58 205H79M99 205H120" fill="none" stroke={trim} strokeWidth={2} opacity={0.7} />
      <path d="M63 94Q47 98 42 119L36 140Q34 150 43 151Q51 151 54 139L63 119Z" fill={tone} {...line} />
      <path d="M116 94Q131 100 135 121L141 135Q145 144 137 148Q129 150 125 138L116 119Z" fill={tone} {...line} />
      {/* short sleeves: the arms start inside the garment, not from a bare vest */}
      <path d="M64 89Q48 93 43 113L57 120L66 104Z" fill={sleeve} {...line} />
      <path d="M116 89Q132 95 137 115L123 121L114 104Z" fill={sleeve} {...line} />
      <path d={robe ? "M62 88Q90 80 118 88L132 158Q90 169 48 158Z" : "M62 88Q90 80 118 88L124 154Q90 163 56 154Z"} fill={bodyFill} {...line} strokeWidth={3.6} />
      <path d={robe ? "M50 150Q90 160 130 150" : "M57 146Q90 154 123 146"} fill="none" stroke={trim} strokeWidth={3.2} strokeLinecap="round" opacity={0.85} />
      {look.outfit === "explorer" ? <path d="M75 86L90 102 105 86 108 112 90 124 72 112Z" fill={HERO_CREAM} {...line} />
        : <path d="M76 86L90 101 104 86" fill="none" stroke={HERO_CREAM} strokeWidth={4} strokeLinejoin="round" />}
      {look.outfit === "armor" || gear.armor?.startsWith("scale") ? <path d="M77 117Q90 128 103 117" fill="none" stroke={HERO_CREAM} strokeWidth={3.5} strokeLinecap="round" /> : null}
      <path d="M81 72V91Q90 98 99 91V72" fill={tone} {...line} />
      <g transform="translate(90 51)"><HairBack kind={look.hair} /><Face look={look} tone={tone} facing={facing} /></g>
      {gear.head && <g transform="translate(90 51)"><GearShape v={gear.head} mode="figure" /></g>}
      {gear.amulet && <g transform="translate(90 110)"><GearShape v={gear.amulet} mode="figure" /></g>}
      {gear.bracelet && <g transform="translate(43 134)"><GearShape v={gear.bracelet} mode="figure" /></g>}
      {gear.ring1 && <g transform="translate(42 145)"><GearShape v={gear.ring1} mode="figure" /></g>}
      {gear.ring2 && <g transform="translate(137 141)"><GearShape v={gear.ring2} mode="figure" /></g>}
      {gear.main && <HeldItem v={gear.main} hand={HAND.main} tone={tone} />}
      {gear.off && <HeldItem v={gear.off} hand={HAND.off} tone={tone} />}
    </g>
  </svg>;
}
