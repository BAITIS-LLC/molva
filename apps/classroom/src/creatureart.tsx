import { ApprovedFigure } from "./ApprovedArt";
import { createContext, useContext } from "react";
import { HERO_CREAM, HERO_INK } from "./heroart";
import { useArtStyle } from "./artStyle";
import { TeenCreature } from "./creatureart-teen";

const GOLD = "#FFC233";
const TEAL = "#36B5A0";
const CORAL = "#E66B45";
const BERRY = "#C62F72";
const stroke = { stroke: HERO_INK, strokeWidth: 5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
type Family = "moth" | "spinner" | "tortoise" | "lion" | "bird" | "deer" | "mouse" | "ant" | "tree" | "ghost";
const FAMILIES: Record<string, Family> = {
  dustmoth: "moth", inkspinner: "spinner", rumblefoot: "tortoise",
  manticore: "lion", "gate-guardian": "lion", crocotta: "lion", "man-tiger": "lion", "lionheart-squad": "lion",
  laghupatanaka: "bird", chitranga: "deer", "white-doe": "deer", "shifter-road": "deer",
  mantharaka: "mouse", "mouse-warrior": "mouse", "gold-ants": "ant", "grabber-tree": "tree",
  astomi: "ghost", "naale-baa": "ghost", bhootbili: "ghost", "mirror-ghost": "ghost",
  "pot-demons": "ghost", "double-ghost": "ghost", "back-feet-ghost": "ghost",
};
function familyFor(id: string, name = ""): Family {
  if (FAMILIES[id]) return FAMILIES[id];
  const text = `${id} ${name}`.toLowerCase();
  const words: [Family, string][] = [["moth", "moth"], ["spinner", "spider"], ["tortoise", "tortoise"], ["bird", "crow"], ["deer", "deer"], ["mouse", "mouse"], ["ant", "ant"], ["tree", "tree"], ["ghost", "ghost"]];
  return words.find(([, word]) => text.includes(word))?.[0] ?? "lion";
}
/** Colours and ink for the two art styles: kids (rounded, soft) and teen (bold ink, saturated). */
type Pal = { gold: string; teal: string; coral: string; berry: string; cream: string; ink: string; stroke: typeof stroke; teen: boolean };
const KIDS_PAL: Pal = { gold: GOLD, teal: TEAL, coral: CORAL, berry: BERRY, cream: HERO_CREAM, ink: HERO_INK, stroke, teen: false };
const TEEN_PAL: Pal = { gold: "#FFC21A", teal: "#12C2C9", coral: "#FF5A36", berry: "#FF2E7E", cream: "#FFF6E8", ink: "#15121F",
  stroke: { ...stroke, stroke: "#15121F", strokeWidth: 6.5 }, teen: true };
const PalCtx = createContext<Pal>(KIDS_PAL);
const usePal = () => useContext(PalCtx);

function Eyes({ x = 150, y = 94, gap = 20 }: { x?: number; y?: number; gap?: number }) {
  const C = usePal();
  // teen: sharper almond eyes with a highlight and a short angled brow
  if (C.teen) return <g className="creature-eyes">{[x - gap / 2, ...(gap ? [x + gap / 2] : [])].map((cx, i) => <g key={i}>
    <path d={`M${cx - 6} ${y}Q${cx} ${y - 8} ${cx + 6} ${y}Q${cx} ${y + 6} ${cx - 6} ${y}Z`} fill={C.ink} />
    <circle cx={cx - 1.6} cy={y - 1.8} r="1.6" fill="#FFFFFF" />
    <path d={`M${cx - 7} ${y - 9}L${cx + 5} ${y - 7}`} stroke={C.ink} strokeWidth="2.6" strokeLinecap="round" />
  </g>)}</g>;
  return <g className="creature-eyes" fill={C.ink}><ellipse cx={x - gap / 2} cy={y} rx="4" ry="5.5" /><ellipse cx={x + gap / 2} cy={y} rx="4" ry="5.5" /></g>;
}
function Seal({ x, y, color, scale = 1 }: { x: number; y: number; color?: string; scale?: number }) {
  const C = usePal();
  color = color ?? C.gold;
  return <g transform={`translate(${x} ${y}) scale(${scale})`} {...C.stroke} strokeWidth={3}>
    <path d="M0-15L12-4 9 12-9 12-12-4Z" fill={color} />
    <path d="M0-7L5 0 0 7-5 0Z" fill={C.cream} stroke="none" />
  </g>;
}
function Moth({ phase }: { phase: 1 | 2 | 3 }) {
  const C = usePal();
  const lower = phase === 1 ? C.gold : phase === 2 ? C.coral : C.berry;
  const detail = phase === 1 ? C.coral : C.gold;
  return <g>
    <g className="wing wing-left-upper">
      <path d="M148 111Q100 24 41 34Q8 42 23 83Q50 139 140 153Z" fill={C.teal} {...C.stroke} />
      <path d="M59 62Q94 64 122 116Q83 117 54 87Z" fill={C.gold} {...C.stroke} />
      <Seal x={87} y={88} color={C.coral} scale={0.8} />
      <path d="M36 61Q28 74 47 97M113 126L130 138" fill="none" stroke={C.cream} strokeWidth={6} strokeLinecap="round" />
      <circle cx="48" cy="51" r="6" fill={C.cream} />
    </g>
    <g className="wing wing-right-upper">
      <path d="M172 111Q220 24 279 34Q312 42 297 83Q270 139 180 153Z" fill={C.teal} {...C.stroke} />
      <path d="M261 62Q226 64 198 116Q237 117 266 87Z" fill={C.gold} {...C.stroke} />
      <Seal x={233} y={88} color={C.coral} scale={0.8} />
      <path d="M284 61Q292 74 273 97M207 126L190 138" fill="none" stroke={C.cream} strokeWidth={6} strokeLinecap="round" />
      <circle cx="272" cy="51" r="6" fill={C.cream} />
    </g>
    <g className="wing wing-left-lower">
      <path d="M140 143Q73 124 43 162Q15 200 66 213Q110 220 148 168Z" fill={lower} {...C.stroke} />
      <path d="M49 170Q67 151 104 157L119 174Q89 201 58 194Z" fill={C.cream} {...C.stroke} strokeWidth={3} />
      <Seal x={79} y={177} color={detail} scale={0.65} />
    </g>
    <g className="wing wing-right-lower">
      <path d="M180 143Q247 124 277 162Q305 200 254 213Q210 220 172 168Z" fill={lower} {...C.stroke} />
      <path d="M271 170Q253 151 216 157L201 174Q231 201 262 194Z" fill={C.cream} {...C.stroke} strokeWidth={3} />
      <Seal x={241} y={177} color={detail} scale={0.65} />
    </g>
    <g className="moth-body">
      <path d="M147 108Q160 98 173 108L180 185Q160 212 140 185Z" fill={C.gold} {...C.stroke} />
      <path d="M145 145L160 157 175 145M143 169L160 182 177 169" fill="none" stroke={C.coral} strokeWidth={6} strokeLinejoin="round" />
      <path d="M148 81Q128 49 112 54M172 81Q192 49 208 54" fill="none" {...C.stroke} />
      <path d="M105 50L116 48 118 60 108 61ZM215 50L204 48 202 60 212 61Z" fill={C.coral} {...C.stroke} strokeWidth={3} />
      <path d="M134 92Q134 62 160 62Q186 62 186 92Q186 122 160 124Q134 122 134 92Z" fill={C.gold} {...C.stroke} />
      <path d="M142 73Q160 62 178 73" fill="none" stroke={C.cream} strokeWidth={5} strokeLinecap="round" />
      <g className="moth-eyes"><Eyes x={160} y={92} gap={24} /></g>
      <path d="M154 108Q160 113 166 108" fill="none" {...C.stroke} strokeWidth={3} />
    </g>
  </g>;
}
function Spinner() {
  const C = usePal();
  return <g {...C.stroke}>
    <path d="M129 95L91 44 70 29M119 105L65 62 35 70M113 133L52 119 23 143M118 161L66 184 55 213M191 95L229 44 250 29M201 105L255 62 285 70M207 133L268 119 297 143M202 161L254 184 265 213" fill="none" strokeWidth={10} />
    <ellipse cx="160" cy="139" rx="54" ry="60" fill={C.teal} />
    <Seal x={160} y={137} scale={1.5} />
    <path d="M124 164L133 173M196 164L187 173" stroke={C.cream} strokeWidth={6} />
    <ellipse cx="160" cy="69" rx="35" ry="30" fill={C.gold} />
    <path d="M139 49Q160 36 181 49" fill="none" stroke={C.coral} strokeWidth={6} />
    <Eyes x={160} y={69} gap={24} />
  </g>;
}
function Tortoise() {
  const C = usePal();
  return <g {...C.stroke}>
    <path d="M62 178L51 211H91L102 183M199 183L209 211H249L239 174" fill={C.gold} />
    <path d="M45 159Q160 185 270 157L263 188H59Z" fill={C.gold} />
    <path d="M55 160Q65 70 166 74Q248 80 261 161Z" fill={C.teal} />
    <path d="M155 87L200 130 155 164 110 130Z" fill={C.gold} />
    <path d="M81 119L108 94 126 128 106 153 78 141ZM202 97L231 118 237 145 206 153 185 130Z" fill={C.cream} strokeWidth={3} />
    <Seal x={155} y={130} color={C.coral} scale={0.9} />
    <path d="M252 151Q262 115 287 129Q307 145 289 168Q276 183 256 174Z" fill={C.gold} />
    <path d="M263 164Q277 173 289 160" fill="none" stroke={C.coral} strokeWidth={4} />
    <Eyes x={282} y={147} gap={0} />
  </g>;
}
function Lion({ pale = false }: { pale?: boolean }) {
  const C = usePal();
  return <g>
    <path d="M96 145Q58 155 54 202H220Q232 157 185 140Z" fill={C.gold} {...C.stroke} />
    <path d="M84 166L75 212H110L120 169M161 167L171 212H205L196 160" fill={C.gold} {...C.stroke} />
    <path d="M69 177Q28 184 35 137Q38 120 51 122" fill="none" {...C.stroke} strokeWidth={10} />
    <path d="M39 135L26 121 46 114 57 128Z" fill={C.coral} {...C.stroke} />
    <Seal x={145} y={174} color={C.coral} scale={0.9} />
    <g transform="translate(155 100)">{Array.from({ length: 12 }, (_, n) => <path key={n} d="M0 -31Q20 -13 0 8Q-20 -13 0 -31Z" fill={C.teal} {...C.stroke} transform={`rotate(${n * 30}) translate(0 -52)`} />)}</g>
    <path d="M108 96Q108 54 155 52Q202 54 202 96Q202 140 155 144Q108 140 108 96Z" fill={pale ? C.cream : C.gold} {...C.stroke} />
    <path d="M119 70L132 60 139 77 124 83ZM171 77L179 60 192 70 186 84Z" fill={C.coral} {...C.stroke} strokeWidth={3} />
    <Eyes x={155} y={93} gap={40} />
    <path d="M134 108Q155 97 176 108L171 127Q155 142 139 127Z" fill={C.cream} {...C.stroke} strokeWidth={3} />
    <path d="M142 119Q155 130 168 119" fill="none" {...C.stroke} strokeWidth={4} />
    <path d="M187 74L195 83M187 86L195 94" fill="none" {...C.stroke} strokeWidth={3} />
  </g>;
}
function Bird() {
  const C = usePal();
  return <g {...C.stroke}>
    <path d="M89 188L78 215M122 191L125 215M65 216H91M114 216H140" fill="none" />
    <path d="M115 61Q49 88 63 161Q72 207 127 191Q175 177 170 119Z" fill={C.teal} />
    <path d="M79 112Q117 108 141 160Q99 174 76 143Z" fill={C.gold} />
    <path d="M91 129L105 146M107 120L124 140" fill="none" stroke={C.cream} strokeWidth={5} />
    <Seal x={104} y={146} color={C.coral} scale={0.55} />
    <path d="M116 68Q114 32 150 30Q183 31 182 66Q182 96 150 102Q121 101 116 68Z" fill={C.teal} />
    <path d="M178 52L222 70 179 83Z" fill={C.gold} />
    <path d="M183 63L208 70" fill="none" strokeWidth={3} />
    <Eyes x={158} y={60} gap={0} />
    <path d="M127 34L119 13 138 24 148 6 155 29Z" fill={C.coral} />
  </g>;
}
function Deer() {
  const C = usePal();
  return <g {...C.stroke}>
    <path d="M86 148L74 210H96L111 159M177 155L186 210H209L202 145" fill={C.gold} />
    <path d="M68 126Q99 88 180 113Q226 128 206 158Q148 178 83 155Z" fill={C.gold} />
    <Seal x={114} y={137} color={C.teal} scale={0.65} /><Seal x={155} y={137} color={C.coral} scale={0.65} />
    <path d="M179 128Q172 85 191 62L224 78 216 135Z" fill={C.gold} />
    <path d="M187 67Q169 31 189 27Q210 16 230 36Q247 55 225 79Q204 95 187 67Z" fill={C.gold} />
    <path d="M193 32L177 12 176 0M208 26L211 7 225 0M182 20L195 13M213 15L223 22" fill="none" stroke={C.teal} strokeWidth={8} />
    <path d="M197 64L209 74 219 65" fill="none" stroke={C.cream} strokeWidth={5} />
    <path d="M74 122L48 98 46 117" fill={C.teal} />
    <Eyes x={214} y={49} gap={0} />
  </g>;
}
function Mouse() {
  const C = usePal();
  return <g {...C.stroke}>
    <path d="M104 172Q46 179 40 142Q36 117 52 112" fill="none" strokeWidth={10} />
    <ellipse cx="145" cy="148" rx="76" ry="57" fill={C.gold} />
    <path d="M91 135Q112 110 145 118L166 145 143 170 104 161Z" fill={C.teal} />
    <Seal x={126} y={142} color={C.coral} scale={0.75} />
    <path d="M182 123Q179 71 221 71Q262 75 254 118Q249 153 212 159Z" fill={C.gold} />
    <circle cx="202" cy="68" r="26" fill={C.teal} /><circle cx="240" cy="74" r="22" fill={C.teal} />
    <circle cx="202" cy="68" r="13" fill={C.gold} strokeWidth={3} /><circle cx="240" cy="74" r="10" fill={C.gold} strokeWidth={3} />
    <path d="M247 106L281 120 249 135Z" fill={C.coral} />
    <path d="M109 185L100 210H133M174 188L183 210H208" fill={C.gold} />
    <Eyes x={230} y={105} gap={0} />
  </g>;
}
function Ant() {
  const C = usePal();
  return <g {...C.stroke}>
    <path d="M113 136L70 102 48 62M117 155L63 155 35 174M125 172L88 199 80 219M168 136L205 96 215 64M168 155L220 155 251 175M157 177L185 204 190 220" fill="none" />
    <ellipse cx="115" cy="154" rx="42" ry="43" fill={C.gold} />
    <Seal x={110} y={153} color={C.coral} scale={0.85} />
    <ellipse cx="179" cy="136" rx="36" ry="32" fill={C.coral} />
    <path d="M179 115L191 136 179 157 167 136Z" fill={C.cream} strokeWidth={3} />
    <ellipse cx="228" cy="107" rx="34" ry="32" fill={C.gold} />
    <path d="M213 80L194 47M235 77L248 43" fill="none" />
    <path d="M185 42L197 40 200 51 188 54ZM246 36L257 42 252 53 242 47Z" fill={C.teal} strokeWidth={3} />
    <Eyes x={235} y={104} gap={16} />
  </g>;
}
function Tree() {
  const C = usePal();
  return <g {...C.stroke}>
    <path d="M119 205L133 104H189L203 205Z" fill={C.gold} />
    <path d="M139 128L87 108 62 78M182 126L231 100 253 66" fill="none" stroke={C.gold} strokeWidth={22} />
    <path d="M53 119Q27 90 56 65Q45 24 91 25Q119 0 148 22Q181 1 204 29Q250 15 255 58Q287 84 258 111Q229 144 184 126Q144 153 112 128Q75 147 53 119Z" fill={C.teal} />
    <path d="M83 79Q96 55 111 77Q102 97 83 79ZM140 52Q158 24 174 50Q164 74 140 52ZM199 86Q216 58 232 82Q222 105 199 86Z" fill={C.gold} strokeWidth={3} />
    <circle cx="77" cy="108" r="9" fill={C.coral} strokeWidth={3} /><circle cx="191" cy="41" r="9" fill={C.coral} strokeWidth={3} /><circle cx="241" cy="105" r="9" fill={C.coral} strokeWidth={3} />
    <Eyes x={161} y={145} gap={30} />
    <Seal x={160} y={180} color={C.coral} scale={0.75} />
  </g>;
}
function Ghost() {
  const C = usePal();
  return <g {...C.stroke}>
    <path d="M88 203Q113 164 88 131Q70 89 103 54Q155 7 206 52Q239 88 218 135Q199 167 230 203L194 185 166 211 139 185Z" fill={C.cream} />
    <path d="M111 76Q160 41 203 76" fill="none" stroke={C.teal} strokeWidth={12} />
    <path d="M129 56L141 46 150 57M176 52L185 60" fill="none" stroke={C.gold} strokeWidth={5} />
    <Eyes x={157} y={110} gap={40} />
    <path d="M144 137Q156 146 169 137" fill="none" />
    <path d="M111 161Q158 184 210 157" fill="none" stroke={C.teal} strokeWidth={7} />
    <Seal x={160} y={163} color={C.gold} scale={0.75} />
  </g>;
}

/** One shared, flat SVG language for arena bosses and bestiary cards. */
/** Families drawn in profile, looking to the right of the picture. */
const PROFILE_RIGHT = new Set<Family>(["tortoise", "bird", "deer", "mouse", "ant"]);

export function CreatureArt({ creatureId, name, phase = 1, won = false, size, label, className = "", facing }: {
  creatureId: string; name?: string; phase?: 1 | 2 | 3; won?: boolean; size?: number; label?: string; className?: string;
  /** "left": the creature looks at someone on its left (the hero, in battle). Profile art is mirrored,
   *  front-facing art turns its eyes. Default: as drawn. */
  facing?: "left";
}) {
  const family = familyFor(creatureId, name);
  const style = useArtStyle();
  const teen = style === "teen";
  if (style === "teen") return <div className={className} data-creature={creatureId} data-phase={phase} data-won={won} data-family={family} style={{ width: size ?? 220, maxWidth: "100%" }}><ApprovedFigure model="monster" family={family} phase={phase} won={won} landscape size={size ?? 220} label={label ?? name} /></div>;
  const pal = teen ? TEEN_PAL : KIDS_PAL;
  const mirror = facing === "left" && PROFILE_RIGHT.has(family);
  const gaze = facing === "left" && !mirror ? " gaze-left" : "";
  const artEl = <PalCtx.Provider value={pal}>
      <g transform={mirror ? "translate(320 0) scale(-1 1)" : undefined}>
    {teen ? <TeenCreature family={family} phase={phase} won={won} /> : <>
    {family === "moth" && <Moth phase={phase} />}
    {family === "spinner" && <Spinner />}
    {family === "tortoise" && <Tortoise />}
    {family === "lion" && <Lion pale={won} />}
    {family === "bird" && <Bird />}
    {family === "deer" && <Deer />}
    {family === "mouse" && <Mouse />}
    {family === "ant" && <Ant />}
    {family === "tree" && <Tree />}
    {family === "ghost" && <Ghost />}
    </>}
    </g>
  </PalCtx.Provider>;
  return <svg className={`creature-art ${className}${gaze}`} data-facing={facing ?? "as-drawn"} viewBox="0 0 320 240" width={size} height={size ? size * 0.75 : undefined}
    role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} data-creature={creatureId} data-family={family} data-style={teen ? "teen-1" : "minimal-4-2"}>
    <ellipse cx="160" cy="222" rx={family === "bird" ? 63 : 105} ry="10" fill={pal.ink} opacity={0.25} />
    {artEl}
    {/* teen: one hard cel shadow over the whole creature (light from the top left), cut to its silhouette */}
  </svg>;
}
