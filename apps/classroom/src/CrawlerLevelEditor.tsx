import {useState} from 'react';
import {validateCrawlerLevel,type CrawlerLevel} from '@saitory/lesson-format';
import './crawler-view.css';
export function CrawlerLevelEditor({value,onChange}:{value:CrawlerLevel;onChange:(v:CrawlerLevel)=>void}){
 const [brush,setBrush]=useState('#');
 const paint=(x:number,y:number)=>{const rows=value.rows.map(row=>[...row]);if(brush==='S'||brush==='B')for(const row of rows)for(let i=0;i<row.length;i++)if(row[i]===brush)row[i]='.';rows[y]![x]=brush;onChange({...value,rows:rows.map(row=>row.join(''))});};
 return <fieldset className="crawler-editor"><legend>Уровень подземелья</legend><p>Нарисуйте стены и проходы. Разместите одну точку старта и одного стража. До стража должен вести доступный маршрут.</p>
 <label>Инструмент рисования <select value={brush} onChange={e=>setBrush(e.target.value)}><option value="#">Стена</option><option value=".">Проход</option><option value="S">Старт</option><option value="B">Страж</option></select></label>
 <label>Направление старта <select value={value.facing} onChange={e=>onChange({...value,facing:Number(e.target.value) as CrawlerLevel['facing']})}>{['Север','Восток','Юг','Запад'].map((label,i)=><option key={label} value={i}>{label}</option>)}</select></label>
 <div className="crawler-editor-grid" style={{gridTemplateColumns:`repeat(${value.rows[0]!.length},minmax(0,38px))`}}>{value.rows.flatMap((row,y)=>[...row].map((tile,x)=><button type="button" key={`${x}-${y}`} disabled={x===0||y===0||x===row.length-1||y===value.rows.length-1} className={tile==='#'?'wall':''} aria-label={`Column ${x+1}, row ${y+1}: ${tile==='#'?'wall':tile==='.'?'passage':tile==='S'?'start':'guardian'}`} onClick={()=>paint(x,y)}>{tile==='#'?'■':tile==='.'?'':tile}</button>))}</div>
 <label>Размер уровня (сбросит план) <select value={`${value.rows[0]!.length}x${value.rows.length}`} onChange={e=>{const [w,h]=e.target.value.split('x').map(Number);const rows=Array.from({length:h!},(_,y)=>Array.from({length:w!},(_,x)=>x===0||y===0||x===w!-1||y===h!-1?'#':x===1&&y===h!-2?'S':x===w!-2&&y===1?'B':'.').join(''));onChange({...value,rows});}}>{['7x5','9x7','11x9'].map(size=><option key={size}>{size}</option>)}</select></label>
 <p role="status">{validateCrawlerLevel(value)?'Ready: the guardian is reachable.':'Connect the start to the guardian before creating the battle.'}</p></fieldset>;
}
