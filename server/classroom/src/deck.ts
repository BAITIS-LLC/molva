/**
 * One card language for everything a learner owns, in three families that
 * keep their different meaning:
 *   knowledge — signed credentials (knowledge / skill cards): never spent
 *   item      — battle consumables (potion, shield, insight): spent in a battle
 *   companion — pets: grow from reviews of what you learnt
 * Knowledge cards live in the course albums (albums.ts); this module turns
 * items and pets into cards with the same shape the UI renders.
 */
import type { ItemKind, BattleItem } from "./items";
import { ITEM_KINDS } from "./items";
import type { Pet } from "./pets";

export type CardFamily = "knowledge" | "item" | "companion";

export const ITEM_CARDS: Record<ItemKind, { title: string; effect: string; howToGet: string }> = {
  potion: { title: "Зелье выносливости", effect: "Возвращает одно сердце в бою.", howToGet: "Подготовьтесь к боссу в домашнем задании или выменяйте у торговца в Лагере." },
  shield: { title: "Щит стража", effect: "Следующая ошибка в бою ничего не стоит.", howToGet: "Домашнее задание перед боем, торговец или снаряжение героя." },
  insight: { title: "Свиток озарения", effect: "Открывает подсказку урока к текущему вопросу, но не ответ.", howToGet: "Домашнее задание перед боем, торговец или перековка ошибки." },
};

export interface ItemCard { family: "item"; id: string; kind: ItemKind; courseId: string; courseTitle: string; title: string; effect: string; howToGet: string; count: number }
export interface CompanionCard { family: "companion"; id: string; name: string; stage: Pet["stage"]; resting: boolean; courseId: string; lessonTitle: string; hue: number; note: string }

const STAGE_NOTE: Record<Pet["stage"], string> = {
  egg: "Повторите тему вовремя, и он вылупится.",
  baby: "Растёт. Продолжайте повторять вовремя.",
  adult: "Окреп. Вы хорошо помните эту тему.",
  legendary: "Легендарный — эта тема с вами надолго.",
};

/** Item cards for each course: every kind is shown, also with 0, so the learner sees how to get it. */
export function itemCards(items: BattleItem[], courses: { id: string; title: string }[]): ItemCard[] {
  return courses.flatMap((c) => ITEM_KINDS.map((kind) => ({
    family: "item" as const, id: `${c.id}:${kind}`, kind, courseId: c.id, courseTitle: c.title, ...ITEM_CARDS[kind],
    count: items.filter((i) => i.courseId === c.id && i.kind === kind && i.usedAt === null).length,
  })));
}

export function companionCards(pets: Pet[], lessonTitle: (lessonId: string) => string): CompanionCard[] {
  return pets.map((p) => ({
    family: "companion" as const, id: p.id, name: p.name, stage: p.stage, resting: p.resting, courseId: p.courseId,
    lessonTitle: lessonTitle(p.lessonId), hue: p.art.kind === "procedural" ? p.art.seed : 200,
    note: p.resting ? "Дремлет — тему пора повторить." : STAGE_NOTE[p.stage],
  }));
}
