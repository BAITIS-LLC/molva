import { CrawlerView } from './CrawlerView';
import { TowerBoard } from './TowerBoard';
import type { TowerView } from '@saitory/lesson-format';
import { ApprovedFigure } from "./ApprovedArt";
import { BossFigure } from "./BossFigure";
import { HeroFigure, HeroPortrait, type GearVisuals, type PortraitLook } from "./heroart";
import { Icon, type IconName } from "./icons";
import { useArtStyle } from "./artStyle";
import type { ReactNode } from 'react';
import { type BossBattleMode, type CrawlerPosition } from '@saitory/lesson-format';
import './boss-modes.css';
import './battle-scenery.css';

export type ArenaRole = "healer" | "guardian" | "scout" | "sage";
export type ArenaEffect = { id: number; kind: "attack" | "heavy" | "miss" | "shield" | "heal" | "scout" | "sage"; targetId?: string | null };
export type ArenaMate = {
  handle: string; name: string; me: boolean; role: ArenaRole | null; stamina: number; shield: boolean; joined: boolean;
  look?: PortraitLook; gear?: GearVisuals;
};

const ROLE_ICON: Record<ArenaRole, IconName> = { healer: "heart", guardian: "shield", scout: "eye", sage: "insight" };

function Effects({ effect, party, unified }: { effect: ArenaEffect | null; party: ArenaMate[]; unified: boolean }) {
  if (!effect) return null;
  const index = Math.max(0, party.findIndex((h) => h.handle === effect.targetId));
  const targetStyle = { left: unified ? "13%" : `${2 + index * 9}%` };
  const attack = effect.kind === "attack" || effect.kind === "heavy";
  return <div className={`effect-layer effect-${effect.kind}`} aria-hidden="true">
    {attack && <svg className="effect-svg" viewBox="0 0 1200 620" preserveAspectRatio="none">
      <path className="attack-trail" d="M245 454Q480 128 875 226" pathLength="1" />
      {[0, ...(effect.kind === "heavy" ? [1] : [])].map((n) => <g key={n} className={`attack-kite attack-kite-${n}`}>
        <path d="m0-15 13 15L0 15-13 0Z" fill={n ? "#FFC233" : "#FF5AAE"} stroke="#FFFBF4" strokeWidth="2" />
        <path d="M0 15q-12 20 5 28" fill="none" stroke="#FFFBF4" strokeWidth="2" />
        <animateMotion dur={`${0.32 + n * 0.06}s`} begin={`${n * 0.07}s`} fill="freeze" path="M245 454Q480 128 875 226" />
      </g>)}
      <g className="impact-scraps" transform="translate(875 226)">{[[-42,-30],[28,-42],[43,12],[-24,42],[8,52]].map(([x,y], i) => <path key={i} d="m0-7 6 7-6 7-6-7z" fill={i % 2 ? "#3EC6CF" : "#FFC233"} style={{ transform: `translate(${x}px, ${y}px)` }} />)}</g>
    </svg>}
    {effect.kind === "shield" && <div className="target-effect shield-effect" style={targetStyle}><svg viewBox="0 0 150 190"><path d="m75 5 65 90-65 90L10 95Z" /><path d="m75 27 46 68-46 68-46-68z" /></svg></div>}
    {effect.kind === "heal" && <div className="target-effect heal-effect" style={targetStyle}><Icon name="heart" size={64} /><span>+1</span></div>}
    {effect.kind === "scout" && <div className="target-effect scout-effect" style={targetStyle}><div className="folded-option"><Icon name="cross" size={24} /></div><Icon name="eye" size={38} /></div>}
    {effect.kind === "sage" && <div className="target-effect sage-effect" style={targetStyle}><Icon name="book" size={62} /><span>Подсказка к уроку</span></div>}
    {effect.kind === "miss" && <div className="miss-effect"><Icon name="cross" size={28} /><span>Не в этот раз</span></div>}
  </div>;
}

/** A calm, flat landscape in the hero art language: sky comes from the scene background,
 *  everything here takes its colours from CSS (day and night themes). */
/** Teen scene: sunlit ruins — stone arches in the distance, a broken pillar with a
 *  leaning tree and a banner on the left, a cracked stone floor. Ink outlines. */
function TeenLandscape() {
  // with "slice" only the middle of the 1200-wide picture shows on tall scenes (about x 270–930),
  // so the pillar, tree and ruins sit inside that band; the outer parts only add width on wide screens
  const ink = { stroke: "#1A1022", strokeWidth: 4, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  const arch = (x: number, w: number, h: number, base: number) => `M${x} ${base}V${base - h}H${x + w}V${base}H${x + w * 0.78}V${base - h * 0.45}Q${x + w / 2} ${base - h * 0.75} ${x + w * 0.22} ${base - h * 0.45}V${base}Z`;
  return <svg className="atlas-landscape scene-v2 scene-teen" viewBox="0 0 1200 620" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <circle className="teen-sun" cx="790" cy="145" r="58" />
    <path className="teen-distant-ridge" d="M0 340Q160 240 330 315T650 290T970 300T1200 260V480H0Z" />
    <g className="teen-cloud"><path d="M560 250q30-34 80-20q30-30 80-6q40-6 50 26z" /><path d="M760 170q24-26 64-14q24-22 60-2q30-2 36 22z" /><path d="M120 200q24-26 64-14q24-22 60-2q30-2 36 22z" /></g>
    <g className="teen-ruins-far">
      <path d={arch(330, 110, 210, 450)} /><path d={arch(450, 70, 140, 450)} />
      <path d={arch(760, 120, 200, 450)} /><path d={arch(880, 80, 250, 450)} />
      <path d={arch(60, 120, 220, 450)} /><path d={arch(1030, 120, 230, 450)} />
    </g>
    <path className="teen-ground" d="M0 444L1200 436V620H0Z" />
    <g className="teen-tiles" {...ink} strokeWidth={3} fill="none">
      <path d="M0 476L1200 468M0 520L1200 514M0 574L1200 568" />
      <path d="M380 444L330 620M520 442L500 620M660 440L670 620M800 438L840 620M940 437L1010 620M240 446L160 620M1080 436L1180 620" />
      <path d="M440 476L432 520M600 474L598 520M740 470L752 514M560 520L556 574M880 514L900 568" opacity={0.6} />
    </g>
    <g className="teen-tile-shade"><path d="M432 520L556 520L552 574L420 574Z" /><path d="M752 514L880 514L900 568L770 568Z" /></g>
    {/* broken pillar, leaning tree with a banner — inside the visible band on the left */}
    <g {...ink}>
      <path className="teen-stone" d="M270 210H330V446H270Z" />
      <path className="teen-stone" d="M322 250H362V446H322Z" />
      <path d="M270 280H362M270 350H362M270 410H362M300 210V280M342 350V410" fill="none" strokeWidth={3} />
      <path className="teen-bark" d="M250 30Q320 110 400 120Q450 122 500 96L506 110Q452 146 394 140Q312 132 236 52Z" />
      <path className="teen-banner" d="M418 128H448V246L433 228L418 246Z" />
      <path d="M424 148H442" stroke="#F6B53B" strokeWidth={4} />
    </g>
    <g className="teen-leaves">{[[262, 50], [320, 110], [380, 126], [470, 104], [300, 66], [430, 96], [510, 110], [350, 92]].map(([x, y], i) =>
      <path key={i} d={`M${x} ${y}q-14 18 0 40q14-22 0-40z`} transform={`rotate(${(i % 3 - 1) * 20} ${x} ${y})`} stroke="#1A1022" strokeWidth={2.4} />)}</g>
    <g className="teen-tuft">{[[300, 616], [900, 612], [620, 618], [80, 614], [1130, 610]].map(([x, y], i) => <path key={i} d={`M${x - 30} ${y}l10-34l10 24l8-40l10 36l10-26l8 40z`} />)}</g>
  </svg>;
}

/** The battle / story landscape in the current art style. */
export function Landscape() {
  return useArtStyle() === "teen" ? <TeenLandscape /> : <KidsLandscape />;
}
function KidsLandscape() {
  return <svg className="atlas-landscape scene-v2" viewBox="0 0 1200 620" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <circle className="scene-sun" cx="700" cy="112" r="46" />
    <g className="scene-cloud">
      <path d="M140 132q8-30 40-26q14-24 44-12q32-6 38 22q26 4 22 24H134q-14-2 6-8z" />
      <path d="M640 82q6-22 30-20q12-18 34-8q24-4 28 16q20 3 16 18H636q-10-1 4-6z" />
    </g>
    <path className="scene-hill-far" d="M0 410Q120 330 260 372T540 350T820 362T1080 330T1200 352V620H0Z" />
    <path className="scene-hill-near" d="M0 452Q150 398 330 434T700 420T1010 404T1200 430V620H0Z" />
    <path className="scene-ground" d="M0 488Q300 470 600 480T1200 474V620H0Z" />
    <path className="scene-grass" d="M0 488Q300 470 600 480T1200 474" />
    <path className="scene-path" d="M380 620Q470 540 600 512T860 482L900 486Q720 520 650 560T560 620Z" />
    <ellipse className="scene-spot" cx="300" cy="560" rx="150" ry="22" />
    <ellipse className="scene-spot" cx="880" cy="540" rx="190" ry="26" />
    {[[120, 520], [1100, 520], [470, 590], [760, 600], [1040, 590]].map(([x, y], i) => <g key={i} className="scene-tuft" transform={`translate(${x} ${y})`}><path d="M-10 0q4-14 8-2q3-16 6 0q4-12 8 2z" /></g>)}
    {[[60, 570], [1150, 560], [690, 548]].map(([x, y], i) => <ellipse key={i} className="scene-stone" cx={x} cy={y} rx="16" ry="9" />)}
  </svg>;
}

function BoardBackdrop({mode}:{mode:'roguelike'|'card-battler'}) {
 return <svg className={`battle-backdrop backdrop-${mode}`} viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <rect className="backdrop-base" width="1200" height="800"/>
  {mode==='roguelike'?<g className="backdrop-architecture" fill="none" strokeWidth="18">
   <path d="M90 800V180Q90 30 240 30H960Q1110 30 1110 180V800M155 800V200Q155 95 260 95H940Q1045 95 1045 200V800"/>
   <path d="M0 240H150M1050 240H1200M0 440H150M1050 440H1200M0 640H150M1050 640H1200"/>
  </g>:<><path className="backdrop-architecture" d="M0 0H1200V250Q900 180 600 250T0 250Z"/>
   <path className="backdrop-table" d="M110 330Q600 250 1090 330L1180 800H20Z"/>
   <path className="backdrop-rim" d="M110 330Q600 250 1090 330" fill="none" strokeWidth="8"/>
  </>}
 </svg>;
}

export function RaidArena({ creatureId, phase, won, party, companions, effect, teacherNote, watching, teamHero, onEditTeamHero, mode='fighting', crawler, onMove, movementDisabled=false, cardField, tower, onTowerAction }: {
  creatureId: string; phase: 1 | 2 | 3; won: boolean; party: ArenaMate[]; companions: { id: string; name: string; tag: string }[]; effect: ArenaEffect | null;
  teacherNote: string; watching: "party" | "boss"; teamHero: import("./teamBattle").TeamHeroAppearance; onEditTeamHero: () => void;
  tower?:TowerView|null; onTowerAction?:(body:Record<string,unknown>)=>void; mode?:BossBattleMode; crawler?:{level?:import("@saitory/lesson-format").CrawlerLevel;position:CrawlerPosition;canFight:boolean}|null; onMove?:(position:CrawlerPosition)=>void; movementDisabled?:boolean; cardField?:ReactNode;
}) {
  const attacking = effect?.kind === "attack" || effect?.kind === "heavy";
  return <div data-battle-mode={mode} className={`raid-arena arena-v2 ${attacking ? "party-attacking" : ""} ${won ? "is-won" : ""}`}>
    {mode==='roguelike'||mode==='card-battler'?<BoardBackdrop mode={mode}/>:<Landscape />}
    <details className={`teacher-eye-wrap teacher-chip watch-${watching}`}>
      <summary className="teacher-eye"><Icon name="eye" size={15} /><span>Учитель</span></summary>
      <div className="teacher-signals"><strong>Подсказка учителя</strong><span>{teacherNote} Подсказки к урокам и один оберег на рейд. Видно команде. Без камеры.</span></div>
    </details>
    {mode==='roguelike'&&tower ? <TowerBoard won={won} tower={tower} creatureId={creatureId} disabled={movementDisabled} onAction={onTowerAction??(()=>{})}/> : mode==='dungeon-crawler' && crawler ? <CrawlerView level={crawler.level} position={crawler.position} canFight={crawler.canFight} creatureId={creatureId} phase={phase} won={won} disabled={movementDisabled} onMove={onMove}/> : <div className="arena-stage">
      {mode==='fighting'&&<div className="arena-side hero-side" data-testid="shared-hero">
        <div className="arena-hero hero-idle"><TeamFigure look={teamHero.look} gear={teamHero.gear} label={teamHero.name} /></div>
      </div>}
      {mode==='jrpg'&&<div className="arena-jrpg-party" aria-label="Герои на поле боя">{party.map(hero=><figure key={hero.handle} className={hero.joined?'':'away'}><HeroFigure look={hero.look??{body:'slim',hair:'short',color:'teal',outfit:'tunic'}} gear={hero.gear} size={112} label={hero.name}/><figcaption>{hero.me?'Вы':hero.name}</figcaption></figure>)}{companions.map((hero,i)=><figure key={hero.id}><HeroFigure look={{body:'slim',hair:'short',color:'teal',outfit:'tunic',model:i%2?'mage':'scout'}} size={100} label={hero.name}/><figcaption>{hero.name}<small>ИИ-напарник</small></figcaption></figure>)}</div>}
      <div className="arena-side boss-side">
        <div className="arena-boss-art"><BossFigure creatureId={creatureId} phase={phase} defeated={won} size={mode==='card-battler'?130:340} facing="left" /></div>
      </div>
    </div>}
    {mode==='card-battler'&&<section className="arena-card-field" aria-label="Карточное поле боя">{cardField}</section>}
    <div className="arena-party-row" aria-label="Команда">
      {party.map((hero) => <div key={hero.handle} className={`arena-mate ${hero.me ? "is-me" : ""} ${hero.joined ? "" : "away"}`} title={hero.role ? `${hero.me ? "Вы" : hero.name} · ${hero.role}` : hero.name}>
        <span className="arena-mate-ava">{hero.look ? <HeroPortrait look={hero.look} size={40} role={hero.role} /> : <b>{(hero.me ? "Вы" : hero.name).slice(0, 1)}</b>}
          {hero.role && <i className={`arena-mate-role role-${hero.role}`}><Icon name={ROLE_ICON[hero.role]} size={11} /></i>}</span>
        <span className="arena-mate-txt"><b>{hero.me ? "Вы" : hero.name}</b>
          <span className="arena-hearts" aria-label={`Выносливость: ${hero.stamina}`}>{[0, 1, 2].map((n) => <i key={n} className={n < hero.stamina ? "full" : ""}><Icon name="heart" size={12} /></i>)}{hero.shield && <Icon name="shield" size={12} />}</span></span>
      </div>)}
      {companions.map((c) => <div key={c.id} className="arena-mate companion" title={c.tag}><span className="arena-mate-ava"><Icon name="star" size={16} /></span><span className="arena-mate-txt"><b>{c.name}</b><small>{c.tag}</small></span></div>)}
    </div>
    {mode==='fighting'&&<button type="button" className="arena-team-edit" onClick={onEditTeamHero} aria-label="Настроить общего героя" title="Настроить общего героя"><Icon name="star" size={15} /></button>}
    {mode!=='roguelike'&&mode!=='dungeon-crawler'&&mode!=='card-battler'&&<Effects key={effect?.id ?? "none"} effect={effect} party={party} unified={mode==='fighting'} />}
  </div>;
}

function TeamFigure({ look, gear, label }: { look: PortraitLook; gear: GearVisuals; label: string }) {
  return useArtStyle() === "teen" ? <ApprovedFigure model="robot" look={look} gear={gear} size={240} label={label} /> : <HeroFigure look={look} gear={gear} size={240} facing="right" label={label} />;
}
