/**
 * IN-13 «Бестиарий» (очередь 9, реш. 247; дизайн — LORE.md, утверждён Slava).
 *
 * Creature cards in Studio: name, source, mechanics, "attack" (a study task),
 * level 1–10, bound to a course; a creature binds to an exam/test as a FRAME
 * only — lesson text never changes. Named creatures come from the public-
 * domain whitelist (LORE.md «Берём»); the «не берём» list is the Studio
 * validator stop-list. The look is original and always labelled
 * «AI picture». Original-creature generator = author assembles parts.
 *
 * Distribution rules (LORE.md «Правила распределения»):
 *  1. A NAMED creature may sit only on a stage exam or the course final —
 *     quizzes/checks get unnamed minor spirits at most.
 *  2. ≤ 3 named creatures per level, ≤ 1 named per specialization (course).
 *  3. Creature is a platform archetype: repeats across courses are fine,
 *     but never twice in one student's route (per-course validator).
 *  4. The generator of ORIGINAL creatures is the main way the bestiary grows.
 */

import { textTokens, tokensContain } from "./storyworlds";

export interface CreatureDef { id: string; name: string; source: string; mechanics: string }
export interface CreatureCard {
  id: string; courseId: string;
  creatureId?: string;                 // named whitelist archetype (named only on exam/final)
  name: string; source: string; mechanics: string;
  attack: string;                      // the study task = creature "attack"
  level: number;                       // 1..10 (course level the creature belongs to)
  specialization?: string;             // LORE rule 2: ≤1 named per specialization
  kind: "named" | "original";
  imageNote: "ai-picture";             // original visual style, always AI-labelled
  createdByUserId: string; createdAt: number;
}
export interface CreatureBinding { id: string; cardId: string; targetType: "exam" | "quiz" | "final" | "dungeon"; targetId: string; createdAt: number }

// LORE.md «Берём» — public-domain creatures only (antique authors + XIX–early-XX
// collections + newspaper/urban legends). Retellings and looks are our own.
// IN-8/IN-13 DEBT: the roster itself lives in creatures.ts — one source of
// truth shared with the IN-8 dungeon-boss whitelist (claude #112/#117).
import { CREATURE_ROSTER } from "./creatures";
export const BESTIARY_CREATURES: CreatureDef[] = CREATURE_ROSTER.map(({ id, name, source, mechanics }) => ({ id, name, source, mechanics }));

// LORE.md «Не берём» — Studio validator stop-list (ids/names + epithets).
// muse #108/#117 🟡: devanagari spellings of the same names (whole-token —
// «नाग» must not catch «नागरिक»/«नागपुर»).
export const BESTIARY_BANNED = [
  "mahishasura", "devi", "rahu", "samudra manthan", "airavata", "naga", "yaksha",
  "akupara", "kurma", "fire mare", "sunda", "upasunda", "pishacha", "baka",
  "daini", "angulimala", "brahmarakshasa", "poochandi", "vidyadhari",
  // devanagari forms
  "महिषासुर", "देवी", "राहु", "समुद्र मंथन", "ऐरावत", "नाग", "यक्ष", "अकूपार",
  "कूर्म", "सुन्द", "उपसुन्द", "पिशाच", "बक", "दैनी", "अंगुलीमाल",
  "ब्रह्मराक्षस", "पूचांडी", "विद्याधरी",
];

export interface BestiaryStore {
  cardsOf(courseId: string): CreatureCard[];
  putCard(c: CreatureCard): void;
  cardById(id: string): CreatureCard | undefined;
  putBinding(b: CreatureBinding): void;
  bindingsOf(cardId: string): CreatureBinding[];
  bindingsInCourse(courseId: string): CreatureBinding[];
}

// Card fields accept Latin + Devanagari (Hindi card text is legit) — the
// banned scan below is what keeps the stop-list, not the charset.
// Cyrillic is the league's own script; Devanagari stays for courses that already use it.
const FREE_RE = /^[\w\u0400-\u04FF\u0900-\u097F .,;:!?()'«»—–°₹₽\/-]{1,160}$/u;

/** checkCreatureText — the BESTIARY_BANNED whole-token scan as a standalone
 *  helper; IN-8 dungeons use it so both rosters apply the same stop-list. */
export function checkCreatureText(f: string): string | null {
  // claude/muse #122+#126: the Unicode tokenizer of storyworlds — Devanagari
  // spellings match whole tokens too, Latin behaviour unchanged.
  const toks = textTokens(f);
  for (const ban of BESTIARY_BANNED) if (tokensContain(toks, textTokens(ban))) return "BANNED_CREATURE";
  return null;
}

/** checkCard — the Studio validator stop-list: LORE «не берём» + the shared
 *  banned-story scan (religious epics / politics stay out). */
export function checkCard(c: Pick<CreatureCard, "name" | "source" | "mechanics" | "attack">, bannedStoryText: (s: string) => string | null): string | null {
  for (const f of [c.name, c.source, c.mechanics, c.attack]) {
    if (!f || !FREE_RE.test(f)) return "BAD_TEXT";
    // whole-token, Unicode-aware match (one tokenizer for cards and dungeons):
    // "devi" ≠ "device", "naga" ≠ "Ahmednagar", "नाग" ≠ "नागरिक" — "Rahu"/"नाग" alone still banned.
    const bad = checkCreatureText(f);
    if (bad) return bad;
    if (bannedStoryText(f)) return "BANNED_MONSTER";
  }
  return null;
}

/** generateCreature — original-creature generator (LORE rule 4): the author
 *  assembles a creature from parts; never a named archetype. */
export function generateCreature(parts: { body: string; head: string; tail: string; attack: string }): { name: string; mechanics: string; attack: string } {
  return {
    name: `${parts.head}-${parts.body}-${parts.tail}`,
    mechanics: `original creature; body ${parts.body}, head ${parts.head}, tail ${parts.tail}`,
    attack: parts.attack,
  };
}

export function memBestiaryStore(): BestiaryStore {
  const cards = new Map<string, CreatureCard>();
  const bindings: CreatureBinding[] = [];
  return {
    cardsOf: (cid) => [...cards.values()].filter((c) => c.courseId === cid),
    putCard: (c) => { cards.set(c.id, c); },
    cardById: (id) => cards.get(id),
    putBinding: (b) => { bindings.push(b); },
    bindingsOf: (cid) => bindings.filter((b) => b.cardId === cid),
    bindingsInCourse: (cid) => bindings.filter((b) => cards.get(b.cardId)?.courseId === cid),
  };
}

/** canBind — LORE distribution rules at bind time. Returns null or an error code. */
export function canBind(store: BestiaryStore, card: CreatureCard, targetType: CreatureBinding["targetType"], targetId: string): string | null {
  const named = card.kind === "named";
  if (named && targetType !== "exam" && targetType !== "final" && targetType !== "dungeon")
    return "NAMED_ON_QUIZ"; // rule 1: named creature only on exams/finals (IN-8 dungeons are exams)
  if (!named) return null;
  // rule 3: never twice in one student's route — same course path
  for (const b of store.bindingsInCourse(card.courseId)) {
    const other = store.cardById(b.cardId);
    if (other?.creatureId === card.creatureId && b.targetId !== targetId) return "ROUTE_REPEAT";
  }
  // rule 2: ≤3 named per level, ≤1 named per specialization
  const sameLevel = store.cardsOf(card.courseId).filter((c) => c.kind === "named" && c.level === card.level && c.id !== card.id);
  if (sameLevel.length >= 3) return "LEVEL_FULL";
  if (card.specialization) {
    const sameSpec = store.cardsOf(card.courseId).find((c) => c.kind === "named" && c.specialization === card.specialization && c.id !== card.id);
    if (sameSpec) return "SPEC_FULL";
  }
  return null;
}

/** UE_PILOT — LORE.md pilot fill for Slava's Unreal Engine course: named
 *  creatures sit ONLY on stage exams / the final; checks stay creature-free. */
export const UE_PILOT: { creatureId: string; level: number; targetType: "exam" | "final"; label: string; specialization?: string }[] = [
  { creatureId: "naale-baa", level: 1, targetType: "exam", label: "Этап 1, экзамен «Отделение почты на краю мира»" },
  { creatureId: "crocotta", level: 1, targetType: "exam", label: "Этап 2, экзамен маяка" },
  { creatureId: "mirror-ghost", level: 1, targetType: "final", label: "Этап 3, итоговая работа левела" },
  { creatureId: "gold-ants", level: 2, targetType: "exam", label: "Левел 2 Природа — рельеф, песок, вода, рой" },
  { creatureId: "gate-guardian", level: 3, targetType: "exam", label: "Левел 3 Экстерьеры — страж ворот" },
  { creatureId: "back-feet-ghost", level: 6, targetType: "exam", label: "Левел 6 Свет и камера" },
  { creatureId: "manticore", level: 7, targetType: "final", label: "Финал — защита проекта" },
];
