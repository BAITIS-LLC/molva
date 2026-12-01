import { useEffect, useRef } from 'react';
import type { TowerView, TowerTileKind } from '@saitory/lesson-format';
import { BossFigure } from './BossFigure';
import { ApprovedItem } from './ApprovedArt';
import { Icon, type IconName } from './icons';
import './tower.css';
const tileInfo:Record<TowerTileKind,{name:string;hint:string;icon:IconName}>={
 enemy:{name:'Страж',hint:'Ответьте, чтобы нанести удар',icon:'swords'},coins:{name:'Сокровище',hint:'+2 монеты',icon:'gem'},
 potion:{name:'Зелье',hint:'+2 к здоровью',icon:'potion'},blade:{name:'Клинок',hint:'2 монеты · +1 к урону',icon:'swords'},
 ward:{name:'Оберег',hint:'2 монеты · блокирует удар',icon:'shield'},stairs:{name:'Лестница',hint:'На следующий этаж',icon:'door'},empty:{name:'Очищено',hint:'',icon:'tick'},
};
export function TowerBoard({tower,creatureId,disabled,onAction,won=false}:{tower:TowerView;creatureId:string;disabled:boolean;won?:boolean;onAction:(body:Record<string,unknown>)=>void}){
 const questionRef=useRef<HTMLElement>(null);
 useEffect(()=>{if(tower.encounter)questionRef.current?.focus();},[tower.encounter?.question.id,tower.encounter?.tile]);
 const send=(body:Record<string,unknown>)=>onAction({...body,revision:tower.revision});
 const enemies=tower.tiles.filter(t=>t.kind==='enemy').length;
 return <section className="tower-board" aria-label="Карточная башня">
  <header className="tower-heading"><div><small>КАРТОЧНАЯ БАШНЯ</small><h2>{won?'Башня пройдена':tower.complete?'Вершина':`Этаж ${tower.floor} / 3`}</h2></div><ol aria-label="Этажи башни">{[1,2,3].map(f=><li key={f} aria-current={!tower.complete&&f===tower.floor?'step':undefined} className={f<tower.floor||tower.complete?'done':''}>{f<tower.floor||tower.complete?<Icon name="tick"/>:f}</li>)}<li aria-label="Босс на вершине" className={tower.complete?'done':''}><Icon name="crown"/></li></ol></header>
  <div className="tower-stats" aria-label="Ресурсы прохождения"><span><Icon name="heart"/> {tower.health}/5 здоровья</span><span><Icon name="gem"/> {tower.coins} монет</span><span><Icon name="swords"/> {1+tower.blade} ед. урона</span><span><Icon name="shield"/> {tower.ward} оберегов</span></div>
  <p className="tower-message" role="status">{tower.message}</p>
  {tower.health===0?<div className="tower-rest"><Icon name="potion" size={64}/><h3>Отдохните и попробуйте снова</h3><p>Вас ждёт новая башня. Достижения курса сохранятся.</p><button disabled={disabled} onClick={()=>send({action:'restart'})}>Начать новое восхождение</button></div>:tower.complete?<div className="tower-summit"><BossFigure creatureId={creatureId} phase={3} defeated={won} size={220}/><h3>{won?'Башня покорена':'Страж башни ждёт вас'}</h3><p>{won?'Команда прошла башню и победила стража.':'Используйте боевые команды, чтобы победить в последнем сражении.'}</p></div>:<>
    <div className="tower-grid" role="group" aria-label={`Карточки этажа ${tower.floor}`}>{tower.tiles.map((tile,index)=>{
    const info=tileInfo[tile.kind];
    const locked=tile.kind==='stairs'&&enemies>0;
    const unavailable=tile.kind==='empty'||locked||((tile.kind==='blade'||tile.kind==='ward')&&tower.coins<2)||(tile.kind==='potion'&&tower.health===5);
     const hint=locked?`Осталось врагов: ${enemies}`:tile.kind==='stairs'&&tower.floor===3?'Поднимитесь на вершину':info.hint;
    const item=tile.kind==='blade'?'sword':tile.kind==='ward'?'shield':tile.kind==='potion'?'potion':null;
     return <button key={`${tower.floor}-${index}`} type="button" className={`tower-card tile-${tile.kind}`} disabled={disabled||!!tower.encounter||unavailable} onClick={()=>send({action:'select',tile:index})} aria-label={`${info.name}, ${tile.kind==='enemy'?`${tile.hp} ед. здоровья, `:''}${hint}`}><span className="tower-card-top"><b>{info.name}</b>{tile.kind==='enemy'&&<span>{tile.hp} <Icon name="heart" size={12}/></span>}</span><span className="tower-card-art" aria-hidden="true">{tile.kind==='enemy'?<BossFigure creatureId={creatureId} phase={tower.floor as 1|2|3} size={90}/>:item?<ApprovedItem item={item} size={92}/>:<Icon name={locked?'lock':info.icon} size={52}/>}</span><small>{hint||' '}</small></button>;
   })}</div>
   {tower.encounter&&<section ref={questionRef} tabIndex={-1} className="tower-question" aria-label="Испытание стража"><small>ИСПЫТАНИЕ СТРАЖА · {1+tower.blade} ЕД. УРОНА</small><h3>{tower.encounter.question.prompt}</h3><div>{tower.encounter.question.options.map((option,answer)=><button key={answer} disabled={disabled} onClick={()=>send({action:'answer',qid:tower.encounter!.question.id,answer})}>{option}</button>)}</div><p>Правильный ответ наносит удар. Ошибка отнимает единицу здоровья, если её не блокирует оберег.</p></section>}
  </>}
 </section>;
}
