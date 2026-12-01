import { TowerBoard } from '../src/TowerBoard';
import { towerFloor, towerView } from '../../../server/classroom/src/raid-tower';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RaidArena } from '../src/RaidArena';
import { CardHand } from '../src/CardHand';
import { ArtStyleScope } from '../src/artStyle';
import { defaultTeamHero } from '../../../server/classroom/src/team-hero';
import { validateCrawlerLevel, DEFAULT_CRAWLER_LEVEL, crawlerMarker, crawlerStep, crawlerCanFight, CRAWLER_START } from '@saitory/lesson-format';
const look={body:'slim',hair:'short',color:'teal',outfit:'tunic'};
const props={creatureId:'manticore',phase:1 as const,won:false,party:[{handle:'a',name:'Аня',me:true,role:'guardian' as const,stamina:3,shield:false,joined:true,look},{handle:'b',name:'Роман',me:false,role:'sage' as const,stamina:2,shield:false,joined:true,look}],companions:[],effect:null,teacherNote:'Учитель может подать сигнал.',watching:'party' as const,teamHero:defaultTeamHero(),onEditTeamHero:()=>{}};
function render(mode:'jrpg'|'fighting'|'dungeon-crawler'|'card-battler') {return renderToStaticMarkup(<ArtStyleScope style="teen"><RaidArena {...props} mode={mode} crawler={{position:CRAWLER_START,canFight:false}} cardField={<button>Отразить атаку</button>}/></ArtStyleScope>);}
describe('four teacher-selected boss views',()=>{
 it('tower renders nine actionable cards, resources and floor progression without a shared hero',()=>{
  const tower=towerView(towerFloor(),{questions:[]} as any);
  const html=renderToStaticMarkup(<TowerBoard tower={tower} creatureId="manticore" disabled={false} onAction={()=>{}}/>);
  expect(html).toContain('Этаж 1 / 3');expect(html.match(/class="tower-card /g)).toHaveLength(9);
  expect(html).toContain('Осталось врагов: 3');expect(html).toContain('5/5 здоровья');expect(html).not.toContain('shared-hero');
 });
 it('validates custom dungeon boundaries, unique markers and reachable bosses',()=>{
  expect(validateCrawlerLevel(DEFAULT_CRAWLER_LEVEL)).toBe(true);
  const rows=['#######','#S#..B#','#.#...#','#.....#','#######'];
  expect(validateCrawlerLevel({rows,facing:1})).toBe(true);
  expect(crawlerMarker(rows,'S')).toEqual({x:1,y:1});
  expect(crawlerStep({x:1,y:1},{x:2,y:1},rows)).toBeUndefined();
  expect(validateCrawlerLevel({rows:['#####','#S#B#','#####','#...#','#####'],facing:0})).toBe(false);
  expect(validateCrawlerLevel({rows,facing:4})).toBe(false);
  expect(validateCrawlerLevel({rows:['.....',...rows.slice(1)],facing:0})).toBe(false);
 });
 it('JRPG puts every hero on the field without the shared hero',()=>{
  const html=render('jrpg');expect(html).toContain('Герои на поле боя');expect(html).toContain('Аня');expect(html).toContain('Роман');expect(html).not.toContain('data-testid="shared-hero"');
 });
 it('fighting puts the shared hero on the field',()=>{expect(render('fighting')).toContain('data-testid="shared-hero"');});
 it('crawler shows the map and bottom portraits without any shared figure',()=>{
  const html=render('dungeon-crawler');expect(html).toContain('Карта подземелья');expect(html).toContain('data-hero-portrait="true"');expect(html).not.toContain('data-testid="shared-hero"');expect(html).not.toContain('Герои на поле боя');
 });
 it('card battler has a card field and a boss, without a shared hero',()=>{
  const html=render('card-battler');expect(html).toContain('Карточное поле боя');expect(html).toContain('Отразить атаку');expect(html).toContain('data-creature');expect(html).not.toContain('data-testid="shared-hero"');
 });
 it('compact battlefield prioritizes the hand and preserves the basic action without a card',()=>{
  const html=renderToStaticMarkup(<CardHand battlefield raidId="test" hand={[]} basicAction="defense" onBasicAction={()=>{}} onResolved={()=>{}} disabled={false}/>);
  expect(html).not.toContain('mobile-4step-bar');expect(html).toContain('Действие роли: Защита');expect(html.indexOf('Личная рука')).toBeLessThan(html.indexOf('Действие роли: Защита'));
 });
 it('crawler rejects walls, diagonal moves, strings and teleports, and reaches the boss',()=>{
  expect(crawlerStep(CRAWLER_START,{x:0,y:3})).toBeUndefined();expect(crawlerStep(CRAWLER_START,{x:3,y:3})).toBeUndefined();expect(crawlerStep(CRAWLER_START,{x:2,y:2})).toBeUndefined();
  let position={...CRAWLER_START};for(const step of [{x:2,y:3},{x:3,y:3},{x:3,y:2},{x:3,y:1}])position=crawlerStep(position,step)!;
  expect(crawlerCanFight(position)).toBe(true);expect(crawlerStep(position,{x:4,y:1})).toBeUndefined();
 });
});
