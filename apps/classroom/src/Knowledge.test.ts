import { expect, test } from "vitest";
import { filterKnowledgeCards, type KnowledgeCard, type KnowledgeDeck } from "./Knowledge";

const decks: KnowledgeDeck[] = [
  { id: "games-story", title: "Истории и миры", cardIds: ["story-1", "story-2"] },
  { id: "animation", title: "Анимация", cardIds: ["anim-1"] },
];
const cards: KnowledgeCard[] = [
  {
    id: "story-1", sourceUnitId: "1", title: "Завязка сюжета", summary: "Конфликт запускает историю", deckId: "games-story",
    source: { bookId: "book", title: "Истории", author: "Автор", locator: "Глава 1" },
    rarity: "common", value: 1, difficulty: 1, level: "basics", tracks: ["narrative"], selection: "Выбор",
    applications: ["Сценарий"], activationQuestions: [
      { id: 1, prompt: "Что запускает историю?", kind: "diagnostic" },
      { id: 2, prompt: "Как создать конфликт?", kind: "practice" },
      { id: 3, prompt: "Где применить завязку?", kind: "practice" },
    ],
  },
  {
    id: "story-2", sourceUnitId: "2", title: "Диалог героя", summary: "Реплики раскрывают характер", deckId: "games-story",
    source: { bookId: "book", title: "Истории", author: "Автор", locator: "Глава 2" },
    rarity: "uncommon", value: 3, difficulty: 2, level: "workshop", tracks: ["narrative"], selection: "Выбор",
    applications: ["Сценарий"], activationQuestions: [
      { id: 1, prompt: "Что раскрывает реплика?", kind: "diagnostic" },
      { id: 2, prompt: "Как изменить диалог?", kind: "practice" },
      { id: 3, prompt: "Где проверить диалог?", kind: "practice" },
    ],
  },
  {
    id: "anim-1", sourceUnitId: "3", title: "Анимация ожидания", summary: "Живая пауза между действиями", deckId: "animation",
    source: { bookId: "book", title: "Анимация", author: "Автор", locator: "Глава 3" },
    rarity: "rare", value: 5, difficulty: 3, level: "pro", tracks: ["animation"], selection: "Выбор",
    applications: ["Персонаж"], activationQuestions: [
      { id: 1, prompt: "Зачем нужна пауза?", kind: "diagnostic" },
      { id: 2, prompt: "Как оживить паузу?", kind: "practice" },
      { id: 3, prompt: "Где проверить ожидание?", kind: "practice" },
    ],
  },
];

test("filters knowledge cards by deck without losing their order", () => {
  expect(filterKnowledgeCards(cards, "animation", "").map((card) => card.id)).toEqual(["anim-1"]);
});

test("searches titles, summaries, and source titles ignoring case and spacing", () => {
  expect(filterKnowledgeCards(cards, "", "  ЗАВЯЗКА  ").map((card) => card.id)).toEqual(["story-1"]);
  expect(filterKnowledgeCards(cards, "", "характер").map((card) => card.id)).toEqual(["story-2"]);
  expect(filterKnowledgeCards(cards, "", "анимация").map((card) => card.id)).toEqual(["anim-1"]);
  expect(filterKnowledgeCards(cards, "", "book").map((card) => card.id)).toEqual(["story-1", "story-2", "anim-1"]);
});

test("combines the selected deck with search and keeps deck definitions for summaries", () => {
  expect(filterKnowledgeCards(cards, "games-story", "диалог").map((card) => card.id)).toEqual(["story-2"]);
  expect(filterKnowledgeCards(cards, "animation", "диалог")).toEqual([]);
  expect(decks).toHaveLength(2);
});
