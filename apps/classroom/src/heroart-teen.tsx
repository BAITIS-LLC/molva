/**
 * Teen style (12+): an original bold-vector look — heavy dark ink, one hard
 * cel-shadow tone per shape (light from the top left), longer proportions
 * (head ≈ 1/5 of the height), expressive eyes with a highlight, a saturated
 * pop palette. Same inputs as the kids figure (look + gear visuals), so a
 * learner's choices carry over between styles.
 */
import { useId } from "react";
import { GearShape, HeldItem, RoleHeadgear, lerp, vis, type BattleRole, type GearVisuals, type PortraitLook } from "./heroart";

export const TEEN_INK = "#15121F";
const SCARF = "#D8336A";
const ACCENT: Record<string, string> = { amber: "#FFB81A", teal: "#13BFC0", crimson: "#FF2E7E", indigo: "#6B4CFF", olive: "#8CC920" };
const SKIN = ["#F7CFA0", "#E8AE72", "#C98A55", "#A0663C", "#6E4329"];
const HAIR_HI: Record<string, string> = { amber: "#FF5AA8", teal: "#7B5CFF", crimson: "#21D4FD", indigo: "#FF8A3D", olive: "#FF2E7E" };
/** Vivid iris per palette colour — the reference look's bright two-tone eyes. */
const IRIS: Record<string, string> = { amber: "#7B5CFF", teal: "#35C4D7", crimson: "#FF5AA8", indigo: "#35C4D7", olive: "#FFB81A" };
const ink = { stroke: TEEN_INK, strokeWidth: 3.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const shade = (c: string) => lerp(c, "#2A1240", 0.34);
const skinOf = (t: number) => SKIN[Math.min(SKIN.length - 1, Math.max(0, Math.round(t * (SKIN.length - 1))))]!;

/** Five-point star path (the chest emblem every teen hero wears). */
function star(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let k = 0; k < 5; k++) {
    const ao = (-90 + k * 72) * Math.PI / 180, ai = (-54 + k * 72) * Math.PI / 180;
    pts.push(`${(cx + r * Math.cos(ao)).toFixed(1)} ${(cy + r * Math.sin(ao)).toFixed(1)}`);
    pts.push(`${(cx + r * 0.42 * Math.cos(ai)).toFixed(1)} ${(cy + r * 0.42 * Math.sin(ai)).toFixed(1)}`);
  }
  return `M${pts.join("L")}Z`;
}

/** A shape with one hard shadow: fill, then the shadow clipped to the shape, then the ink line. */
function Cel({ d, fill, shadow, clipId }: { d: string; fill: string; shadow: string; clipId: string }) {
  return <g>
    <clipPath id={clipId}><path d={d} /></clipPath>
    <path d={d} fill={fill} />
    <path d={shadow} fill={shade(fill)} clipPath={`url(#${clipId})`} />
    <path d={d} fill="none" {...ink} />
  </g>;
}

function TeenHair({ kind, accent, back }: { kind: string; accent: string; back?: boolean }) {
  const hi = HAIR_HI[Object.keys(ACCENT).find((k) => ACCENT[k] === accent) ?? "amber"] ?? "#FF5AA8";
  if (back) {
    if (kind === "braid") return <path d="M-16 -2Q-30 20-22 48Q-18 60-12 48Q-16 22-6 4Z" fill={TEEN_INK} {...ink} />;
    if (kind === "curly") return <path d="M-26 6Q-36 -22-14 -32Q10 -42 26 -22Q36 -4 24 16Z" fill={TEEN_INK} {...ink} />;
    return null;
  }
  if (kind === "turban") return <g {...ink}><path d="M-24 -6Q-28 -34 0 -38Q28 -34 24 -6Q4 -22-24 -6Z" fill={accent} /><path d="M-18 -20Q2 -32 20 -18" fill="none" stroke="#FFF6E8" strokeWidth={2.6} /></g>;
  if (kind === "shaved") return <path d="M-21 -8Q-22 -30 0 -31Q22 -30 21 -8Q10 -20-21 -8Z" fill={TEEN_INK} {...ink} />;
  // spiky fringe — the teen signature; a coloured streak in the accent's complementary hue
  const d = kind === "curly"
    ? "M-24 -2Q-34 -18-22 -28Q-24 -40-8 -38Q2 -48 14 -38Q30 -40 28 -24Q36 -12 24 0L18 -14Q6 -8-2 -20Q-10 -8-24 -2Z"
    : "M-23 -2Q-28 -26-10 -33Q8 -40 22 -28Q28 -20 24 -4L20 -16L14 -8L10 -20L2 -10L-4 -22L-12 -10L-16 -20Z";
  return <g><path d={d} fill={TEEN_INK} {...ink} /><path d="M6 -33Q14 -30 18 -22" fill="none" stroke={hi} strokeWidth={3.2} strokeLinecap="round" /></g>;
}

function TeenFace({ look, tone, facing, clipBase }: { look: PortraitLook; tone: string; facing: "front" | "right"; clipBase: string }) {
  // in battle the hero looks determined (eyes open, brows down) instead of smiling with closed eyes
  const expr = facing === "right" && (look.expression ?? "neutral") !== "surprised" ? "determined" : look.expression ?? "neutral";
  const p = look.params ?? {};
  const iris = Math.min(1.35, Math.max(0.8, p.irisScale ?? 1));
  const mouth = Math.min(1.5, Math.max(0.7, p.lipScale ?? 1));
  const tilt = Math.min(1, Math.max(-1, p.browTilt ?? 0));
  const turn = facing === "right" ? 4 : 0;
  const face = "M-20 -8Q-21 -28 0 -29Q21 -28 20 -8Q19 9 7 18Q0 22-7 18Q-19 9-20 -8Z";
  const irisColor = IRIS[look.color] ?? "#35C4D7";
  return <g>
    <Cel d={face} fill={tone} shadow="M6 -30L30 -30L30 30L2 30Q12 10 6 -30Z" clipId={`${clipBase}-face`} />
    {/* blush ticks + the pink brow-lift marks from the reference look */}
    <path d="M-17.5 6.5l3.4 2M-14.8 4.6l3 1.8M14.2 6.5l-3.4 2M11.6 4.6l-3 1.8" stroke="#FF7AB8" strokeWidth="1.7" strokeLinecap="round" opacity={0.6} fill="none" />
    <path d={`M-17 -12.5l3 -1.8M17 ${-12.5}l-3 -1.8`} stroke="#FF7AB8" strokeWidth="1.6" strokeLinecap="round" opacity={0.5} fill="none" />
    <g transform={`translate(${turn} 0)`}>
      {expr === "happy"
        ? <path d={`M-12 -2q${4 * iris} -6 ${8 * iris} 0M5 -2q${4 * iris} -6 ${8 * iris} 0`} fill="none" {...ink} strokeWidth={2.8} />
        : <g>
          {[-8, 8].map((x) => <g key={x}>
            {/* white of the eye, vivid iris, big + small highlight — the reference look */}
            <ellipse cx={x} cy={-1.5} rx={4 * iris} ry={expr === "surprised" ? 6.4 : 5.6} fill="#FFFFFF" {...ink} strokeWidth={2.3} />
            <ellipse cx={x + 0.5} cy={-0.6} rx={2.4 * iris} ry={expr === "surprised" ? 3.9 : 3.5} fill={irisColor} />
            <ellipse cx={x + 0.5} cy={-0.6} rx={1.15 * iris} ry={1.8} fill={TEEN_INK} />
            <circle cx={x - 1.5 * iris} cy={-3.4} r={1.5} fill="#FFFFFF" />
            <circle cx={x + 1.7 * iris} cy={1.3} r={0.8} fill="#FFFFFF" opacity={0.9} />
          </g>)}
        </g>}
      {/* angled brows give the look its attitude; the tilt slider moves the inner tips */}
      <path d={expr === "angry" || expr === "determined" ? "M-13 -9L-4 -6M4 -6L13 -9" : expr === "sad" ? "M-13 -7L-4 -9M4 -9L13 -7" : `M-13 -9L-4 ${-10 + tilt * 2.5}M4 ${-10 - tilt * 2.5}L13 -9`} fill="none" {...ink} strokeWidth={2.8} />
      {expr === "surprised" ? <ellipse cx="0" cy="10" rx={2.6 * mouth} ry="3.4" fill={TEEN_INK} />
        : <path d={expr === "determined" ? "M-4 10H4" : expr === "sad" || expr === "angry" ? `M${-4 * mouth} 11Q0 8 ${4 * mouth} 11` : expr === "happy" ? `M${-5 * mouth} 8Q0 14 ${6 * mouth} 8` : `M${-4 * mouth} 9Q1 11 ${5 * mouth} 8`} fill="none" {...ink} strokeWidth={2.4} />}
    </g>
  </g>;
}

const HAND = { main: { x: 50, y: 152 }, off: { x: 130, y: 150 } };

export function TeenFigure({ look, gear = {}, size = 200, label, facing = "front" }: { look: PortraitLook; gear?: GearVisuals; size?: number; label?: string; facing?: "front" | "right" }) {
  const id = useId().replace(/:/g, "");
  const tone = skinOf(look.params?.skinTone ?? 0.5);
  const accent = ACCENT[look.color] ?? ACCENT.amber!;
  const bw = look.body === "sturdy" ? 1.1 : look.body === "tall" ? 0.94 : 1;
  const body = gear.armor && !/^tunic:sand$/.test(gear.armor) ? vis(gear.armor).c : accent;
  const legs = lerp(accent, TEEN_INK, 0.72);
  const coat = look.outfit === "robe";
  const battle = facing === "right";
  const torso = coat ? "M66 90Q90 82 114 90L126 176Q90 184 54 176Z" : "M66 90Q90 82 114 90L118 150Q90 157 62 150Z";
  const capeColor = gear.cloak ? vis(gear.cloak).c : HAIR_HI[look.color] ?? "#FF5AA8";
  return <svg viewBox="0 0 180 240" width={size * 0.75} height={size} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}
    data-hero-figure data-style="teen-1" data-gear={Object.values(gear).join(" ")}>
    <ellipse cx="90" cy="226" rx="40" ry="6" fill={TEEN_INK} opacity={0.22} />
    <g className="hero-body" transform={`translate(90 0) scale(${bw} 1) translate(-90 0)`}>
      {/* flowing scarf-cape behind everything (the reference look's signature) */}
      <Cel d="M62 86Q90 76 118 86L136 192Q122 200 108 194L90 200L72 194Q58 200 44 192Z" fill={capeColor} shadow="M94 78H140V200H100Z" clipId={`${id}-cape`} />
      {gear.cloak && <Cel d="M64 88Q90 80 116 88L134 200Q90 212 46 200Z" fill={vis(gear.cloak).c} shadow="M92 80H140V214H92Z" clipId={`${id}-cloak`} />}
      {/* in battle (facing the boss) a scarf streams back behind the hero */}
      {battle && <path d="M82 90Q54 88 30 104L14 124L34 118L26 138L52 120L46 140L70 112Q80 102 88 98Z" fill={SCARF} {...ink} />}
      {/* legs: slim trousers and chunky trainers with white toe caps; a wide stride in battle */}
      <Cel d={battle ? "M70 148L52 208H68L90 162L108 208H124L110 148Z" : "M70 148L68 212H83L90 160L97 212H112L110 148Z"} fill={legs} shadow="M90 150H130V214H96Z" clipId={`${id}-legs`} />
      {(battle ? [[46, 66], [104, 124]] : [[66, 84], [96, 114]]).map(([a, b], i) => <g key={i} {...ink}>
        <path d={`M${a - 3} 206H${b + 1}L${b + 5} 214Q${b + 7} 218 ${b + 3} 219L${a - 5} 219Q${a - 8} 218 ${a - 7} 214Z`} fill={accent} />
        <path d={`M${a - 6} 219H${b + 4}Q${b + 7} 219 ${b + 6} 223L${b + 5} 226H${a - 7}L${a - 8} 223Q${a - 9} 219 ${a - 6} 219Z`} fill="#F4F1FF" />
        <path d={`M${a + 1} 208Q${a - 3} 213 ${a - 4} 218`} fill="none" stroke="#F4F1FF" strokeWidth={2.6} />
      </g>)}
      {/* arms in sleeves, ink outline under the colour */}
      <path d="M68 94Q56 102 54 124L51 146" fill="none" stroke={TEEN_INK} strokeWidth={17} strokeLinecap="round" />
      <path d="M112 94Q124 102 126 124L129 144" fill="none" stroke={TEEN_INK} strokeWidth={17} strokeLinecap="round" />
      <path d="M68 94Q56 102 54 124L51 146" fill="none" stroke={body} strokeWidth={10} strokeLinecap="round" />
      <path d="M112 94Q124 102 126 124L129 144" fill="none" stroke={shade(body)} strokeWidth={10} strokeLinecap="round" />
      {[HAND.main, HAND.off].map((h, i) => <circle key={i} cx={h.x} cy={h.y} r="6.5" fill={tone} {...ink} strokeWidth={3} />)}
      <Cel d={torso} fill={body} shadow={coat ? "M94 80H130V190H100Z" : "M94 80H124V160H100Z"} clipId={`${id}-torso`} />
      {/* white tee with the chest star, belt with a gold buckle; armour keeps a plate line */}
      <path d="M78 92Q90 98 102 92L103 148Q90 153 77 148Z" fill="#FFF6E8" {...ink} strokeWidth={2.6} />
      <path d={star(90, 122, 13)} fill="#FFC233" {...ink} strokeWidth={2.4} />
      {look.outfit === "armor" && <path d="M72 112Q90 122 108 112" fill="none" stroke="#FFF6E8" strokeWidth={3.4} strokeLinecap="round" />}
      {look.outfit === "explorer" && <path d="M74 120h10v10h-10zM96 120h10v10h-10z" fill={shade(body)} {...ink} strokeWidth={2.2} />}
      {/* belt with a buckle; in battle the scarf wraps the neck */}
      {!coat && <g {...ink} strokeWidth={2.6}><path d="M62 140H118L119 150H61Z" fill={SCARF} /><rect x="85" y="139" width="10" height="12" rx="2" fill="#F6B53B" /></g>}
      <path d="M85 72V90Q90 94 95 90V72" fill={tone} {...ink} strokeWidth={3} />
      {battle && <path d="M78 86Q90 96 102 86L104 94Q90 104 76 94Z" fill={SCARF} {...ink} strokeWidth={2.8} />}
      <g transform="translate(90 50) scale(1.2)">
        <TeenHair kind={look.hair} accent={accent} back />
        <TeenFace look={look} tone={tone} facing={facing} clipBase={id} />
        <TeenHair kind={look.hair} accent={accent} />
        {gear.head && <g transform="scale(.66)"><GearShape v={gear.head} mode="figure" /></g>}
      </g>
      {gear.amulet && <g transform="translate(90 112) scale(.8)"><GearShape v={gear.amulet} mode="figure" /></g>}
      {gear.bracelet && <g transform="translate(52 138) scale(.8)"><GearShape v={gear.bracelet} mode="figure" /></g>}
      {gear.main && <HeldItem v={gear.main} hand={HAND.main} tone={tone} />}
      {gear.off && <HeldItem v={gear.off} hand={HAND.off} tone={tone} />}
    </g>
  </svg>;
}

export function TeenPortrait({ look, size = 96, label, role }: { look: PortraitLook; size?: number; label?: string; role?: BattleRole | null }) {
  const id = useId().replace(/:/g, "");
  const tone = skinOf(look.params?.skinTone ?? 0.5);
  const accent = ACCENT[look.color] ?? ACCENT.amber!;
  return <svg viewBox="0 0 96 96" width={size} height={size} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}
    data-hero-portrait data-role={role ?? undefined} data-style="teen-1">
    <clipPath id={`${id}-c`}><circle cx="48" cy="48" r="45" /></clipPath>
    <circle cx="48" cy="48" r="46" fill={lerp(accent, "#FFFFFF", 0.72)} stroke={TEEN_INK} strokeWidth={2.4} />
    <g clipPath={`url(#${id}-c)`}>
      <path d="M-4 78L100 30V100H-4Z" fill={lerp(accent, "#FFFFFF", 0.5)} />
      <g transform="translate(48 50) scale(1.15)">
        <Cel d="M-34 46Q-32 24-12 20H12Q32 24 34 46Z" fill={accent} shadow="M4 16H40V50H8Z" clipId={`${id}-sh`} />
        <path d="M-7 20L0 28 7 20Z" fill="#FFF6E8" {...ink} strokeWidth={2.2} />
        <path d={star(0, 37, 6.5)} fill="#FFC233" {...ink} strokeWidth={1.8} />
        <path d="M-5 14V22H5V14" fill={tone} {...ink} strokeWidth={2.6} />
        <TeenHair kind={look.hair} accent={accent} back />
        <TeenFace look={look} tone={tone} facing="front" clipBase={id} />
        <TeenHair kind={look.hair} accent={accent} />
        {role && <g transform="translate(0 -2) scale(.66)"><RoleHeadgear role={role} /></g>}
      </g>
    </g>
  </svg>;
}
