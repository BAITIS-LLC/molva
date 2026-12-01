// One shared creature roster for the dungeon-boss whitelist and Studio
// bestiary. The examples are fictional or broadly sourced.

import type { CreatureDef } from "./bestiary";

export interface SharedCreature extends CreatureDef {
  kind: "original" | "panchatantra" | "folk";
}

export const CREATURE_ROSTER: SharedCreature[] = [
  // ---- Folk-inspired and original creatures ----
  { id: "astomi", name: "Тихий странник", source: "original tale", mechanics: "tutorial, peaceful; sensory UI, apple gift", kind: "folk" },
  { id: "gold-ants", name: "Золотые муравьи", source: "Herodotus", mechanics: "swarm, digging economy, desert terrain", kind: "folk" },
  { id: "crocotta", name: "Крокотта", source: "Pliny / Ctesias", mechanics: "calls with a stolen voice from the dark; sound, light, don't follow the voice", kind: "folk" },
  { id: "manticore", name: "Мантикора", source: "Ctesias, heraldry", mechanics: "ranged boss, cover, creature design, crest", kind: "folk" },
  { id: "naale-baa", name: "Дух стучащей двери", source: "urban legend", mechanics: "condition on a door, recursion, escape the loop", kind: "folk" },
  { id: "bhootbili", name: "Криптид из камеры", source: "local news story", mechanics: "cryptid, sensors/cameras, investigation", kind: "folk" },
  { id: "grabber-tree", name: "Дерево-хваталка", source: "forest tale", mechanics: "trap among safe objects, collisions", kind: "folk" },
  { id: "mirror-ghost", name: "Робкий призрак с зеркалом", source: "folk tale", mechanics: "riddle without combat, social engineering, comedy", kind: "folk" },
  { id: "pot-demons", name: "Услужливый горшок", source: "folk tale", mechanics: "item with two states, don't duplicate", kind: "folk" },
  { id: "double-ghost", name: "Двойник и бутылка", source: "folk tale", mechanics: "who is real, sandbox/container", kind: "folk" },
  { id: "mouse-warrior", name: "Воин на мыши", source: "Steel 1917", mechanics: "mouse→giant growth, scale, hitboxes", kind: "folk" },
  { id: "back-feet-ghost", name: "Призрак с вывернутыми ступнями", source: "folk motif", mechanics: "visual cue, fear without a monster", kind: "folk" },
  { id: "lionheart-squad", name: "Отряд львиных сердец", source: "Steel 1917", mechanics: "hero classes, squad composition", kind: "folk" },
  { id: "man-tiger", name: "Человек-тигр", source: "common image", mechanics: "two forms, transformation", kind: "folk" },
  { id: "white-doe", name: "Белая лань", source: "Steel 1917, softened", mechanics: "trickster witch, morph", kind: "folk" },
  { id: "shifter-road", name: "Дорога-оборотень", source: "Swynnerton/Steel, softened", mechanics: "boss of 4 lure forms", kind: "folk" },
  { id: "tribute-city", name: "Город под данью", source: "motif, Baka-free", mechanics: "tribute economy (resources, not people)", kind: "folk" },
  { id: "gate-guardian", name: "Страж ворот", source: "original hybrid", mechanics: "gatekeeper, hybrid anatomy", kind: "original" },
  // ---- Dungeon originals ----
  { id: "laghupatanaka", name: "Хитрый ворон", source: "animal fable", mechanics: "co-op scout, overhead view", kind: "folk" },
  { id: "chitranga", name: "Пятнистый олень", source: "animal fable", mechanics: "swift escort, terrain reading", kind: "folk" },
  { id: "mantharaka", name: "Находчивая мышь", source: "animal fable", mechanics: "loot hoards, tiny passages", kind: "folk" },
  { id: "dustmoth", name: "Пыльная моль старых карт", source: "original story", mechanics: "maze boss, map-reading lure", kind: "original" },
  { id: "inkspinner", name: "Чернильный паук, плетущий загадки", source: "original story", mechanics: "riddle-locks, word webs", kind: "original" },
  { id: "rumblefoot", name: "Громотоп, пещерная черепаха", source: "folk", mechanics: "slow tank, shell riddle", kind: "folk" },
];

export const creatureById = (id: string) => CREATURE_ROSTER.find((c) => c.id === id);
