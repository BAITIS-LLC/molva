import type { TowerState, TowerTileKind, TowerView } from '@saitory/lesson-format';
import { isCorrect, type Raid } from './raid';

export function towerFloor(floor=1, revision=0, random=Math.random):TowerState {
  const kinds:TowerTileKind[]=['enemy','enemy','enemy','coins','potion','blade','ward','stairs','empty'];
  for(let i=kinds.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[kinds[i],kinds[j]]=[kinds[j]!,kinds[i]!];}
  return {floor,revision,health:5,coins:0,blade:0,ward:0,tiles:kinds.map(kind=>({kind,hp:kind==='enemy'?floor:0})),encounter:null,complete:false,message:'Победите врагов, чтобы открыть лестницу.'};
}
export function towerView(state:TowerState, raid:Raid):TowerView {
  const {encounter,...publicState}=state;
  const q=encounter&&raid.questions.find(q=>q.id===encounter.qid);
  return {...publicState,encounter:encounter&&q?{tile:encounter.tile,question:{id:q.id,prompt:q.prompt,options:q.options}}:null};
}
export function towerAction(current:TowerState, raid:Raid, body:Record<string,unknown>):TowerState|{error:string} {
  if(body.revision!==current.revision)return {error:'TOWER_STALE'};
  if(current.complete)return {error:'TOWER_COMPLETE'};
  if(body.action==='restart')return current.health===0?towerFloor(1,current.revision+1):{error:'TOWER_STILL_ACTIVE'};
  if(current.health===0)return {error:'TOWER_REST'};
  const state=structuredClone(current);
  const pickQuestion=()=>raid.questions[Math.floor(Math.random()*raid.questions.length)]!;
  if(body.action==='answer'){
    const encounter=state.encounter;
    if(!encounter||body.qid!==encounter.qid)return {error:'TOWER_NO_QUESTION'};
    const question=raid.questions.find(q=>q.id===encounter.qid)!;
    if(typeof body.answer!=='number'||!Number.isInteger(body.answer)||body.answer<0||body.answer>=question.options.length)return {error:'BAD_ANSWER'};
    const tile=state.tiles[encounter.tile]!;
    if(isCorrect(raid.id,question,body.answer)){
       tile.hp=Math.max(0,tile.hp-1-state.blade);state.message='Верно! Команда наносит удар.';
       if(tile.hp===0){tile.kind='empty';state.coins++;state.message='Враг побеждён. +1 монета.';}
    }else{
       if(state.ward){state.ward--;state.message='Оберег поглотил удар. Попробуйте ответить на следующий вопрос.';}
       else {state.health--;state.message=state.health?'Ошибка. −1 к здоровью. Попробуйте ответить на следующий вопрос.':'Команде нужно отдохнуть. Начните новое восхождение — достижения курса сохранятся.';}
    }
    state.encounter=null;
  }else if(body.action==='select'){
    if(state.encounter)return {error:'TOWER_ANSWER_FIRST'};
    if(typeof body.tile!=='number'||!Number.isInteger(body.tile)||body.tile<0||body.tile>8)return {error:'TOWER_BAD_TILE'};
    const tile=state.tiles[body.tile]!;
    if(tile.kind==='empty')return {error:'TOWER_EMPTY'};
    if(tile.kind==='enemy')state.encounter={tile:body.tile,qid:pickQuestion().id};
    else if(tile.kind==='stairs'){
      if(state.tiles.some(t=>t.kind==='enemy'))return {error:'TOWER_STAIRS_LOCKED'};
       if(state.floor===3){state.complete=true;state.message='Вы достигли вершины. Сразитесь с боссом башни.';}
       else return {...towerFloor(state.floor+1,state.revision+1),health:Math.min(5,state.health+1),coins:state.coins,blade:state.blade,ward:state.ward,message:'Новый этаж. Команда отдохнула, но враги стали сильнее.'};
    }else{
      if((tile.kind==='blade'||tile.kind==='ward')&&state.coins<2)return {error:'TOWER_NEED_COINS'};
       if(tile.kind==='coins'){state.coins+=2;state.message='Найдено 2 монеты.';}
       if(tile.kind==='potion'){if(state.health===5)return {error:'TOWER_HEALTH_FULL'};state.health=Math.min(5,state.health+2);state.message='Здоровье восстановлено.';}
       if(tile.kind==='blade'){state.coins-=2;state.blade++;state.message='Клинок улучшен. Правильные ответы наносят на 1 ед. урона больше.';}
       if(tile.kind==='ward'){state.coins-=2;state.ward++;state.message='Оберег надет. Следующая ошибка не отнимет здоровье.';}
      tile.kind='empty';
    }
  }else return {error:'TOWER_BAD_ACTION'};
  state.revision++;
  return state;
}
