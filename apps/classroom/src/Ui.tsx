/** V-2: #/ui component showcase on synthetic data — doubles as the visual test page. */
import { GameButton, XPBar, QuestPath, CollectibleCard, HeroStats, type QuestArc } from "./game";
import { Icon } from "./icons";
import { Hint } from "./Hint";
import { HeroPortrait } from "./heroart";
import { CreatureArt } from "./creatureart";
import { BossFigure } from "./BossFigure";
import { useState } from "react";
import { Moment, type MomentKind } from "./Moment";

const ARCS: QuestArc[] = [
  { id: "a1", title: "Глиняная крепость", story: "Дроби держат стены крепости.", nodes: [
    { id: "l1", title: "Ворота половинок", state: "done" },
    { id: "l2", title: "Зал монет", state: "done" },
    { id: "l3", title: "Лестница отношений", state: "current" },
    { id: "l4", title: "Башня десятых", state: "locked", reason: "Сначала пройдите Лестницу отношений" },
  ]},
  { id: "a2", title: "Маяк", story: "Геометрия освещает береговую дорогу.", nodes: [
    { id: "l5", title: "Углы на рассвете", state: "locked", reason: "Сначала закончите первую арку" },
    { id: "x1", title: "Босс: экзамен крепости", state: "boss" },
  ]},
];

/** Play each celebration moment (art style follows the account menu setting). */
function Moments() {
  const [play, setPlay] = useState<{ kind: MomentKind; n: number } | null>(null);
  return <div className="card"><h3>Моменты <Hint text="Короткие анимации праздника. Загружаются, только когда играют; при сниженной анимации или экономии трафика — статичный значок." /></h3>
    <div className="row">{(["victory", "levelup", "cardup"] as const).map((k) => <GameButton key={k} variant="quiet" data-testid={`play-${k}`} onClick={() => setPlay({ kind: k, n: (play?.n ?? 0) + 1 })}>{k}</GameButton>)}</div>
    <div className="ui-moment-stage">{play && <div className="moment-overlay"><Moment key={play.n} kind={play.kind} onDone={() => setPlay(null)} /></div>}</div>
  </div>;
}

const BOSSES = [
  { id: "dustmoth", label: "Пыльная моль", phase: 1 },
  { id: "inkspinner", label: "Чернильный паук", phase: 2 },
  { id: "gate-guardian", label: "Страж ворот", phase: 3 },
] as const;

/** Boss characters at half the old size; tap one (or its Zoom button) to see it large. */
function BossShowcase() {
  const [zoom, setZoom] = useState<(typeof BOSSES)[number] | null>(null);
  return <section className="card"><h2>Боссы <Hint text="Показаны в половину размера. Нажмите на босса или «Увеличить»." /></h2>
    <div className="boss-grid">
      {BOSSES.map((b) => <figure key={b.id} className="boss-tile">
        <button type="button" className="boss-tile-art" onClick={() => setZoom(b)} aria-label={`Увеличить: ${b.label}`}>
          <BossFigure creatureId={b.id} label={b.label} phase={b.phase} />
        </button>
        <figcaption>{b.label} <button type="button" className="boss-zoom-btn" onClick={() => setZoom(b)}><Icon name="eye" size={14} />Увеличить</button></figcaption>
      </figure>)}
    </div>
    {zoom && <div className="boss-zoom" role="dialog" aria-modal="true" aria-label={zoom.label} onClick={() => setZoom(null)}
      onKeyDown={(e) => { if (e.key === "Escape") setZoom(null); }}>
      <div className="boss-zoom-card" onClick={(e) => e.stopPropagation()}>
        <BossFigure creatureId={zoom.id} label={zoom.label} phase={zoom.phase} />
        <p><b>{zoom.label}</b></p>
        <GameButton variant="quiet" icon="cross" onClick={() => setZoom(null)}>Закрыть</GameButton>
      </div>
    </div>}
  </section>;
}

export function Ui() {
  return (
    <main>
      <Moments />
      <h1>Набор компонентов <Hint text="Образцы компонентов интерфейса." /></h1>
      <BossShowcase />

      <div className="card"><h3>GameButton</h3>
        <div className="row">
          <GameButton variant="primary" icon="arrow">Продолжить</GameButton>
          <GameButton variant="reward" icon="gem">Забрать 50 опыта</GameButton>
          <GameButton variant="hero" icon="swords">Встретить босса</GameButton>
          <GameButton variant="quiet">Пока пропустить</GameButton>
          <GameButton variant="primary" disabled reason="Сначала закончите урок 3">Закрыто</GameButton>
        </div>
        <Hint text="Одна основная кнопка. «Награда» забирает заработанное. «Герой» — для босса." />
      </div>

      <div className="card"><h3>XPBar</h3>
        <XPBar level={7} xp={1250} target={2000} next="Уровень 8 открывает новый наряд" />
        <XPBar level={8} xp={2000} target={3200} next="Уровень 9 открывает питомца" leveledUp />
      </div>

      <div className="card"><h3>QuestPath</h3>
        <QuestPath arcs={ARCS} onLocked={(n) => alert(n.reason ?? "Закрыто")} onSelect={(n) => alert(`Открыть: ${n.title}`)} />
      </div>

      <div className="card"><h3>CollectibleCard</h3>
        <div className="row">
          <CollectibleCard title="Разряды" idea="Место цифры решает, сколько она стоит." rarity="common" />
          <CollectibleCard title="Фотосинтез" idea="Растения превращают свет в пищу." rarity="rare" aiPicture rewardGlow />
          <CollectibleCard title="Круговорот воды" idea="Море, облако, дождь, река — и снова море." rarity="epic" />
          <CollectibleCard title="Пыльная моль" idea="Заводится там, где спят старые карты." rarity="legendary" picture={<CreatureArt creatureId="dustmoth" size={160} />} />
        </div>
      </div>

      <div className="card"><h3>Портрет <Hint text="Тон кожи, причёска, наряд и выражение лица. Собирает сам ученик." /></h3>
        <div className="row" style={{ alignItems: "flex-end" }}>
          <HeroPortrait look={{ body: "slim", hair: "braid", color: "amber", outfit: "tunic", expression: "happy",
            params: { irisScale: 1.1, lipScale: 1, browTilt: 0, skinTone: 0.35 } }} size={120} label="Герой Аня" />
          <HeroPortrait look={{ body: "sturdy", hair: "short", color: "teal", outfit: "explorer", expression: "neutral",
            params: { irisScale: 1, lipScale: 1, browTilt: 0, skinTone: 0.7 } }} size={120} label="Герой Кирилл" />
          <HeroPortrait look={{ body: "tall", hair: "curly", color: "indigo", outfit: "robe", expression: "surprised",
            item: "scholar_cap", params: { irisScale: 0.9, lipScale: 1, browTilt: 0, skinTone: 0.55 } }} size={120} label="Герой Зоя" />
          <HeroPortrait look={{ body: "slim", hair: "short", color: "crimson", outfit: "armor", expression: "relaxed",
            item: "mastermind_pin", params: { irisScale: 1, lipScale: 1.2, browTilt: 0.2, skinTone: 0.85 } }} size={120} label="Герой Роман" />
        </div>
      </div>

      <div className="card"><h3>Характеристики <Hint text="Видит только сам ученик." /></h3>
        <HeroStats alias="Аня" level={7} avatar={<HeroPortrait look={{ body: "slim", hair: "braid", color: "amber",
          outfit: "tunic", expression: "happy", params: { irisScale: 1.1, skinTone: 0.35 } }} size={56} />} stats={[
          { name: "Внимание", icon: "eye", value: 12, reason: "+2 · три урока без пропусков" },
          { name: "Скорость", icon: "bolt", value: 8, reason: "+1 · решено быстрее подсказки" },
          { name: "Упорство", icon: "flame", value: 15, reason: "+3 · новая попытка после двух промахов" },
          { name: "Точность", icon: "star", value: 10, reason: "+2 · 9 из 10 верно за неделю" },
          { name: "Выдумка", icon: "compass", value: 6, reason: "+1 · своя идея проекта" },
        ]} />
      </div>

      <div className="card"><h3>Значки</h3>
        <div className="row" style={{ gap: 12 }}>
          {(["tick","cross","door","swords","paw","crown","mic","arrow","kite","flame","book","star","lock","heart","eye","bolt","compass","gem"] as const).map((n) => <Icon key={n} name={n} />)}
        </div>
      </div>
    </main>
  );
}
