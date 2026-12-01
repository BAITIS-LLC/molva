/**
 * The approved teen character set (docs/design/game/APPROVED-TEEN-2026-11.md), drawn as vectors.
 * The drawings are the approved sketches themselves (approvedArtSvg.ts, generated from the SVG
 * sources); this file only fills in what varies: the learner's skin tone and colour, the weapon
 * in the hand, the team's colours on the shared robot, each monster family's palette and its own
 * parts, the boss's phase and defeat. No raster images: a few KB instead of ~650 KB of PNG.
 */
import { useId } from "react";
import type { GearVisuals, PortraitLook } from "./heroart";
import { lerp, vis } from "./heroart";
import { itemSvg, mageSvg, monsterEyesSvg, monsterSvg, robotSvg, scoutSvg, staffSvg, swordSvg, type HeroPalette, type MonsterPalette, type RobotPalette } from "./approvedArtSvg";

export type ApprovedModel = "scout" | "mage" | "robot";
export function modelFor(look: PortraitLook): ApprovedModel {
  return look.model === "mage" ? "mage" : look.model === "robot" ? "robot" : "scout";
}

const INK = "#17131F";
const SKIN = ["#F7C79A", "#E8AE72", "#C98A55", "#A0663C", "#6E4329"];
const ACCENT: Record<string, string> = { amber: "#FFB81A", teal: "#13BFC0", crimson: "#FF2E7E", indigo: "#6B4CFF", olive: "#8CC920" };
const dark = (c: string, t = 0.3) => lerp(c, "#2A1240", t);
const skinOf = (t: number | undefined) => SKIN[Math.min(SKIN.length - 1, Math.max(0, Math.round((t ?? (0.5)) * (SKIN.length - 1))))]!;
/** Only colours we chose ever reach the markup (it is injected as a string). */
const hex = (c: string | undefined, fallback: string) => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : fallback);
const uid = () => useId().replace(/[^a-zA-Z0-9]/g, "");

// ------------------------------------------------------------------ heroes ----
const MODEL_DEFAULTS = {
  scout: { coat: "#13BFC0", scarf: "#FF2E7E", hair: "#241B3A", hairShade: "#241B3A", hairHi: "#5B4A8C", legs: "#3B3F8F", legsShade: "#2A2C6B", eyes: "#13BFC0", skin: 0 },
  mage: { coat: "#FF7A2F", scarf: "#6B4CFF", hair: "#E8457A", hairShade: "#B82A5C", hairHi: "#FF8FB3", legs: "#2B2440", legsShade: "#1B1630", eyes: "#8A5CFF", skin: 0.5 },
} as const;

/** The weapon in the right hand: the learner's main-hand gear when it has a drawing, else the model's own. */
function weaponFor(model: "scout" | "mage", main: string | undefined): string {
  const { shape, c } = vis(main);
  const gem = main ? hex(c, "#FF2E7E") : model === "mage" ? "#7FE3D2" : "#FF2E7E";
  const kind = shape === "staff" ? "staff" : shape === "bow" || shape === "book" || shape === "compass" || shape === "lantern" || !shape ? (model === "mage" ? "staff" : "sword") : "sword";
  return kind === "staff"
    ? staffSvg({ metal: "", metalShade: "#5A3519", guard: "#FFD23F", grip: "#7B4B2A", gem })
    : swordSvg({ metal: "#EAF6FF", metalShade: "#9DBDE6", guard: "#FFB81A", grip: "#7B4B2A", gem });
}
/** Off-hand shield on the forearm, head gear as a band across the forehead. */
function extrasFor(gear: GearVisuals): string {
  let out = "";
  if (gear.off && vis(gear.off).shape === "shield")
    out += `<g transform="translate(96 334) scale(.62) translate(-300 -105)">${itemSvg.shield}</g>`;
  if (gear.head) {
    const c = hex(vis(gear.head).c, "#FFB81A");
    out += `<g transform="translate(0 -16)"><path d="M136 116Q200 88 264 116L262 132Q200 106 138 132Z" fill="${c}" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/></g>`;
  }
  return out;
}
function heroMarkup(model: "scout" | "mage", look: PortraitLook, gear: GearVisuals, u: string): string {
  const d = MODEL_DEFAULTS[model];
  const coat = hex(ACCENT[look.color], d.coat);
  // keep the scarf from melting into a same-coloured jacket
  const scarf = coat === d.scarf ? (model === "scout" ? "#FFB81A" : "#FF2E7E") : d.scarf;
  const skin = skinOf(look.params?.skinTone ?? d.skin);
  const p: HeroPalette = {
    u, skin, skinShade: lerp(skin, "#5A2A10", 0.22), coat, coatShade: dark(coat), scarf, scarfShade: dark(scarf, 0.25),
    hair: d.hair, hairShade: d.hairShade, hairHi: d.hairHi, legs: d.legs, legsShade: d.legsShade,
    eyes: model === "scout" ? coat : d.eyes, weapon: weaponFor(model, gear.main),
  };
  return (model === "scout" ? scoutSvg(p) : mageSvg(p)) + extrasFor(gear);
}

// ------------------------------------------------------------------ robot ----
/** The team's shared hero: the joints, scarf and crystal take the team's colours. */
function robotMarkup(look: PortraitLook | undefined, gear: GearVisuals | undefined): string {
  const joint = hex(look ? ACCENT[look.color] : undefined, "#FF2E7E");
  const trim = joint === "#13BFC0" ? "#FFB81A" : "#13BFC0";
  // the team's armour tints the plating; the main-hand gear's colour lights the crystal core
  const armor = gear?.armor ? lerp(hex(vis(gear.armor).c, "#EAF6FF"), "#FFFFFF", 0.72) : "#EAF6FF";
  const crystal = gear?.main ? lerp(hex(vis(gear.main).c, "#7FE3D2"), "#FFFFFF", 0.25) : "#7FE3D2";
  const p: RobotPalette = { armor, armorShade: lerp(armor, "#3B3F8F", 0.28), joint, jointShade: dark(joint, 0.25), trim, crystal, crystalShade: dark(crystal, 0.2), dark: "#3B3F8F", darkShade: "#2A2C6B" };
  return robotSvg(p);
}

// ------------------------------------------------------------------ monsters ----
export type MonsterFamily = "moth" | "spinner" | "tortoise" | "lion" | "bird" | "deer" | "mouse" | "ant" | "tree" | "ghost";
type Pal = Omit<MonsterPalette, "u" | "eyesSvg" | "extraBack" | "extraFront">;
const BASE: Pal = { body: "#E8356B", bodyShade: "#B3264F", belly: "#FFB88A", bellyShade: "#E88E5C", horn: "#FFD23F", hornShade: "#E8A21A", spike: "#3A2466", socket: "#7A1638", eye: "#FFF36B", mouth: "#3A0F2A" };
const PAL: Record<MonsterFamily, Partial<Pal>> = {
  moth: { body: "#8C5BD6", bodyShade: "#5E3A9E", belly: "#F4D28B", bellyShade: "#D9B266", spike: "#2A1A4A", socket: "#3E2470" },
  spinner: { body: "#4A4466", bodyShade: "#2E2A44", belly: "#E8356B", bellyShade: "#B3264F", horn: "#E8356B", hornShade: "#B3264F", spike: "#17131F", socket: "#22203A", eye: "#FF4D4D" },
  tortoise: { body: "#4FA36A", bodyShade: "#2F6E45", belly: "#F2D9A0", bellyShade: "#D9BB78", horn: "#C98A55", hornShade: "#9C6436", spike: "#6B4A2B", socket: "#245236" },
  lion: { body: "#E8A23A", bodyShade: "#B8731A", belly: "#FFE2A8", bellyShade: "#F0C27A", horn: "#FFF3DC", hornShade: "#E8D6B0", spike: "#7A3A10", socket: "#8A4A16" },
  bird: { body: "#2F9BD6", bodyShade: "#1D6C9E", belly: "#FFE08A", bellyShade: "#F0C55A", horn: "#FFB81A", hornShade: "#D98E0A", spike: "#173A66", socket: "#14507A" },
  deer: { body: "#B36B3D", bodyShade: "#80461F", belly: "#F4D2B0", bellyShade: "#DDB088", horn: "#F2E6C9", hornShade: "#D6C59E", spike: "#4A2A12", socket: "#5E3418" },
  mouse: { body: "#8E8AA6", bodyShade: "#615C7A", belly: "#FFC7D6", bellyShade: "#F29AB4", horn: "#FFF3DC", hornShade: "#E0D6E8", spike: "#3A3550", socket: "#4A4566", eye: "#FF5A8A" },
  ant: { body: "#C23A2A", bodyShade: "#8A2418", belly: "#F29A6B", bellyShade: "#D9764A", horn: "#2B1A1A", hornShade: "#17131F", spike: "#2B1A1A", socket: "#6A1A10" },
  tree: { body: "#7A5532", bodyShade: "#52361C", belly: "#B8935E", bellyShade: "#9C7A4E", horn: "#4FA36A", hornShade: "#2F6E45", spike: "#2F6E45", socket: "#3E2814", eye: "#B8FF6B" },
  ghost: { body: "#C9D6F2", bodyShade: "#8FA3D6", belly: "#EEF3FF", bellyShade: "#D3DDF5", horn: "#8FA3D6", hornShade: "#6A7FB8", spike: "#5B6AA8", socket: "#5B6AA8", eye: "#7FE3D2", mouth: "#3A2466" },
};
const ln = (w = 6) => `stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
/** A spiky ring (mane, leaf crown) as one path. */
function ring(cx: number, cy: number, r1: number, r2: number, n: number): string {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) { const r = i % 2 ? r1 : r2, a = (Math.PI * i) / n - Math.PI / 2; pts.push(`${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`); }
  return `M${pts.join("L")}Z`;
}
/** Each family's own parts, behind the body and in front of it. */
function familyParts(f: MonsterFamily | null, p: Pal): { back: string; front: string } {
  switch (f) {
    case "moth": return { back: `<path d="M150 210Q-20 150 6 -14Q130 10 176 150Z" fill="${p.bodyShade}" ${ln()}/><path d="M250 210Q420 150 394 -14Q270 10 224 150Z" fill="${p.bodyShade}" ${ln()}/><circle cx="54" cy="44" r="24" fill="${p.horn}" ${ln(4.5)}/><circle cx="346" cy="44" r="24" fill="${p.horn}" ${ln(4.5)}/><circle cx="54" cy="44" r="9" fill="${p.spike}"/><circle cx="346" cy="44" r="9" fill="${p.spike}"/><path d="M110 300Q30 330 40 410Q90 380 120 330Z" fill="${p.body}" ${ln()}/><path d="M290 300Q370 330 360 410Q310 380 280 330Z" fill="${p.body}" ${ln()}/>`, front: "" };
    case "spinner": return { back: [-1, 1].map((s) => [0, 1, 2].map((k) => { const y = 300 + k * 50, x0 = 200 + s * 90, x1 = 200 + s * 175, x2 = 200 + s * 190; return `<path d="M${x0} ${y}Q${x1} ${y - 60} ${x2} ${y + 40}" fill="none" ${ln(9)}/><path d="M${x0} ${y}Q${x1} ${y - 60} ${x2} ${y + 40}" fill="none" stroke="${p.bodyShade}" stroke-width="4" stroke-linecap="round"/>`; }).join("")).join(""), front: "" };
    case "tortoise": return { back: `<path d="M8 400Q0 140 200 128Q400 140 392 400Q200 450 8 400Z" fill="${p.spike}" ${ln()}/><path d="M44 380Q50 190 200 176Q350 190 356 380" fill="none" stroke="${p.horn}" stroke-width="6" stroke-linecap="round"/>`, front: "" };
    case "lion": return { back: `<path d="${ring(200, 160, 132, 188, 16)}" fill="${p.spike}" ${ln()}/>`, front: "" };
    case "bird": return { back: `<path d="M96 320Q-24 290 -14 120L36 176L14 96L76 160L76 76L124 240Z" fill="${p.bodyShade}" ${ln()}/><path d="M304 320Q424 290 414 120L364 176L386 96L324 160L324 76L276 240Z" fill="${p.bodyShade}" ${ln()}/>`, front: `<path d="M176 180L200 220L224 180Q200 170 176 180Z" fill="${p.horn}" ${ln(4.5)}/>` };
    case "deer": return { back: `<path d="M150 80L120 10M134 46L96 30M128 26L140 -6M250 80L280 10M266 46L304 30M272 26L260 -6" fill="none" ${ln(14)}/><path d="M150 80L120 10M134 46L96 30M128 26L140 -6M250 80L280 10M266 46L304 30M272 26L260 -6" fill="none" stroke="${p.horn}" stroke-width="7" stroke-linecap="round"/>`, front: "" };
    case "mouse": return { back: `<circle cx="96" cy="86" r="58" fill="${p.body}" ${ln()}/><circle cx="96" cy="86" r="32" fill="${p.belly}"/><circle cx="304" cy="86" r="58" fill="${p.bodyShade}" ${ln()}/><circle cx="304" cy="86" r="32" fill="${p.bellyShade}"/>`, front: "" };
    case "ant": return { back: `<path d="M170 76Q150 10 108 -2M230 76Q250 10 292 -2" fill="none" ${ln(7)}/><circle cx="104" cy="-4" r="11" fill="${p.horn}" ${ln(4.5)}/><circle cx="296" cy="-4" r="11" fill="${p.horn}" ${ln(4.5)}/>`, front: `<path d="M156 246Q134 286 168 296Q160 276 178 258Z" fill="${p.horn}" ${ln(4.5)}/><path d="M244 246Q266 286 232 296Q240 276 222 258Z" fill="${p.horn}" ${ln(4.5)}/>` };
    case "tree": return { back: `<path d="${ring(200, 92, 96, 130, 11)}" fill="${p.horn}" ${ln()}/><circle cx="120" cy="60" r="26" fill="${p.hornShade}" ${ln(4.5)}/><circle cx="280" cy="64" r="22" fill="${p.hornShade}" ${ln(4.5)}/>`, front: "" };
    case "ghost": return { back: "", front: `<path d="M70 430Q200 396 330 430L330 540Q296 512 266 540Q233 512 200 540Q167 512 134 540Q104 512 70 540Z" fill="${p.body}" ${ln()}/>` };
    default: return { back: "", front: `<path d="M258 112L276 132M266 108L284 128" fill="none" ${ln(3)}/>` };
  }
}
function monsterMarkup(family: MonsterFamily | null, phase: 1 | 2 | 3, won: boolean, u: string): string {
  let pal: Pal = { ...BASE, ...(family ? PAL[family] : {}) };
  if (phase === 3 && !won) pal = { ...pal, eye: "#FF5A2E" };              // enraged
  if (won) pal = Object.fromEntries(Object.entries(pal).map(([k, v]) => [k, lerp(v, "#9A93A8", 0.55)])) as Pal; // spent, greyed
  const parts = familyParts(family, pal);
  const p: MonsterPalette = { u, ...pal, eyesSvg: "", extraBack: parts.back, extraFront: parts.front };
  p.eyesSvg = won
    ? `<path d="M134 150L166 182M166 150L134 182M234 150L266 182M266 150L234 182" fill="none" ${ln(8)}/>`
    : monsterEyesSvg(p);
  return monsterSvg(p);
}

// ------------------------------------------------------------------ public ----
const VIEW = "0 -20 400 580";
const PORTRAIT: Record<ApprovedModel, string> = { scout: "100 6 200 200", mage: "90 10 220 220", robot: "84 -14 232 232" };

/** A full figure, or the head as a portrait, of an approved model — or a monster. */
export function ApprovedFigure({ model, size = 200, label, portrait = false, landscape = false, gear, role, look, family = null, phase = 1, won = false }: {
  model: ApprovedModel | "monster"; size?: number; label?: string; portrait?: boolean; landscape?: boolean;
  gear?: GearVisuals | string; role?: string | null; look?: PortraitLook; family?: MonsterFamily | null; phase?: 1 | 2 | 3; won?: boolean;
}) {
  const u = uid();
  const g: GearVisuals = typeof gear === "object" && gear ? gear : {};
  const lk: PortraitLook = look ?? { body: "slim", hair: "short", color: "", outfit: "tunic", model: model === "mage" ? "mage" : "scout" };
  const markup = model === "monster" ? monsterMarkup(family, phase, won, u)
    : model === "robot" ? robotMarkup(look, g)
    : heroMarkup(model, lk, g, u);
  const box = portrait && model !== "monster" ? PORTRAIT[model] : VIEW;
  const w = portrait ? size : landscape ? size : size * 400 / 580;
  const h = portrait ? size : landscape ? size * 0.75 : size;
  return <svg viewBox={box} width={w} height={h} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}
    style={{ maxWidth: "100%" }} data-style="approved-2026-11" data-model={model} data-family={family ?? undefined} data-phase={model === "monster" ? phase : undefined}
    data-won={model === "monster" ? won : undefined} data-gear={Object.values(g).join(" ") || (typeof gear === "string" ? gear : undefined) || undefined}
    data-role={role ?? undefined} data-hero-portrait={portrait || undefined}
    dangerouslySetInnerHTML={{ __html: markup }} />;
}

const ITEM_CENTER: Record<string, [number, number]> = { sword: [100, 105], shield: [300, 105], potion: [500, 105], staff: [100, 325], scroll: [300, 325], helmet: [500, 325] };
export type ApprovedItemKind = keyof typeof ITEM_CENTER;
/** One item from the approved sheet, cropped to its own square. */
export function ApprovedItem({ item, size = 44, label }: { item: ApprovedItemKind; size?: number; label?: string }) {
  const [cx, cy] = ITEM_CENTER[item]!;
  return <svg viewBox={`${cx - 92} ${cy - 96} 184 184`} width={size} height={size} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}
    data-approved-item={item} data-style="approved-2026-11" style={{ maxWidth: "100%" }} dangerouslySetInnerHTML={{ __html: itemSvg[item] ?? "" }} />;
}
const visualItems: Record<string, ApprovedItemKind> = { sword: "sword", shield: "shield", potion: "potion", staff: "staff", scroll: "scroll", hint: "scroll", book: "scroll", helmet: "helmet", hood: "helmet", crest: "helmet", circlet: "helmet", headband: "helmet" };
export const approvedItemFor = (visual: string): ApprovedItemKind | undefined => visualItems[visual.split(":")[0] ?? ""];
