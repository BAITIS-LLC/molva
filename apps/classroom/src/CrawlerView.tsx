import {useState} from 'react';
import {crawlerStep,DEFAULT_CRAWLER_LEVEL,type CrawlerLevel,type CrawlerPosition} from '@saitory/lesson-format';
import {BossFigure} from './BossFigure';
import './crawler-view.css';
const directions=[[0,-1],[1,0],[0,1],[-1,0]] as const;
export function CrawlerView({position,canFight,level=DEFAULT_CRAWLER_LEVEL,creatureId,phase,won,disabled,onMove}:{position:CrawlerPosition;canFight:boolean;level?:CrawlerLevel;creatureId:string;phase:1|2|3;won:boolean;disabled:boolean;onMove?:(p:CrawlerPosition)=>void}){
 const [facing,setFacing]=useState(level.facing);
 const forward=directions[facing]!,right=directions[(facing+1)%4]!;
 const tile=(depth:number,side=0)=>level.rows[position.y+forward[1]*depth+right[1]*side]?.[position.x+forward[0]*depth+right[0]*side]??'#';
 const target={x:position.x+forward[0],y:position.y+forward[1]};
 const frames=[[0,0,800,440],[150,82,650,358],[245,134,555,306],[300,165,500,275]];
 const wall=frames.slice(1).findIndex((_,i)=>tile(i+1)==='#'||tile(i+1)==='B');
 const depth=wall<0?3:wall+1;
 return <section className="crawler-view" aria-label="Подземелье от первого лица">
  <div className="crawler-scene"><svg viewBox="0 0 800 440" role="img" aria-label={`Corridor facing ${['north','east','south','west'][facing]}`}>
   <defs><pattern id="crawler-stone" width="100" height="64" patternUnits="userSpaceOnUse"><rect width="100" height="64" fill="#897486"/><path d="M0 0H100M0 32H100M50 0V32M0 32V64M100 32V64" fill="none" stroke="#514358" strokeWidth="3"/><path d="M4 5H46M54 5H96M4 37H96" stroke="#b59ca5" strokeWidth="2"/></pattern></defs>
   <rect width="800" height="440" fill="#211c35"/><path d="M0 440 400 220 800 440" fill="#736178"/><path d="M0 0 400 220 800 0" fill="#3a304c"/>
   {frames.slice(0,depth).map((a,i)=>{const b=frames[i+1]!;return <g key={i} stroke="#211c35" strokeWidth="3"><path d={`M${a[0]} ${a[1]} L${b[0]} ${b[1]} V${b[3]} L${a[0]} ${a[3]}Z`} fill={tile(i,-1)==='#'?['#b59ca5','#998393','#786a80'][i]:'#30273e'}/><path d={`M${a[2]} ${a[1]} L${b[2]} ${b[1]} V${b[3]} L${a[2]} ${a[3]}Z`} fill={tile(i,1)==='#'?['#a88d9c','#8b758c','#6a5975'][i]:'#30273e'}/><path d={`M${b[0]} ${b[3]}H${b[2]}`} fill="none"/></g>;})}
   {tile(depth)==='#'&&<rect x={frames[depth]![0]} y={frames[depth]![1]} width={frames[depth]![2]!-frames[depth]![0]!} height={frames[depth]![3]!-frames[depth]![1]!} fill="url(#crawler-stone)" stroke="#211c35" strokeWidth="4"/>}
  </svg>
  {tile(depth)==='B'&&<div className="crawler-first-person-boss" style={{width:`${34/depth}%`}}><BossFigure creatureId={creatureId} phase={phase} defeated={won} size={260}/></div>}
  <span className="crawler-compass">{['СЕВЕР','ВОСТОК','ЮГ','ЗАПАД'][facing]}</span></div>
  <p role="status">{won?'Подземелье пройдено':canFight?'Босс рядом. Встретьтесь со стражем и выберите действие.':'Найдите стража. Поворачивайте, чтобы исследовать боковые проходы.'}</p>
  <div className="crawler-controls"><button disabled={disabled||won} onClick={()=>setFacing(((facing+3)%4) as 0|1|2|3)}>Повернуть налево</button><button disabled={disabled||won||!crawlerStep(position,target,level.rows)} onClick={()=>onMove?.(target)}>Идти вперёд</button><button disabled={disabled||won} onClick={()=>setFacing(((facing+1)%4) as 0|1|2|3)}>Повернуть направо</button></div>
  <details><summary>Карта подземелья</summary><div className="crawler-minimap" style={{gridTemplateColumns:`repeat(${level.rows[0]!.length},18px)`}}>{level.rows.flatMap((row,y)=>[...row].map((t,x)=><span key={`${x}-${y}`} className={t==='#'?'wall':''}>{x===position.x&&y===position.y?'●':t==='B'?'Б':t==='S'?'С':''}</span>))}</div></details>
 </section>;
}
