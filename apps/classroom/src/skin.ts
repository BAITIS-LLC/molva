/**
 * Skins (docs/ADR-SKINS.md): how a visitor sees the league's world. A personal choice,
 * kept in this browser. A skin changes words and colours on screen only: the server,
 * certificates, signed cards and everything an employer sees stay neutral.
 *
 *   neutral — the league's plain look, no game names;
 *   signal  — universal cyber-fantasy (docs/design/skins/cyber-fantasy);
 *   slavic  — the league's Slavic lore (Альвы, Цверги, Терема), in green.
 */
import { useSyncExternalStore } from "react";
import type { LeagueKey } from "./leagueText";
import { renderTerms, type Lexicon } from "./skins/grammar";
import { NEUTRAL, SIGNAL, SLAVIC, type Term } from "./skins/lexicons";

export type SkinId = "neutral" | "signal" | "slavic";
export const SKIN_IDS: readonly SkinId[] = ["neutral", "signal", "slavic"];

/** Colours of the landing illustration (MolvaLanding). */
export interface ValleyPalette {
  sky: [string, string, string, string];
  glow: [string, string];
  river: [string, string];
  cloud: string;
  sun: string;
  birds: string;
  ridges: [string, string, string, string];
  pixels: string;
}

export interface Skin {
  id: SkinId;
  name: string;
  note: string;
  /** league section words */
  league: Partial<Record<LeagueKey, string>>;
  /** platform strings, Russian table (@saitory/i18n keys) */
  i18n: Record<string, string>;
  /** the nouns behind {@term} tokens in every line (skins/lexicons.ts) */
  lexicon: Lexicon<Term>;
  /** fills the {@term} tokens of a finished line */
  terms: (s: string) => string;
  valley: ValleyPalette;
}

const DISCIPLINE_KEYS = ["d.game-design", "d.game-engines", "d.3d-art", "d.animation", "d.visual-design", "d.sound-design", "d.storytelling"] as const;
const withKin = (kin: string[]): Partial<Record<LeagueKey, string>> => {
  const plain = ["Геймдизайн", "Игровые движки", "3D-графика", "Анимация", "Визуальный дизайн", "Звук и музыка", "Сценарий и нарратив"];
  return Object.fromEntries(DISCIPLINE_KEYS.map((k, i) => [k, `${plain[i]} · ${kin[i]}`]));
};

const withTerms = (lexicon: Lexicon<Term>) => ({ lexicon, terms: (s: string) => renderTerms(s, lexicon) });

export const SKINS: Record<SkinId, Skin> = {
  neutral: {
    id: "neutral",
    ...withTerms(NEUTRAL),
    name: "Без лора",
    note: "Обычные названия разделов",
    league: {},
    i18n: {},
    valley: {
      sky: ["#D9482F", "#F4703F", "#FFA26E", "#FFD3A1"], glow: ["#FFE9C9", "#FFC38D"], river: ["#FFE2BC", "#FF9C73"],
      cloud: "#FFD7B0", sun: "#FFE7C4", birds: "#7A2F2A", ridges: ["#E9907B", "#C4747A", "#8A4F68", "#4E2F4B"], pixels: "#FFE7C4",
    },
  },
  signal: {
    id: "signal",
    ...withTerms(SIGNAL),
    name: "Сигнал",
    note: "Киберфэнтези: эльфы — анимация, гномы — код",
    league: {
      "nav.practice": "Контракты", "board.practice.h": "Контракты и испытания Цитаделей",
      "k.practice": "Контракт", "k.internship": "Испытание",
      "nav.jobs": "Найм в Цитадели", "board.jobs.h": "Найм в Цитадели",
      "nav.showcase": "Хроника", "show.h": "Хроника",
      "nav.people": "Мастера",
      ...withKin(["гоблины", "гномы", "тролли", "эльфы", "дриады", "сирены", "полурослики"]),
    },
    i18n: {
      "classroom.nav.hero": "Мой искатель", "classroom.gear.h": "Мой искатель",
      "classroom.nav.mistakes": "Перековка", "classroom.mistakes.title": "Перековка", "classroom.mistakes.homeTitle": "Перековка",
      "classroom.assistant.botName": "Фамильяр МОЛВЫ (ИИ)",
    },
    valley: {
      sky: ["#0B1020", "#17204A", "#3A2F78", "#5FE3D0"], glow: ["#B9FFF3", "#2DD4BF"], river: ["#9FF5E8", "#2DD4BF"],
      cloud: "#A78BFA", sun: "#C7FFF6", birds: "#0B1020", ridges: ["#3B3F8C", "#2A2C66", "#1A1D45", "#0E1028"], pixels: "#FBBF24",
    },
  },
  slavic: {
    id: "slavic",
    ...withTerms(SLAVIC),
    name: "Молва",
    note: "Славянский лор: альвы, цверги, терема",
    league: {
      "nav.practice": "Заказы", "board.practice.h": "Заказы и испытания Теремов",
      "k.practice": "Заказ", "k.internship": "Испытание у ворот",
      "nav.jobs": "Призыв в Терем", "board.jobs.h": "Призыв в Терем",
      "nav.showcase": "Летопись", "show.h": "Летопись",
      "nav.people": "Старшие мастера",
      ...withKin(["лешие", "цверги", "волоты", "альвы", "дивьи", "сирины", "гамаюны"]),
    },
    i18n: {
      "classroom.nav.hero": "Мой мастер", "classroom.gear.h": "Мой мастер",
      "classroom.nav.mistakes": "Приручённые мороки", "classroom.mistakes.title": "Приручённые мороки", "classroom.mistakes.homeTitle": "Приручённые мороки",
      "classroom.assistant.botName": "Дух-проводник (ИИ)",
    },
    valley: {
      sky: ["#0F2A1E", "#1F5A3C", "#3FA06A", "#BDE8B0"], glow: ["#F3F8D6", "#C9E89A"], river: ["#E6F5C8", "#7BC98F"],
      cloud: "#D6EFC2", sun: "#F4F1C9", birds: "#12301F", ridges: ["#5E9E6E", "#3E7A52", "#24543A", "#123322"], pixels: "#E8C468",
    },
  },
};

const KEY = "molva-skin";
const DEFAULT: SkinId = "neutral";
const listeners = new Set<() => void>();
let mem: SkinId | null = null;

export const isSkin = (v: unknown): v is SkinId => typeof v === "string" && (SKIN_IDS as readonly string[]).includes(v);

export function getSkinId(): SkinId {
  try {
    const v = localStorage.getItem(KEY);
    if (isSkin(v)) return v;
  } catch { /* storage blocked */ }
  return mem ?? DEFAULT;
}

/** Mark <html> so skins.css applies. */
export function applySkin(doc: Document = document): void {
  doc.documentElement.dataset.skin = getSkinId();
}

export function setSkin(id: SkinId): void {
  mem = id;
  try { localStorage.setItem(KEY, id); } catch { /* keep it for this visit */ }
  applySkin();
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function useSkin(): Skin {
  return SKINS[useSyncExternalStore(subscribe, getSkinId, () => DEFAULT)];
}
