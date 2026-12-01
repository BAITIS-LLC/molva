import { readFileSync } from "node:fs";
import { trophyCard, type CardRarity, type CollectionStore } from "./rpg";

export const KNOWLEDGE_COURSE_ID = "global";

export interface KnowledgeActivationQuestion {
  id: number;
  prompt: string;
  kind: "diagnostic" | "practice";
}

export interface KnowledgeCardDefinition {
  id: string;
  sourceUnitId: string;
  title: string;
  summary: string;
  deckId: string;
  source: { bookId: string; title: string; author: string; locator: string };
  rarity: Exclude<CardRarity, "epic">;
  value: number;
  difficulty: 1 | 2 | 3;
  level: "basics" | "workshop" | "pro";
  tracks: string[];
  selection: string;
  applications: string[];
  activationQuestions: KnowledgeActivationQuestion[];
}

export interface KnowledgeDeckDefinition {
  id: string;
  title: string;
  cardIds: string[];
}

export interface KnowledgeLibrary {
  id: string;
  title: string;
  decks: KnowledgeDeckDefinition[];
  cards: KnowledgeCardDefinition[];
}

export interface KnowledgeStore {
  current(): KnowledgeLibrary | undefined;
  put(library: KnowledgeLibrary): void;
}

export function memKnowledgeStore(): KnowledgeStore {
  let library: KnowledgeLibrary | undefined;
  return { current: () => library, put: (next) => { library = next; } };
}

const text = (value: unknown, max = 2000) => typeof value === "string" ? value.trim().slice(0, max) : "";
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

export function parseKnowledgeLibrary(input: unknown): { value: KnowledgeLibrary } | { error: string } {
  if (!record(input) || input.schema !== "molva-knowledge-decks/v1") return { error: "BAD_SCHEMA" };
  if (!text(input.id, 120) || !text(input.title, 200)) return { error: "BAD_LIBRARY" };
  if (!Array.isArray(input.decks) || !input.decks.length || !Array.isArray(input.cards) || !input.cards.length) return { error: "EMPTY_LIBRARY" };

  const decks: KnowledgeDeckDefinition[] = [];
  const deckIds = new Set<string>();
  for (const raw of input.decks) {
    if (!record(raw)) return { error: "BAD_DECK" };
    const id = text(raw.id, 120), title = text(raw.title, 200);
    if (!id || !title || deckIds.has(id) || !strings(raw.cardIds) || !raw.cardIds.length) return { error: "BAD_DECK" };
    const cardIds = [...new Set(raw.cardIds)];
    if (cardIds.length !== raw.cardIds.length) return { error: "DUPLICATE_DECK_CARD" };
    deckIds.add(id);
    decks.push({ id, title, cardIds });
  }

  const cards: KnowledgeCardDefinition[] = [];
  const cardIds = new Set<string>();
  for (const raw of input.cards) {
    if (!record(raw)) return { error: "BAD_CARD" };
    const id = text(raw.id, 200), sourceUnitId = text(raw.sourceUnitId, 200), title = text(raw.title, 300), summary = text(raw.summary, 4000);
    const deckId = text(raw.deckId, 120);
    if (!id || !sourceUnitId || !title || !summary || cardIds.has(id)) return { error: id && cardIds.has(id) ? "DUPLICATE_CARD" : "BAD_CARD" };
    if (!deckIds.has(deckId)) return { error: "UNKNOWN_DECK" };
    if (!record(raw.source)) return { error: "BAD_SOURCE" };
    const source = {
      bookId: text(raw.source.bookId, 200), title: text(raw.source.title, 300),
      author: text(raw.source.author, 300), locator: text(raw.source.locator, 500),
    };
    if (!source.bookId) return { error: "BAD_SOURCE" };
    if (raw.rarity !== "common" && raw.rarity !== "uncommon" && raw.rarity !== "rare") return { error: "BAD_RARITY" };
    if (typeof raw.value !== "number" || !Number.isInteger(raw.value) || raw.value < 1 || raw.value > 99) return { error: "BAD_VALUE" };
    if (raw.difficulty !== 1 && raw.difficulty !== 2 && raw.difficulty !== 3) return { error: "BAD_DIFFICULTY" };
    if (raw.level !== "basics" && raw.level !== "workshop" && raw.level !== "pro") return { error: "BAD_LEVEL" };
    if (!strings(raw.tracks) || !strings(raw.applications)) return { error: "BAD_CARD_CONTENT" };
    if (!Array.isArray(raw.activationQuestions) || raw.activationQuestions.length !== 3) return { error: "QUESTIONS_REQUIRED" };
    const prompts = new Set<string>();
    const activationQuestions: KnowledgeActivationQuestion[] = [];
    for (let index = 0; index < raw.activationQuestions.length; index++) {
      const question = raw.activationQuestions[index];
      if (!record(question)) return { error: "BAD_QUESTION" };
      const prompt = text(question.prompt, 1000);
      const kind = question.kind === "practice" ? "practice" : question.kind === "diagnostic" ? "diagnostic" : null;
      const key = prompt.toLocaleLowerCase("ru");
      if (!prompt || !kind || prompts.has(key)) return { error: "DUPLICATE_QUESTION" };
      prompts.add(key);
      activationQuestions.push({ id: index + 1, prompt, kind });
    }
    cardIds.add(id);
    cards.push({
      id, sourceUnitId, title, summary, deckId, source,
      rarity: raw.rarity as KnowledgeCardDefinition["rarity"], value: raw.value,
      difficulty: raw.difficulty as KnowledgeCardDefinition["difficulty"], level: raw.level as KnowledgeCardDefinition["level"],
      tracks: raw.tracks, selection: text(raw.selection, 100), applications: raw.applications,
      activationQuestions,
    });
  }

  const assigned = decks.flatMap((deck) => deck.cardIds);
  if (assigned.length !== cards.length || new Set(assigned).size !== cards.length || assigned.some((id) => !cardIds.has(id))) return { error: "DECK_CARD_MISMATCH" };
  return { value: { id: text(input.id, 120), title: text(input.title, 200), decks, cards } };
}

export function bundledKnowledgeLibrary(): KnowledgeLibrary {
  const source = JSON.parse(readFileSync(new URL("../data/molva-knowledge-decks.json", import.meta.url), "utf8")) as Record<string, unknown>;
  const parsed = parseKnowledgeLibrary({
    ...source,
    id: "divo-games-animation-2026",
    title: "Знания: видеоигры и анимация",
  });
  if ("error" in parsed) throw new Error(`Invalid bundled knowledge library: ${parsed.error}`);
  return parsed.value;
}

export function materializeKnowledgeCards(knowledge: KnowledgeStore, collection: CollectionStore, userId: string, now = Date.now()): number {
  const library = knowledge.current();
  if (!library) return 0;
  const missing = library.cards
    .filter((card) => !collection.byUnit(userId, card.id))
    .map((card) => trophyCard(
      userId,
      KNOWLEDGE_COURSE_ID,
      `divo:${library.id}:${card.id}`,
      { id: card.id, title: card.title },
      { rarity: card.rarity, mastery: 0 },
      now,
    ));
  if (collection.addMany) return collection.addMany(userId, missing);
  for (const card of missing) collection.add(userId, card);
  return missing.length;
}
