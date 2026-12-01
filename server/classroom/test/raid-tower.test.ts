import {describe,it,expect} from 'vitest';
import {towerFloor,towerAction,towerView} from '../src/raid-tower';
import {makeRaid,type Raid} from '../src/raid';
import type {TowerState} from '@saitory/lesson-format';
const raid=makeRaid({id:'tower',schoolId:'s',classId:'c',courseId:'k',creatureId:'manticore',title:'Tower',opensAt:0,closesAt:999999,createdByUserId:'t',now:0,battleMode:'roguelike'},[{id:'q',prompt:'Two plus two?',options:['4','5'],correct:0,source:'teacher'}]) as Raid;
const initial=()=>towerFloor(1,0,()=>0.5);
const apply=(s:TowerState,b:Record<string,unknown>)=>{const next=towerAction(s,raid,{revision:s.revision,...b});if('error'in next)throw new Error(next.error);return next;};
const select=(s:TowerState,kind:string)=>apply(s,{action:'select',tile:s.tiles.findIndex(t=>t.kind===kind)});
describe('card tower',()=>{
 it('makes nine cards and rejects stale, invalid and locked actions without mutation',()=>{
  const s=initial(),before=structuredClone(s);expect(s.tiles).toHaveLength(9);
  expect(towerAction(s,raid,{revision:-1,action:'select',tile:0})).toEqual({error:'TOWER_STALE'});
  expect(towerAction(s,raid,{revision:0,action:'select',tile:1.2})).toEqual({error:'TOWER_BAD_TILE'});
  expect(towerAction(s,raid,{revision:0,action:'select',tile:s.tiles.findIndex(t=>t.kind==='stairs')})).toEqual({error:'TOWER_STAIRS_LOCKED'});
  expect(s).toEqual(before);
 });
 it('consumes loot once, charges for gear and keeps answers private',()=>{
  let s=initial();const coin=s.tiles.findIndex(t=>t.kind==='coins');s=select(s,'coins');expect(s.coins).toBe(2);
  expect(towerAction(s,raid,{revision:s.revision,action:'select',tile:coin})).toEqual({error:'TOWER_EMPTY'});
  s=select(s,'blade');expect(s).toMatchObject({coins:0,blade:1});s=select(s,'enemy');
  expect(towerView(s,raid).encounter?.question).toEqual({id:'q',prompt:'Two plus two?',options:['4','5']});
  expect(JSON.stringify(towerView(s,raid))).not.toContain('mac');
  expect(towerAction(s,raid,{revision:s.revision,action:'answer',qid:'q',answer:4})).toEqual({error:'BAD_ANSWER'});
  s=apply(s,{action:'answer',qid:'q',answer:0});expect(s.coins).toBe(1);
  expect(towerAction(s,raid,{revision:s.revision,action:'answer',qid:'q',answer:0})).toEqual({error:'TOWER_NO_QUESTION'});
 });
 it('ward absorbs one miss, potion heals, and a lost run can restart without reusing its revision',()=>{
  let s=select(select(initial(),'coins'),'ward');s=select(s,'enemy');s=apply(s,{action:'answer',qid:'q',answer:1});expect(s).toMatchObject({health:5,ward:0});
  s=select(s,'enemy');s=apply(s,{action:'answer',qid:'q',answer:1});expect(s.health).toBe(4);s=select(s,'potion');expect(s.health).toBe(5);
  for(let n=0;n<5;n++){s=select(s,'enemy');s=apply(s,{action:'answer',qid:'q',answer:1});}
  expect(s.health).toBe(0);const rev=s.revision;s=apply(s,{action:'restart'});expect(s).toMatchObject({health:5,floor:1,revision:rev+1,coins:0,blade:0});
 });
 it('clears three increasingly strong floors, preserves gear and unlocks only the summit',()=>{
  let s=select(select(initial(),'coins'),'blade');
  for(let floor=1;floor<=3;floor++){
   expect(s.floor).toBe(floor);
   while(s.tiles.some(t=>t.kind==='enemy')){s=select(s,'enemy');s=apply(s,{action:'answer',qid:'q',answer:0});}
   expect(s.complete).toBe(false);s=select(s,'stairs');expect(s.blade).toBe(1);
  }
  expect(s.complete).toBe(true);
  expect(towerAction(s,raid,{revision:s.revision,action:'restart'})).toEqual({error:'TOWER_COMPLETE'});
 });
});
