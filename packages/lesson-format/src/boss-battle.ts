export const BOSS_BATTLE_MODES = [
  { id: 'jrpg', label: 'JRPG', description: 'Каждый герой сражается на поле.' },
  { id: 'fighting', label: 'Командный бой', description: 'Против босса выступает общий герой команды.' },
  { id: 'dungeon-crawler', label: 'Подземелье от первого лица', description: 'Исследуйте подземелье от первого лица. Портреты героев остаются внизу; общего героя нет.' },
  { id: 'card-battler', label: 'Карточное сражение', description: 'Играйте на поле карточек и отвечайте на карточки босса.' },
  { id: 'roguelike', label: 'Башня-рогалик', description: 'Исследуйте этажи-карточки, собирайте снаряжение и поднимайтесь к боссу башни.' },
] as const;
export type BossBattleMode = typeof BOSS_BATTLE_MODES[number]['id'];
export const isBossBattleMode = (value: unknown): value is BossBattleMode => BOSS_BATTLE_MODES.some(mode => mode.id === value);
export type CrawlerPosition = { x:number; y:number };
export const CRAWLER_MAP = ['#######', '#...B.#', '#.#.#.#', '#S....#', '#######'] as const;
export const CRAWLER_START: CrawlerPosition = { x:1, y:3 };
export const CRAWLER_BOSS: CrawlerPosition = { x:4, y:1 };
export function crawlerCanFight(position: CrawlerPosition, rows:readonly string[]=CRAWLER_MAP): boolean {
  return Math.abs(position.x-crawlerMarker(rows,'B').x)+Math.abs(position.y-crawlerMarker(rows,'B').y)===1;
}
export function crawlerStep(from: CrawlerPosition, to: CrawlerPosition, rows:readonly string[]=CRAWLER_MAP): CrawlerPosition | undefined {
  if(!Number.isInteger(to.x)||!Number.isInteger(to.y)||Math.abs(from.x-to.x)+Math.abs(from.y-to.y)!==1)return;
  const tile=rows[to.y]?.[to.x];
  if(tile==='.'||tile==='S')return {x:to.x,y:to.y};
}

export interface CrawlerLevel { rows:string[]; facing:0|1|2|3 }
export const DEFAULT_CRAWLER_LEVEL:CrawlerLevel={rows:[...CRAWLER_MAP],facing:0};
export function crawlerMarker(rows:readonly string[],marker:string):CrawlerPosition {
  const y=rows.findIndex(row=>row.includes(marker));return {x:rows[y]?.indexOf(marker)??-1,y};
}
export function validateCrawlerLevel(value:unknown):value is CrawlerLevel {
  if(!value||typeof value!=='object')return false;
  const {rows,facing}=value as CrawlerLevel;
  if(!Number.isInteger(facing)||facing<0||facing>3||!Array.isArray(rows)||rows.length<5||rows.length>15)return false;
  const width=typeof rows[0]==='string'?rows[0].length:0;
  if(width<5||width>15||rows.some(row=>typeof row!=='string'||row.length!==width||!/^[#.SB]+$/.test(row)))return false;
  if(rows[0]!== '#'.repeat(width)||rows[rows.length-1]!=='#'.repeat(width)||rows.some(row=>row[0]!=='#'||row[row.length-1]!=='#'))return false;
  const text=rows.join('');if(text.split('S').length!==2||text.split('B').length!==2)return false;
  const start=crawlerMarker(rows,'S'),queue=[start],seen=new Set([`${start.x},${start.y}`]);
  for(let i=0;i<queue.length;i++){const p=queue[i]!;for(const [dx,dy] of [[0,1],[1,0],[-1,0],[0,-1]]){const x=p.x+dx!,y=p.y+dy!,key=`${x},${y}`;if(rows[y]?.[x]&&rows[y]![x]!=='#'&&!seen.has(key)){seen.add(key);queue.push({x,y});}}}
  const boss=crawlerMarker(rows,'B');return seen.has(`${boss.x},${boss.y}`);
}
