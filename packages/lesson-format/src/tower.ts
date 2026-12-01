export type TowerTileKind = 'enemy' | 'coins' | 'potion' | 'blade' | 'ward' | 'stairs' | 'empty';
export interface TowerTile { kind:TowerTileKind; hp:number }
export interface TowerState {
  floor:number; revision:number; health:number; coins:number; blade:number; ward:number;
  tiles:TowerTile[]; encounter:{tile:number;qid:string}|null; complete:boolean; message:string;
}
export interface TowerView extends Omit<TowerState,'encounter'> {
  encounter:{tile:number;question:{id:string;prompt:string;options:string[]}}|null;
}
