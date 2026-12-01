/**
 * Teen (12+) creatures: the same ten families as the kids art, redrawn to look
 * dangerous — angular silhouettes, spikes, fangs and claws, glowing slit eyes,
 * dark bodies with toxic-neon accents. Menacing, not gory: no blood, no wounds.
 * Same canvas (320×240, ground at y≈222) and the same orientation as the kids
 * art (profile families look right; CreatureArt mirrors them in battle), and the
 * moth keeps the wing/body/eye class names its phase animations use.
 */
const I = "#1A1022";            // ink
// warm, saturated "comic" palette (art direction reference): magenta / coral / gold / cream
const VOID = "#B8285A";         // main body (deep magenta)
const VOID2 = "#E5643A";        // secondary (coral)
const BONE = "#FBE9D0";         // fur, fangs, claws, horns (cream)
const TOX = "#F6B53B";          // gold accents
const MAG = "#FF4F8B";          // hot pink
const EMB = "#F08A3A";          // ember
const GLOW = "#FFE14D";         // eye glow
const s = { stroke: I, strokeWidth: 5, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

/** Mirror an absolute M/L/Z path around x = 160 (draw one side, get both). */
const mx = (d: string) => d.replace(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g, (_m, x, y) => `${320 - Number(x)} ${y}`);

/** Glowing eye with a slit pupil. Grouped as creature-eyes so the battle gaze can turn them. */
function GlowEye({ x, y, r = 7, tilt = 0, color = GLOW }: { x: number; y: number; r?: number; tilt?: number; color?: string }) {
  return <g transform={`translate(${x} ${y}) rotate(${tilt})`}>
    <circle r={r * 1.7} fill={color} opacity={0.3} />
    <path d={`M${-r * 1.4} 0Q0 ${-r * 1.2} ${r * 1.4} 0Q0 ${r * 0.9} ${-r * 1.4} 0Z`} fill={color} stroke={I} strokeWidth={2.4} />
    <ellipse rx={r * 0.24} ry={r * 0.78} fill={I} />
  </g>;
}
function Eyes({ children }: { children: React.ReactNode }) { return <g className="creature-eyes">{children}</g>; }
/** A row of fangs pointing down (dir 1) or up (-1). */
function Fangs({ x0, x1, y, n, len = 12, dir = 1 }: { x0: number; x1: number; y: number; n: number; len?: number; dir?: 1 | -1 }) {
  const w = (x1 - x0) / n;
  return <g>{Array.from({ length: n }, (_, i) => <path key={i} d={`M${x0 + i * w} ${y}L${x0 + i * w + w / 2} ${y + dir * len * (i % 2 ? 0.7 : 1)}L${x0 + (i + 1) * w} ${y}Z`} fill={BONE} stroke={I} strokeWidth={2.2} strokeLinejoin="round" />)}</g>;
}
function Claws({ x, y, n = 3, dir = 1 }: { x: number; y: number; n?: number; dir?: 1 | -1 }) {
  return <g>{Array.from({ length: n }, (_, i) => <path key={i} d={`M${x + i * 8} ${y}Q${x + i * 8 + dir * 4} ${y + 4} ${x + i * 8 + dir * 2} ${y + 10}L${x + i * 8 + 5} ${y}Z`} fill={BONE} stroke={I} strokeWidth={2} strokeLinejoin="round" />)}</g>;
}
/** A thick leg/limb: ink underneath, colour on top. */
function Limb({ d, color = VOID2, w = 9 }: { d: string; color?: string; w?: number }) {
  return <g><path d={d} fill="none" stroke={I} strokeWidth={w + 6} strokeLinecap="round" strokeLinejoin="round" /><path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" /></g>;
}

function Moth({ phase }: { phase: 1 | 2 | 3 }) {
  // phase deepens the wing colour; shape and pattern stay
  const base = phase === 1 ? VOID : phase === 2 ? "#D8333F" : "#8E1F5E";
  const upper = "M146 112L104 40L40 14L6 40L10 92L30 104L18 130L56 136L60 156L140 150Z";
  const lower = "M140 150L70 162L30 196L48 214L84 206L104 226L132 204L150 168Z";
  const diamond = (cx: number, cy: number, w: number, h: number) => <g>
    <path d={`M${cx} ${cy - h}L${cx + w} ${cy}L${cx} ${cy + h}L${cx - w} ${cy}Z`} fill={TOX} stroke={I} strokeWidth={3.4} strokeLinejoin="round" />
    <path d={`M${cx} ${cy - h * 0.5}L${cx + w * 0.5} ${cy}L${cx} ${cy + h * 0.5}L${cx - w * 0.5} ${cy}Z`} fill={VOID2} stroke={I} strokeWidth={2.4} strokeLinejoin="round" />
  </g>;
  const feathers = (side: 1 | -1) => [0, 1, 2, 3].map((i) => {
    const x = 160 - side * (40 + i * 22), y = 196 + i * 4;
    return <path key={i} d={`M${x} ${y - 30}L${x - side * 14} ${y + 14}L${x + side * 6} ${y + 2}Z`} fill={i % 2 ? TOX : BONE} stroke={I} strokeWidth={2.6} strokeLinejoin="round" />;
  });
  // dust motes the moth sheds (vein-coloured sparks around the wings)
  const mote = phase === 1 ? TOX : phase === 2 ? EMB : MAG;
  return <g>
    {phase === 3 && <circle cx="160" cy="128" r="122" fill={MAG} opacity={0.12} />}
    {phase === 2 && <path d="M96 58L86 74L98 84L82 102M224 64L236 80L224 90L240 106" fill="none" stroke={EMB} strokeWidth={2.6} strokeLinecap="round" opacity={0.75} />}
    <g className="wing wing-left-upper"><path d={upper} fill={base} {...s} />
      <path d="M40 24L60 60L30 70Z" fill={MAG} stroke={I} strokeWidth={2.4} strokeLinejoin="round" />{diamond(78, 86, 26, 30)}
      <path d="M120 120L132 140M100 128L120 146" stroke={I} strokeWidth={3} strokeLinecap="round" /></g>
    <g className="wing wing-right-upper"><path d={mx(upper)} fill={base} {...s} />
      <path d={mx("M40 24L60 60L30 70Z")} fill={MAG} stroke={I} strokeWidth={2.4} strokeLinejoin="round" />{diamond(242, 86, 26, 30)}
      <path d={mx("M120 120L132 140M100 128L120 146")} stroke={I} strokeWidth={3} strokeLinecap="round" /></g>
    <g className="wing wing-left-lower"><path d={lower} fill={EMB} {...s} />{feathers(1)}<path d="M120 166L76 182" stroke={I} strokeWidth={2.6} /></g>
    <g className="wing wing-right-lower"><path d={mx(lower)} fill={EMB} {...s} />{feathers(-1)}<path d={mx("M120 166L76 182")} stroke={I} strokeWidth={2.6} /></g>
    {/* dust motes the moth sheds */}
    {[[20, 44], [302, 60], [16, 204], [306, 190], [160, 6]].map(([x, y], i) => <g key={i} opacity={0.7}>
      <path d={`M${x - 4} ${y}H${x + 4}M${x} ${y - 4}V${y + 4}`} stroke={mote} strokeWidth={2.2} strokeLinecap="round" />
    </g>)}
    <g className="moth-body">
      {/* short claw legs under the body */}
      {[-1, 1].map((sd) => [0, 1].map((k) => <g key={`${sd}${k}`}>
        <Limb d={`M${160 + sd * 8} ${176 + k * 12}L${160 + sd * (22 + k * 8)} ${200 + k * 6}`} color={BONE} w={5} />
        <path d={`M${160 + sd * (22 + k * 8)} ${200 + k * 6}l${sd * 7} 9l${-sd * 10} -1Z`} fill={BONE} stroke={I} strokeWidth={2} strokeLinejoin="round" />
      </g>))}
      <path d="M144 132L160 210L176 132Z" fill={base} {...s} />
      <path d="M150 156L160 168L170 156M152 176L160 188L168 176" fill="none" stroke={TOX} strokeWidth={3} strokeLinejoin="round" />
      {/* fluffy collar: a jagged cream ruff */}
      <path d={`M${Array.from({ length: 18 }, (_, n) => { const a = (n / 18) * Math.PI * 2 + 0.17; const r = n % 2 ? 26 : 42; return `${160 + Math.cos(a) * r} ${112 + Math.sin(a) * r * 0.9}`; }).join("L")}Z`} fill={BONE} {...s} />
      {/* feather antennae */}
      <path d="M152 86L132 30M168 86L188 30" stroke={I} strokeWidth={4} strokeLinecap="round" />
      <path d="M132 30L118 6L126 34L140 20Z" fill={TOX} stroke={I} strokeWidth={2.6} strokeLinejoin="round" />
      <path d="M188 30L202 6L194 34L180 20Z" fill={TOX} stroke={I} strokeWidth={2.6} strokeLinejoin="round" />
      {/* the face: angular, brows down */}
      <path d="M160 84L182 96L180 118L168 130H152L140 118L138 96Z" fill={base} {...s} />
      <path d="M144 100L156 106M176 100L164 106" stroke={I} strokeWidth={4.5} strokeLinecap="round" />
      <g className="moth-eyes"><Eyes><GlowEye x={150} y={110} r={5} tilt={22} /><GlowEye x={170} y={110} r={5} tilt={-22} /></Eyes></g>
      <path d="M152 122L156 130L160 122L164 130L168 122Z" fill={BONE} stroke={I} strokeWidth={2} strokeLinejoin="round" />
    </g>
  </g>;
}

function Spinner() {
  const legs = ["M124 104L84 60L46 92", "M120 118L70 100L30 140", "M122 132L74 150L44 200", "M130 144L100 180L84 216"];
  return <g>
    {legs.map((d, i) => <g key={i}><Limb d={d} /><Limb d={mx(d)} />
      <path d={`${d.split("L").pop()!.replace(/^/, "M")}l-4 8 8-2Z`} fill={BONE} stroke={I} strokeWidth={2} /></g>)}
    <ellipse cx="160" cy="138" rx="58" ry="48" fill={VOID} {...s} />
    <path d="M146 116H174L160 138L174 160H146L160 138Z" fill={MAG} stroke={I} strokeWidth={3} strokeLinejoin="round" />
    <path d="M118 112L108 98M202 112L212 98M120 168L108 178M200 168L212 178" stroke={I} strokeWidth={4} strokeLinecap="round" />
    <path d="M128 78Q160 54 192 78L186 100Q160 112 134 100Z" fill={VOID2} {...s} />
    <Eyes>
      <GlowEye x={148} y={80} r={6.3} tilt={18} color={MAG} /><GlowEye x={172} y={80} r={6.3} tilt={-18} color={MAG} />
      <GlowEye x={156} y={70} r={3.9} color={MAG} /><GlowEye x={164} y={70} r={3.9} color={MAG} />
    </Eyes>
    <path d="M146 98Q138 118 150 126L156 102ZM174 98Q182 118 170 126L164 102Z" fill={BONE} stroke={I} strokeWidth={2.6} strokeLinejoin="round" />
  </g>;
}

function Tortoise() {
  return <g>
    <path d="M40 160L18 150L30 168Z" fill={BONE} stroke={I} strokeWidth={2.4} />
    {[80, 130, 190, 236].map((x, i) => <g key={i}><path d={`M${x - 14} 160L${x - 18} 206H${x + 10}L${x + 12} 160Z`} fill={VOID2} {...s} /><Claws x={x - 18} y={204} /></g>)}
    <path d="M50 162Q58 78 150 70Q244 74 258 162Z" fill={VOID} {...s} />
    {[78, 108, 140, 172, 204, 232].map((x, i) => <path key={i} d={`M${x - 12} ${i === 0 || i === 5 ? 120 : 90}L${x} ${i === 0 || i === 5 ? 98 : 58}L${x + 12} ${i === 0 || i === 5 ? 118 : 86}Z`} fill={BONE} stroke={I} strokeWidth={3} strokeLinejoin="round" />)}
    <path d="M90 156L112 108L150 98L190 106L222 156M150 98V156" fill="none" stroke={TOX} strokeWidth={3} />
    <path d="M44 160H264L256 172H50Z" fill={VOID2} {...s} />
    <path d="M248 118L288 104L312 124L300 146L258 148Z" fill={VOID2} {...s} />
    <path d="M300 128L312 124L304 148Z" fill={BONE} stroke={I} strokeWidth={2.4} />
    <path d="M262 136L300 136L296 146L264 146Z" fill="#5A0F2A" stroke={I} strokeWidth={2.4} />
    <Fangs x0={266} x1={298} y={136} n={5} len={7} />
    <path d="M272 110L294 116" stroke={I} strokeWidth={4} strokeLinecap="round" />
    <Eyes><GlowEye x={286} y={120} r={7.0} tilt={-15} /></Eyes>
  </g>;
}

function Lion({ pale = false }: { pale?: boolean }) {
  const body = pale ? "#8C7FAF" : VOID;
  const mane = Array.from({ length: 18 }, (_, n) => { const a = (n / 18) * Math.PI * 2; const r = n % 2 ? 50 : 74; return `${160 + Math.cos(a) * r} ${98 + Math.sin(a) * r}`; }).join("L");
  return <g>
    <path d="M206 168Q262 160 268 110Q272 76 248 60" fill="none" stroke={I} strokeWidth={16} strokeLinecap="round" />
    <path d="M206 168Q262 160 268 110Q272 76 248 60" fill="none" stroke={VOID2} strokeWidth={9} strokeLinecap="round" strokeDasharray="12 5" />
    <path d="M248 60L238 34L262 50Z" fill={MAG} stroke={I} strokeWidth={3} strokeLinejoin="round" />
    <path d="M100 150L220 150L236 208H84Z" fill={body} {...s} />
    {[96, 136, 176, 214].map((x) => <g key={x}><path d={`M${x - 10} 180V210H${x + 14}V180Z`} fill={body} {...s} /><Claws x={x - 10} y={208} n={3} /></g>)}
    <path d={`M${mane}Z`} fill={pale ? "#B7AED0" : VOID2} {...s} />
    <path d="M128 78L160 62L192 78L198 110L178 138H142L122 110Z" fill={pale ? "#CFC8E6" : EMB} {...s} />
    <path d="M124 70L132 48L146 66ZM196 70L188 48L174 66Z" fill={BONE} stroke={I} strokeWidth={2.6} strokeLinejoin="round" />
    <path d="M136 86L154 94M184 86L166 94" stroke={I} strokeWidth={5} strokeLinecap="round" />
    <Eyes><GlowEye x={146} y={100} r={7.7} tilt={18} /><GlowEye x={174} y={100} r={7.7} tilt={-18} /></Eyes>
    <path d="M140 116H180L172 136H148Z" fill="#5A0F2A" stroke={I} strokeWidth={3} strokeLinejoin="round" />
    <Fangs x0={142} x1={178} y={116} n={6} len={9} />
    <Fangs x0={148} x1={172} y={136} n={4} len={7} dir={-1} />
  </g>;
}

function Bird() {
  return <g>
    <path d="M150 196L146 214M150 214l-8 6M150 214l2 8M150 214l8 6M186 190L184 214M184 214l-8 6M184 214l2 8M184 214l8 6" fill="none" stroke={I} strokeWidth={4} strokeLinecap="round" />
    <path d="M118 196L100 132L134 86L196 74L236 100L222 156L176 198Z" fill={VOID} {...s} />
    <path d="M128 112L62 64L74 96L36 96L72 120L44 138L84 140L64 160L128 158Z" fill={VOID2} {...s} />
    <path d="M196 64L242 56L266 76L240 100L198 98Z" fill={VOID} {...s} />
    <path d="M206 60L196 34L218 54L222 26L232 54L246 36L240 60" fill={VOID2} stroke={I} strokeWidth={3.4} strokeLinejoin="round" />
    <path d="M262 70L304 80Q300 96 284 98L264 90Z" fill={BONE} {...s} />
    <path d="M300 82Q306 92 296 98" fill="none" stroke={I} strokeWidth={3} />
    <path d="M226 66L248 72" stroke={I} strokeWidth={4} strokeLinecap="round" />
    <Eyes><GlowEye x={238} y={78} r={7.7} tilt={-12} color={MAG} /></Eyes>
    <path d="M140 140L176 150M146 160L180 166" stroke={TOX} strokeWidth={3} />
  </g>;
}

function Deer() {
  const antler = "M244 72L232 40L218 20M232 40L246 18M226 52L206 44M240 70L262 36L280 22M262 36L276 50M252 54L270 60";
  return <g>
    {[[96, 0], [126, 4], [180, 0], [204, 4]].map(([x, o]) => <Limb key={x} d={`M${x} 160L${x - 4 + o} 206L${x - 2 + o} 216`} color={VOID2} w={7} />)}
    <path d="M70 140L196 126L218 166L84 176Z" fill={VOID} {...s} />
    <path d="M70 140L52 128L60 150Z" fill={BONE} stroke={I} strokeWidth={2.4} />
    <path d="M196 132L212 90L242 66L266 80L254 100L224 140Z" fill={VOID2} {...s} />
    <path d={antler} fill="none" stroke={I} strokeWidth={8} strokeLinecap="round" />
    <path d={antler} fill="none" stroke={BONE} strokeWidth={4} strokeLinecap="round" />
    <path d="M236 70L266 80L254 100L238 92Z" fill={BONE} stroke={I} strokeWidth={3} strokeLinejoin="round" />
    <Eyes><GlowEye x={248} y={82} r={6.3} tilt={-10} color={TOX} /></Eyes>
    <path d="M100 146L120 160M140 140L156 158M170 136L184 152" stroke={TOX} strokeWidth={2.6} strokeLinecap="round" />
  </g>;
}

function Mouse() {
  return <g>
    <path d="M70 186Q20 188 24 146Q28 112 60 120" fill="none" stroke={I} strokeWidth={10} strokeLinecap="round" />
    <path d="M70 186Q20 188 24 146Q28 112 60 120" fill="none" stroke={VOID2} strokeWidth={5} strokeLinecap="round" />
    {[[30, 160], [26, 140], [40, 122]].map(([x, y], i) => <path key={i} d={`M${x} ${y}l-10 -4 6 10Z`} fill={BONE} stroke={I} strokeWidth={2} />)}
    <path d="M66 196Q52 122 134 102Q206 92 236 138L250 168L232 200Z" fill={VOID} {...s} />
    {[[96, 98], [124, 86], [152, 84], [180, 90]].map(([x, y], i) => <path key={i} d={`M${x - 10} ${y + 16}L${x} ${y - 4}L${x + 10} ${y + 16}Z`} fill={VOID2} stroke={I} strokeWidth={3} strokeLinejoin="round" />)}
    <path d="M222 118L300 140L252 170Z" fill={VOID2} {...s} />
    <path d="M226 114L222 82L246 106Z" fill={VOID2} {...s} />
    <path d="M276 152L284 162L288 150ZM266 156L272 166L276 154Z" fill={BONE} stroke={I} strokeWidth={2} strokeLinejoin="round" />
    <path d="M238 124L258 130" stroke={I} strokeWidth={4} strokeLinecap="round" />
    <path d="M196 120L212 146" stroke={MAG} strokeWidth={3} strokeLinecap="round" />
    <Eyes><GlowEye x={252} y={136} r={7.0} tilt={-15} color={MAG} /></Eyes>
    <Claws x={96} y={198} /><Claws x={196} y={198} />
  </g>;
}

function Ant() {
  const legs = ["M150 150L120 190L104 214", "M168 152L170 196L160 218", "M184 148L214 190L232 212"];
  return <g>
    {legs.map((d) => <Limb key={d} d={d} w={6} />)}
    <ellipse cx="96" cy="146" rx="50" ry="34" fill={VOID} {...s} />
    <path d="M66 130L126 130M60 148L132 148M68 166L124 166" stroke={TOX} strokeWidth={3} />
    {[[70, 114], [96, 110], [122, 116]].map(([x, y], i) => <path key={i} d={`M${x - 8} ${y + 4}L${x} ${y - 14}L${x + 8} ${y + 4}Z`} fill={BONE} stroke={I} strokeWidth={2.6} strokeLinejoin="round" />)}
    <ellipse cx="166" cy="138" rx="24" ry="18" fill={VOID2} {...s} />
    <path d="M206 110L246 104L262 124L246 146L210 146L196 126Z" fill={VOID} {...s} />
    <path d="M222 104L212 64L200 56M236 104L250 66L262 60" fill="none" stroke={I} strokeWidth={4} strokeLinecap="round" />
    <path d="M250 132L296 118L282 134L300 150L252 146Z" fill={BONE} {...s} />
    <path d="M226 116L246 120" stroke={I} strokeWidth={4} strokeLinecap="round" />
    <Eyes><GlowEye x={236} y={126} r={7.0} tilt={-12} color={TOX} /></Eyes>
  </g>;
}

function Tree() {
  const crown = Array.from({ length: 16 }, (_, n) => { const a = (n / 16) * Math.PI * 2; const r = n % 2 ? 62 : 96; return `${160 + Math.cos(a) * r * 1.35} ${74 + Math.sin(a) * r * 0.62}`; }).join("L");
  return <g>
    <path d={`M${crown}Z`} fill={VOID2} {...s} />
    {[[96, 66], [224, 60], [160, 30], [120, 96], [204, 94], [70, 84], [250, 82]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="6" fill={TOX} stroke={I} strokeWidth={2.4} />)}
    <path d="M128 214L136 150L106 108L140 120L152 82L170 120L210 100L186 150L196 214Z" fill={VOID} {...s} />
    <path d="M136 120L96 96L74 104M96 96L88 78M190 118L230 92L250 98M230 92L238 74" fill="none" stroke={I} strokeWidth={9} strokeLinecap="round" />
    <path d="M136 120L96 96L74 104M96 96L88 78M190 118L230 92L250 98M230 92L238 74" fill="none" stroke={VOID} strokeWidth={4} strokeLinecap="round" />
    <path d="M128 214L104 222M196 214L222 222M150 214L146 224M176 214L180 224" stroke={I} strokeWidth={5} strokeLinecap="round" />
    <path d="M140 128L156 134M184 128L168 134" stroke={I} strokeWidth={4} strokeLinecap="round" />
    <Eyes><GlowEye x={150} y={142} r={7.7} tilt={15} /><GlowEye x={174} y={142} r={7.7} tilt={-15} /></Eyes>
    <path d="M140 162L148 154L156 166L164 154L172 166L180 156L186 172L140 172Z" fill={GLOW} stroke={I} strokeWidth={3} strokeLinejoin="round" />
  </g>;
}

function Ghost() {
  return <g>
    <path d="M160 26Q224 34 228 108L244 200L218 186L206 214L186 192L166 220L150 192L128 214L114 186L80 200L94 108Q98 34 160 26Z" fill="#D9D2F2" {...s} />
    <path d="M160 26Q224 34 228 108L244 200L218 186L206 214L186 192L166 220L150 192L128 214L114 186L80 200L94 108" fill="none" stroke={VOID2} strokeWidth={2} opacity={0.5} />
    <path d="M124 56Q160 30 196 56Q208 96 196 128Q160 146 124 128Q112 96 124 56Z" fill={I} />
    <Eyes><GlowEye x={146} y={88} r={8.4} tilt={20} color={TOX} /><GlowEye x={174} y={88} r={8.4} tilt={-20} color={TOX} /></Eyes>
    <path d="M140 114L148 108L154 118L160 108L166 118L172 108L180 114L172 124H148Z" fill={TOX} opacity={0.85} />
    <path d="M92 132L60 120L48 132M60 120L56 104M228 132L260 120L272 132M260 120L264 104" fill="none" stroke={I} strokeWidth={8} strokeLinecap="round" />
    <path d="M92 132L60 120L48 132M60 120L56 104M228 132L260 120L272 132M260 120L264 104" fill="none" stroke={BONE} strokeWidth={4} strokeLinecap="round" />
  </g>;
}

export type TeenFamily = "moth" | "spinner" | "tortoise" | "lion" | "bird" | "deer" | "mouse" | "ant" | "tree" | "ghost";
export function TeenCreature({ family, phase, won }: { family: TeenFamily; phase: 1 | 2 | 3; won: boolean }) {
  switch (family) {
    case "moth": return <Moth phase={phase} />;
    case "spinner": return <Spinner />;
    case "tortoise": return <Tortoise />;
    case "lion": return <Lion pale={won} />;
    case "bird": return <Bird />;
    case "deer": return <Deer />;
    case "mouse": return <Mouse />;
    case "ant": return <Ant />;
    case "tree": return <Tree />;
    default: return <Ghost />;
  }
}
