import { useEffect, useMemo, useState } from "react";
import { errorText, get } from "./api";
import { GameCard } from "./Deck";
import { Icon, type IconName } from "./icons";

export interface KnowledgeActivationQuestion {
  id: number;
  prompt: string;
  kind: "diagnostic" | "practice";
}

export interface KnowledgeCard {
  id: string;
  sourceUnitId: string;
  title: string;
  summary: string;
  deckId: string;
  source: { bookId: string; title: string; author: string; locator: string };
  rarity: "common" | "uncommon" | "rare";
  value: number;
  difficulty: 1 | 2 | 3;
  level: "basics" | "workshop" | "pro";
  tracks: string[];
  selection: string;
  applications: string[];
  activationQuestions: KnowledgeActivationQuestion[];
}

export interface KnowledgeDeck {
  id: string;
  title: string;
  cardIds: string[];
}

interface KnowledgeLibrary {
  id: string;
  title: string;
  decks: KnowledgeDeck[];
  cards: KnowledgeCard[];
}

const RARITY: Record<KnowledgeCard["rarity"], string> = {
  common: "Обычная",
  uncommon: "Необычная",
  rare: "Редкая",
};
const LEVEL: Record<KnowledgeCard["level"], string> = {
  basics: "Основы",
  workshop: "Практика",
  pro: "Профи",
};
const DECK_ICONS: Record<string, IconName> = {
  "games-story": "book",
  "games-systems": "swords",
  animation: "sparkle",
  frame: "cards",
  "editing-sound": "potion",
};
const PAGE_SIZE = 24;

export function filterKnowledgeCards(cards: KnowledgeCard[], deckId: string, query: string): KnowledgeCard[] {
  const needle = query.trim().toLocaleLowerCase("ru");
  return cards.filter((card) =>
    (!deckId || card.deckId === deckId) &&
    (!needle || `${card.title} ${card.summary} ${card.source.title} ${card.source.author} ${card.source.bookId}`.toLocaleLowerCase("ru").includes(needle))
  );
}

export function Knowledge() {
  const [library, setLibrary] = useState<KnowledgeLibrary | null>(null);
  const [error, setError] = useState("");
  const [deckId, setDeckId] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);

  useEffect(() => {
    get<{ library: KnowledgeLibrary }>("/knowledge")
      .then((result) => setLibrary(result.library))
      .catch((e) => setError(errorText(e)));
  }, []);

  const filtered = useMemo(() => library ? filterKnowledgeCards(library.cards, deckId, query) : [], [library, deckId, query]);
  const totalValue = filtered.reduce((sum, card) => sum + card.value, 0);
  const visible = filtered.slice(0, limit);

  if (error) return <section className="knowledge-page"><h1>Знания</h1><p className="err" role="alert">{error}</p></section>;
  if (!library) return <section className="knowledge-page"><h1>Знания</h1><p className="muted" role="status">Загрузка…</p></section>;

  return <section className="knowledge-page" data-testid="knowledge-page">
    <header className="knowledge-hero">
      <div>
        <p className="knowledge-eyebrow">Библиотека учителя</p>
        <h1>Знания</h1>
        <p>Отобранные единицы по видеоиграм и анимации. Каждая карточка уже добавлена в коллекцию учеников «Молвы».</p>
      </div>
      <div className="knowledge-stats" aria-label="Состав библиотеки">
        <span><b>{library.cards.length}</b> карточек</span>
        <span><b>{library.decks.length}</b> колод</span>
        <span><b>{library.cards.reduce((sum, card) => sum + card.activationQuestions.length, 0)}</b> вопросов</span>
      </div>
    </header>

    <div className="knowledge-filters" aria-label="Фильтры знаний">
      <label className="knowledge-search">
        <span>Поиск по знаниям</span>
        <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(PAGE_SIZE); }} placeholder="Название, тема или источник" />
      </label>
      <div className="knowledge-decks" role="group" aria-label="Тематические колоды">
        <button type="button" className={!deckId ? "on" : ""} aria-pressed={!deckId} onClick={() => { setDeckId(""); setLimit(PAGE_SIZE); }}>Все колоды</button>
        {library.decks.map((deck) => <button key={deck.id} type="button" className={deckId === deck.id ? "on" : ""} aria-pressed={deckId === deck.id} onClick={() => { setDeckId(deck.id); setLimit(PAGE_SIZE); }}>
          <Icon name={DECK_ICONS[deck.id] ?? "cards"} size={16} />{deck.title} <span>{deck.cardIds.length}</span>
        </button>)}
      </div>
    </div>

    <p className="knowledge-result" role="status">Найдено: {filtered.length} · общая ценность: {totalValue}</p>
    {visible.length ? <div className="knowledge-grid">
      {visible.map((card) => {
        const deck = library.decks.find((item) => item.id === card.deckId);
        return <details className="knowledge-card" key={card.id}>
          <summary aria-label={`${card.title}: вопросы и источник`}>
            <GameCard family="knowledge" title={card.title} rarity={card.rarity}
              art={<Icon name={DECK_ICONS[card.deckId] ?? "cards"} size={42} />}
              meta={`${RARITY[card.rarity]} · ценность ${card.value} · сложность ${card.difficulty}/3`}>
              <small className="gcard-text">{card.summary}</small>
              <small className="knowledge-deck-name">{deck?.title ?? card.deckId} · {LEVEL[card.level]}</small>
            </GameCard>
            <span className="knowledge-open">Вопросы и источник <Icon name="sparkle" size={16} /></span>
          </summary>
          <div className="knowledge-detail">
            <dl className="knowledge-facts">
              <div><dt>Уровень</dt><dd>{LEVEL[card.level]}</dd></div>
              <div><dt>Сложность</dt><dd>{card.difficulty} из 3</dd></div>
              <div><dt>Ценность</dt><dd>{card.value}</dd></div>
            </dl>
            <p><strong>Как выбрано:</strong> {card.selection}</p>
            {card.applications.length > 0 && <p><strong>Где применить:</strong> {card.applications.join(", ")}</p>}
            <h3>Три вопроса для активации</h3>
            <ol className="knowledge-questions">
              {card.activationQuestions.map((question) => <li key={question.id}>
                <span>{question.kind === "diagnostic" ? "Диагностика" : "Практика"}</span>{question.prompt}
              </li>)}
            </ol>
            <p className="knowledge-source"><strong>Источник:</strong> {card.source.author && `${card.source.author}, `}{card.source.title ? `«${card.source.title}»` : card.source.bookId}, {card.source.locator}</p>
          </div>
        </details>;
      })}
    </div> : <p className="muted">По этому запросу карточек нет.</p>}
    {visible.length < filtered.length && <button type="button" className="knowledge-more" onClick={() => setLimit((value) => value + PAGE_SIZE)}>Показать ещё {Math.min(PAGE_SIZE, filtered.length - visible.length)}</button>}
  </section>;
}
