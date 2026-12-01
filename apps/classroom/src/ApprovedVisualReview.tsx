import { useState } from "react";
import { ArtStyleScope, type ArtStyle } from "./artStyle";
import { ApprovedFigure, ApprovedItem } from "./ApprovedArt";
import { HeroFigure, HeroPortrait, GearIcon } from "./heroart";
import { BossFigure } from "./BossFigure";
export function ApprovedVisualReview() {
 const [style,setStyle] = useState<ArtStyle>('teen');
 const look = {body:'slim',hair:'short',color:'teal',outfit:'tunic'};
 return <section><h1>Персонажи и предметы</h1><p>Набор для подростков. Детское оформление сохраняет прежние рисунки.</p><div role="group" aria-label="Возрастной стиль">{(['teen','kids'] as const).map(s=><button key={s} aria-pressed={style===s} onClick={()=>setStyle(s)}>{s==='teen'?'Подростковый':'Детский'}</button>)}</div>
 <ArtStyleScope style={style}><div style={{display:'flex',flexWrap:'wrap',alignItems:'end',gap:20,marginTop:24}}>
 {(['scout','mage'] as const).map(model=><figure key={model} style={{margin:0}}><HeroFigure look={{...look,model}} size={280} label={model==='scout'?'Разведчик':'Волшебница'} /><figcaption>{model==='scout'?'Разведчик':'Волшебница'} · <HeroPortrait look={{...look,model}} size={48} /></figcaption></figure>)}
 <figure style={{margin:0}}>{style === "teen" ? <ApprovedFigure model="robot" size={280} label="Общий герой — рыцарь-робот" /> : <HeroFigure look={look} size={280} label="Общий герой" />}<figcaption>Общий герой команды</figcaption></figure>
 <figure style={{margin:0}}><BossFigure creatureId="gate-guardian" size={240} label="Противник" /><figcaption>Противник</figcaption></figure></div>
 <h2>Экипировка и награды</h2><div style={{display:'flex',flexWrap:'wrap',gap:20}}>{(['sword','shield','potion','staff','scroll','helmet'] as const).map((item,i)=><figure key={item} style={{margin:0}}>{style==='teen'?<ApprovedItem item={item} size={96} label={item}/>:<GearIcon visual={item==='helmet'?'hood:indigo':item+':teal'} size={96}/>}<figcaption>{['Меч','Щит','Зелье','Посох','Свиток подсказки','Шлем'][i]}</figcaption></figure>)}</div></ArtStyleScope></section>;
}
