// world-forge.ts — Monster, Boss & Loot Editor + Platform Narrative Style / Setting Engine (#/world-forge)
import { createHash, randomUUID } from "node:crypto";
import type { CourseStore } from "./courses";
import type { DungeonStore } from "./dungeons";
import { makeRaid, type Raid } from "./raid";
import type { SchoolStore } from "./schools";
import type { Region, Store } from "./store";

export type NarrativeThemeId =
  | "high_fantasy"
  | "cyberpunk_netrunner"
  | "scifi_starfleet"
  | "steampunk_academy"
  | "cyber_fantasy"
  | "custom_universe";

export interface ThemePalette {
  primary: string;
  secondary: string;
  glow: string;
  badgeBg: string;
  badgeBorder: string;
  bgGradient: string;
}

export interface ThemeLexicon {
  hero: string;
  squad: string;
  boss: string;
  monster: string;
  loot: string;
  dungeon: string;
  arena: string;
  camp: string;
  currency: string;
  xp: string;
  mistakeForge: string;
  merchant: string;
  campfire: string;
}

export interface PlatformNarrativeTheme {
  id: NarrativeThemeId;
  title: string;
  subtitle: string;
  isActive: boolean;
  palette: ThemePalette;
  lexicon: ThemeLexicon;
  narratorTone: string;
  updatedAt: number;
}

export type EntityRank =
  | "minion_swarm"
  | "elite_guardian"
  | "chapter_boss"
  | "world_megaboss";

export type VisualArchetype =
  | "dragon_wyrm"
  | "cyber_daemon"
  | "quantum_leviathan"
  | "clockwork_colossus"
  | "shadow_sphinx"
  | "glitch_swarm";

export type AggressionAi =
  | "balanced_tactician"
  | "berserk_enrage"
  | "shield_regenerator"
  | "swarm_multiplier"
  | "time_warper";

export type WeaknessQuestionKind =
  | "quiz"
  | "matching"
  | "order"
  | "cloze"
  | "explorable";

export interface MonsterPhase {
  hpThresholdPct: number;
  phaseName: string;
  mechanicRule: string;
  damageMultiplier: number;
  weaknessQuestionKind: WeaknessQuestionKind;
}

export interface LootDropRule {
  lootId: string;
  dropChancePct: number;
  minQty: number;
  maxQty: number;
  guaranteedFirstKill: boolean;
}

export interface CustomMonsterBoss {
  id: string;
  courseId: string;
  name: string;
  titleEpithet: string;
  entityRank: EntityRank;
  visualArchetype: VisualArchetype;
  iconEmoji: string;
  auraColor: string;
  scaleFactor: number;
  spawnCount: number;
  baseHp: number;
  armorPct: number;
  turnTimerSec: number;
  aggressionAi: AggressionAi;
  phases: MonsterPhase[];
  battleCry: string;
  lootTable: LootDropRule[];
  createdAt: number;
}

export type LootRarity = "common" | "rare" | "epic" | "legendary" | "mythic";

export type LootCategory =
  | "weapon_artifact"
  | "armor_relic"
  | "consumable_buff"
  | "cyber_implant"
  | "pet_companion"
  | "title_badge";

export type LootStatType =
  | "boss_dmg_pct"
  | "xp_boost_pct"
  | "timer_bonus_sec"
  | "party_shield_hp"
  | "combo_shield"
  | "coin_multiplier";

export interface CustomLootItem {
  id: string;
  name: string;
  rarity: LootRarity;
  category: LootCategory;
  iconEmoji: string;
  statType: LootStatType;
  statValue: number;
  loreDescription: string;
  createdAt: number;
}

export interface WorldForgeStore {
  putTheme(t: PlatformNarrativeTheme): void;
  themeById(id: string): PlatformNarrativeTheme | undefined;
  listThemes(): PlatformNarrativeTheme[];
  activeTheme(): PlatformNarrativeTheme;

  putMonster(m: CustomMonsterBoss): void;
  monsterById(id: string): CustomMonsterBoss | undefined;
  listMonsters(courseId?: string): CustomMonsterBoss[];

  putLoot(l: CustomLootItem): void;
  lootById(id: string): CustomLootItem | undefined;
  listLoot(): CustomLootItem[];
}

export const SEED_NARRATIVE_THEMES: PlatformNarrativeTheme[] = [
  {
    id: "high_fantasy",
    title: "🏰 Фэнтези: Королевство Знаний",
    subtitle: "Рыцарские ордена, древние гримуары, драконы теорем и магические кузницы рун",
    isActive: true,
    palette: {
      primary: "#f59e0b",
      secondary: "#8b5cf6",
      glow: "rgba(245,158,11,0.38)",
      badgeBg: "rgba(245,158,11,0.16)",
      badgeBorder: "rgba(245,158,11,0.45)",
      bgGradient: "linear-gradient(135deg, #0f172a 0%, #1e1b4b 55%, #31102f 100%)",
    },
    lexicon: {
      hero: "Герой-Следопыт",
      squad: "Рыцарский Орден",
      boss: "Архидракон Главы",
      monster: "Бестия Тумана",
      loot: "Трофейная Реликвия",
      dungeon: "Древнее Подземелье",
      arena: "Колизей Доблести",
      camp: "Походный Лагерь",
      currency: "Золотые дублоны",
      xp: "Опыт Мастерства",
      mistakeForge: "Кузница Ошибок",
      merchant: "Караванщик Мудрости",
      campfire: "Костёр Привала",
    },
    narratorTone:
      "Эпический летописец Академии Света: торжественный, вдохновляющий тон рыцарской саги и поиска древней мудрости.",
    updatedAt: 1762300000000,
  },
  {
    id: "cyberpunk_netrunner",
    title: "🦾 Киберпанк: Нейросеть 2099",
    subtitle: "Нетраннеры, взлом квантовых кластеров, демоны-файрволы и нейро-импланты знаний",
    isActive: false,
    palette: {
      primary: "#06b6d4",
      secondary: "#ec4899",
      glow: "rgba(6,182,212,0.42)",
      badgeBg: "rgba(6,182,212,0.16)",
      badgeBorder: "rgba(6,182,212,0.48)",
      bgGradient: "linear-gradient(135deg, #050816 0%, #0f172a 55%, #2e1065 100%)",
    },
    lexicon: {
      hero: "Нетраннер",
      squad: "Кибер-Ячейка",
      boss: "Квантовое ИИ-Ядро",
      monster: "Сторожевой Демон ICE",
      loot: "Нейро-Имплант",
      dungeon: "Серверный Кластер",
      arena: "Неоновый Полигон",
      camp: "Симулятор Матрицы",
      currency: "Крипто-кредиты",
      xp: "Нейро-трафик",
      mistakeForge: "Отладчик Багов",
      merchant: "Подпольный Техно-Дилер",
      campfire: "Станция Перезарядки",
    },
    narratorTone:
      "ИИ-Оператор Синдиката «Нео-Токио 2099»: динамичный кибернетический брифинг с телеметрией и кодовыми протоколами.",
    updatedAt: 1762300000000,
  },
  {
    id: "scifi_starfleet",
    title: "🚀 Космическая Одиссея: Звёздный Флот",
    subtitle: "Звёздные кадеты, экспедиции к пульсарам, космические левиафаны и плазменные реакторы",
    isActive: false,
    palette: {
      primary: "#38bdf8",
      secondary: "#34d399",
      glow: "rgba(56,189,248,0.40)",
      badgeBg: "rgba(56,189,248,0.16)",
      badgeBorder: "rgba(56,189,248,0.45)",
      bgGradient: "linear-gradient(135deg, #020617 0%, #0c4a6e 55%, #064e3b 100%)",
    },
    lexicon: {
      hero: "Звёздный Кадет",
      squad: "Экипаж Крейсера",
      boss: "Астральный Левиафан",
      monster: "Рой Астероидных Дронов",
      loot: "Квантовый Модуль",
      dungeon: "Орбитальный Сектор",
      arena: "Тактический Голодек",
      camp: "Орбитальный Полигон",
      currency: "Энерго-ячейки",
      xp: "Ранг Навигатора",
      mistakeForge: "Лаборатория Калибровки",
      merchant: "Интендант Флота",
      campfire: "Кают-компания Крейсера",
    },
    narratorTone:
      "Бортовой ИИ Флагмана «Аврора-9»: чёткий научно-исследовательский рапорт астронавигатора дальнего космоса.",
    updatedAt: 1762300000000,
  },
  {
    id: "steampunk_academy",
    title: "⚙️ Стимпанк: Академия Механиков",
    subtitle: "Паровые дирижабли, часовые колоссы, эфирные конденсаторы и гильдия изобретателей",
    isActive: false,
    palette: {
      primary: "#fb923c",
      secondary: "#facc15",
      glow: "rgba(251,146,60,0.40)",
      badgeBg: "rgba(251,146,60,0.16)",
      badgeBorder: "rgba(251,146,60,0.45)",
      bgGradient: "linear-gradient(135deg, #1c1917 0%, #431407 55%, #27272a 100%)",
    },
    lexicon: {
      hero: "Инженер-Изобретатель",
      squad: "Цех Воздухоплавателей",
      boss: "Заводной Автоматон",
      monster: "Паровой Голем",
      loot: "Латунный Хронометр",
      dungeon: "Катакомбы Часовой Башни",
      arena: "Испытательный Ангар",
      camp: "Мастерская Шестерён",
      currency: "Медные талеры",
      xp: "Патенты Мастера",
      mistakeForge: "Верстак Переплавки",
      merchant: "Антиквар Механизмов",
      campfire: "Паровой Салон Дирижабля",
    },
    narratorTone:
      "Главный Архивариус Королевского Механического Общества: живой стиль викторианских открытий и инженерных чертежей.",
    updatedAt: 1762300000000,
  },
  {
    id: "cyber_fantasy",
    title: "🔮 Киберфэнтези: Сигнал",
    subtitle: "Эльфы-аниматоры, гномы-программисты и ещё восемь рас-ремёсел против тварей Шума",
    isActive: false,
    palette: {
      primary: "#2DD4BF",
      secondary: "#A78BFA",
      glow: "rgba(45,212,191,0.40)",
      badgeBg: "rgba(45,212,191,0.16)",
      badgeBorder: "rgba(45,212,191,0.48)",
      bgGradient: "linear-gradient(135deg, #0B1020 0%, #13203A 55%, #2A1748 100%)",
    },
    lexicon: {
      hero: "Искатель",
      squad: "Отряд",
      boss: "Повелитель Шума",
      monster: "Глитч",
      loot: "Трофей",
      dungeon: "Подуровень",
      arena: "Полигон",
      camp: "Убежище",
      currency: "Чипы",
      xp: "Искры",
      mistakeForge: "Перековка",
      merchant: "Скупщик",
      campfire: "Очаг",
    },
    narratorTone:
      "Старый фамильяр-архивариус: спокойный, немного ироничный, говорит коротко и хвалит за конкретное. Подробно: docs/design/skins/cyber-fantasy.",
    updatedAt: 1764158400000,
  },
  {
    id: "custom_universe",
    title: "✨ Кастомная Вселенная Автора",
    subtitle: "Авторский мир учителя: собственные названия сущностей, палитра свечения и голос рассказчика",
    isActive: false,
    palette: {
      primary: "#a855f7",
      secondary: "#22d3ee",
      glow: "rgba(168,85,247,0.42)",
      badgeBg: "rgba(168,85,247,0.18)",
      badgeBorder: "rgba(168,85,247,0.50)",
      bgGradient: "linear-gradient(135deg, #090d16 0%, #2e1065 55%, #0f172a 100%)",
    },
    lexicon: {
      hero: "Искатель Истины",
      squad: "Братство Первооткрывателей",
      boss: "Хранитель Врат",
      monster: "Страж Лабиринта",
      loot: "Артефакт Эпохи",
      dungeon: "Чертоги Загадок",
      arena: "Турнирный Зал",
      camp: "Академия Закалки",
      currency: "Кристаллы Света",
      xp: "Искры Мудрости",
      mistakeForge: "Алтарь Ясности",
      merchant: "Хранитель Редкостей",
      campfire: "Очаг Единства",
    },
    narratorTone:
      "Авторский голос Мастера Игры: полностью настраиваемый стиль повествования под уникальную легенду вашего курса.",
    updatedAt: 1762300000000,
  },
];

export const SEED_LOOT_CATALOG: CustomLootItem[] = [
  {
    id: "loot-chronicle-quill",
    name: "Перо Мгновенного Вывода",
    rarity: "common",
    category: "weapon_artifact",
    iconEmoji: "🪶",
    statType: "timer_bonus_sec",
    statValue: 5,
    loreDescription:
      "Зачарованное перо писцов Академии: даёт +5 дополнительных секунд на каждый ход в бою с боссом и спринте Топ-100.",
    createdAt: 1762300100000,
  },
  {
    id: "loot-copper-astrolabe",
    name: "Латунная Астролябия Точности",
    rarity: "common",
    category: "armor_relic",
    iconEmoji: "🧭",
    statType: "xp_boost_pct",
    statValue: 8,
    loreDescription:
      "Старинный прибор навигаторов: повышает получаемый опыт за безошибочные серии на +8%.",
    createdAt: 1762300110000,
  },
  {
    id: "loot-runic-aegis",
    name: "Рунический Щит Общего Знаменателя",
    rarity: "rare",
    category: "armor_relic",
    iconEmoji: "🛡️",
    statType: "party_shield_hp",
    statValue: 25,
    loreDescription:
      "Поглощает одну критическую ошибку в рейде и укрепляет броню всего отряда на +25 ед.",
    createdAt: 1762300120000,
  },
  {
    id: "loot-elixir-hyperfocus",
    name: "Эликсир Кристального Фокуса",
    rarity: "rare",
    category: "consumable_buff",
    iconEmoji: "🧪",
    statType: "combo_shield",
    statValue: 2,
    loreDescription:
      "Сохраняет множитель комбо при двух промахах подряд в Тренировочном Лагере и Подземельях.",
    createdAt: 1762300130000,
  },
  {
    id: "loot-cyber-synapse-mk4",
    name: "Нейро-Синапс «Оверклок МК-IV»",
    rarity: "epic",
    category: "cyber_implant",
    iconEmoji: "🧬",
    statType: "boss_dmg_pct",
    statValue: 18,
    loreDescription:
      "Ускоряет обработку формул и алгоритмов: +18% к урону по боссам при ответе быстрее 10 секунд.",
    createdAt: 1762300140000,
  },
  {
    id: "loot-familiar-cyber-owl",
    name: "Фамильяр: Астральная Кибер-Сова",
    rarity: "epic",
    category: "pet_companion",
    iconEmoji: "🦉",
    statType: "coin_multiplier",
    statValue: 20,
    loreDescription:
      "Верный спутник героя, подсвечивающий ложные дистракторы и приносящий +20% монет из сундуков.",
    createdAt: 1762300150000,
  },
  {
    id: "loot-blade-archimedes",
    name: "Клинок Архимеда: Рычаг Светил",
    rarity: "legendary",
    category: "weapon_artifact",
    iconEmoji: "⚔️",
    statType: "boss_dmg_pct",
    statValue: 30,
    loreDescription:
      "Легендарное оружие геометров: пробивает энергетическую броню боссов и увеличивает урон отряда на +30%.",
    createdAt: 1762300160000,
  },
  {
    id: "loot-crown-omniscient-navigator",
    name: "Корона Всеведущего Навигатора Созвездий",
    rarity: "mythic",
    category: "title_badge",
    iconEmoji: "👑",
    statType: "xp_boost_pct",
    statValue: 45,
    loreDescription:
      "Мифическая регалия гранд-мастеров: дарует золотую ауру в Топ-100, +45% XP и гарантированный пропуск одной фазы ярости босса.",
    createdAt: 1762300170000,
  },
];

export const SEED_MONSTERS_BOSSES: CustomMonsterBoss[] = [
  {
    id: "mob-glitch-gremlins-swarm",
    courseId: "global",
    name: "Рой Глитч-Гремлинов Деления",
    titleEpithet: "Исказители Запятых и Остатков",
    entityRank: "minion_swarm",
    visualArchetype: "glitch_swarm",
    iconEmoji: "👾",
    auraColor: "#22d3ee",
    scaleFactor: 0.85,
    spawnCount: 6,
    baseHp: 240,
    armorPct: 10,
    turnTimerSec: 20,
    aggressionAi: "swarm_multiplier",
    phases: [
      {
        hpThresholdPct: 100,
        phaseName: "Фаза 1: Синхронный Шум",
        mechanicRule:
          "Атакуют стаей по 6 особей; быстрый устный счёт уничтожает сразу двух гремлинов за ход.",
        damageMultiplier: 1.0,
        weaknessQuestionKind: "quiz",
      },
      {
        hpThresholdPct: 50,
        phaseName: "Фаза 2: Деление Роя",
        mechanicRule:
          "При ошибке в знаке гремлин пытается раздвоиться — используйте механику сопоставления (Matching).",
        damageMultiplier: 1.2,
        weaknessQuestionKind: "matching",
      },
    ],
    battleCry: "«Мы перемешаем числители со знаменателями и сдвинем запятую на три разряда!»",
    lootTable: [
      {
        lootId: "loot-chronicle-quill",
        dropChancePct: 65,
        minQty: 1,
        maxQty: 2,
        guaranteedFirstKill: true,
      },
      {
        lootId: "loot-copper-astrolabe",
        dropChancePct: 45,
        minQty: 1,
        maxQty: 1,
        guaranteedFirstKill: false,
      },
    ],
    createdAt: 1762300200000,
  },
  {
    id: "mob-shadow-sphinx-paradox",
    courseId: "global",
    name: "Теневой Сфинкс Парадоксов",
    titleEpithet: "Хранитель Логических Тупиков",
    entityRank: "elite_guardian",
    visualArchetype: "shadow_sphinx",
    iconEmoji: "🦁",
    auraColor: "#a855f7",
    scaleFactor: 1.15,
    spawnCount: 2,
    baseHp: 520,
    armorPct: 22,
    turnTimerSec: 25,
    aggressionAi: "balanced_tactician",
    phases: [
      {
        hpThresholdPct: 100,
        phaseName: "Фаза 1: Загадка Трёх Врат",
        mechanicRule: "Проверяет знание необходимых и достаточных условий теорем.",
        damageMultiplier: 1.1,
        weaknessQuestionKind: "cloze",
      },
      {
        hpThresholdPct: 45,
        phaseName: "Фаза 2: Зеркальный Лабиринт",
        mechanicRule:
          "Меняет местами шаги доказательства — требуется точная сборка цепочки (Order).",
        damageMultiplier: 1.35,
        weaknessQuestionKind: "order",
      },
    ],
    battleCry: "«Назови инвариант до того, как песок в моих часах обратится в тень!»",
    lootTable: [
      {
        lootId: "loot-runic-aegis",
        dropChancePct: 50,
        minQty: 1,
        maxQty: 1,
        guaranteedFirstKill: true,
      },
      {
        lootId: "loot-elixir-hyperfocus",
        dropChancePct: 40,
        minQty: 1,
        maxQty: 2,
        guaranteedFirstKill: false,
      },
    ],
    createdAt: 1762300210000,
  },
  {
    id: "mob-clockwork-colossus-vieta",
    courseId: "global",
    name: "Часовой Колосс Виета",
    titleEpithet: "Паровой Автоматон Корней и Квадратов",
    entityRank: "chapter_boss",
    visualArchetype: "clockwork_colossus",
    iconEmoji: "🤖",
    auraColor: "#f59e0b",
    scaleFactor: 1.3,
    spawnCount: 1,
    baseHp: 900,
    armorPct: 30,
    turnTimerSec: 28,
    aggressionAi: "shield_regenerator",
    phases: [
      {
        hpThresholdPct: 100,
        phaseName: "Фаза 1: Латунный Панцирь",
        mechanicRule:
          "Броня снижает базовый урон на 30%, пока не подобрана сумма и произведение корней.",
        damageMultiplier: 1.0,
        weaknessQuestionKind: "matching",
      },
      {
        hpThresholdPct: 66,
        phaseName: "Фаза 2: Выброс Перегретого Пара",
        mechanicRule: "Регенерирует 40 HP щита при медленном ответе (>15 сек).",
        damageMultiplier: 1.25,
        weaknessQuestionKind: "cloze",
      },
      {
        hpThresholdPct: 33,
        phaseName: "Фаза 3: Маятник Овердрайва",
        mechanicRule:
          "Финальный блиц: уязвим к пошаговому алгоритму разложения на множители.",
        damageMultiplier: 1.5,
        weaknessQuestionKind: "order",
      },
    ],
    battleCry:
      "«Мои шестерни вращаются по законам дискриминанта — ни один неверный корень не пройдёт!»",
    lootTable: [
      {
        lootId: "loot-runic-aegis",
        dropChancePct: 55,
        minQty: 1,
        maxQty: 1,
        guaranteedFirstKill: true,
      },
      {
        lootId: "loot-cyber-synapse-mk4",
        dropChancePct: 32,
        minQty: 1,
        maxQty: 1,
        guaranteedFirstKill: false,
      },
      {
        lootId: "loot-chronicle-quill",
        dropChancePct: 70,
        minQty: 1,
        maxQty: 3,
        guaranteedFirstKill: false,
      },
    ],
    createdAt: 1762300220000,
  },
  {
    id: "mob-cyber-daemon-recursion",
    courseId: "global",
    name: "Кибер-Демон Бесконечной Рекурсии",
    titleEpithet: "Владыка Переполнения Стека O(2^n)",
    entityRank: "chapter_boss",
    visualArchetype: "cyber_daemon",
    iconEmoji: "👹",
    auraColor: "#ec4899",
    scaleFactor: 1.35,
    spawnCount: 1,
    baseHp: 1150,
    armorPct: 25,
    turnTimerSec: 22,
    aggressionAi: "time_warper",
    phases: [
      {
        hpThresholdPct: 100,
        phaseName: "Фаза 1: Захват Потока",
        mechanicRule:
          "Сжимает таймер хода на 4 секунды, если не указан базовый случай рекурсии.",
        damageMultiplier: 1.15,
        weaknessQuestionKind: "order",
      },
      {
        hpThresholdPct: 60,
        phaseName: "Фаза 2: Квантовое Ветвление",
        mechanicRule:
          "Создаёт 3 фантомных процесса — сопоставьте сложность алгоритмов O(log n), O(n), O(n^2).",
        damageMultiplier: 1.35,
        weaknessQuestionKind: "matching",
      },
      {
        hpThresholdPct: 25,
        phaseName: "Фаза 3: Аварийный Дамп Ядра",
        mechanicRule:
          "Двойной урон по боссу при безошибочном заполнении пропусков в коде (Cloze).",
        damageMultiplier: 1.65,
        weaknessQuestionKind: "cloze",
      },
    ],
    battleCry:
      "«Ваш стек вызовов никогда не достигнет базового случая! Добро пожаловать в вечный цикл!»",
    lootTable: [
      {
        lootId: "loot-cyber-synapse-mk4",
        dropChancePct: 48,
        minQty: 1,
        maxQty: 1,
        guaranteedFirstKill: true,
      },
      {
        lootId: "loot-familiar-cyber-owl",
        dropChancePct: 35,
        minQty: 1,
        maxQty: 1,
        guaranteedFirstKill: false,
      },
      {
        lootId: "loot-blade-archimedes",
        dropChancePct: 18,
        minQty: 1,
        maxQty: 1,
        guaranteedFirstKill: false,
      },
    ],
    createdAt: 1762300230000,
  },
  {
    id: "mob-dragon-wyrm-proportionality",
    courseId: "global",
    name: "Архидракон Золотого Сечения",
    titleEpithet: "Крылатый Суверен Пропорций и Рядов",
    entityRank: "world_megaboss",
    visualArchetype: "dragon_wyrm",
    iconEmoji: "🐉",
    auraColor: "#ef4444",
    scaleFactor: 1.5,
    spawnCount: 1,
    baseHp: 1600,
    armorPct: 35,
    turnTimerSec: 30,
    aggressionAi: "berserk_enrage",
    phases: [
      {
        hpThresholdPct: 100,
        phaseName: "Фаза 1: Чешуя Гармонических Дробей",
        mechanicRule:
          "Требует приведения дробей к общему знаменателю для пробития чешуи.",
        damageMultiplier: 1.1,
        weaknessQuestionKind: "quiz",
      },
      {
        hpThresholdPct: 66,
        phaseName: "Фаза 2: Огненная Спираль Фибоначчи",
        mechanicRule:
          "Босс взмывает над ареной — работают только точные сопоставления формул и графиков.",
        damageMultiplier: 1.4,
        weaknessQuestionKind: "matching",
      },
      {
        hpThresholdPct: 30,
        phaseName: "Фаза 3: Ярость Сверхновой (<30% HP)",
        mechanicRule:
          "Режим Берсерка: атака босса максимальна, но точная сборка доказательства наносит x2.5 критического урона!",
        damageMultiplier: 1.8,
        weaknessQuestionKind: "order",
      },
    ],
    battleCry:
      "«Склонитесь перед совершенством пропорции! Лишь тот, чья логика безупречна, устоит в пламени!»",
    lootTable: [
      {
        lootId: "loot-blade-archimedes",
        dropChancePct: 42,
        minQty: 1,
        maxQty: 1,
        guaranteedFirstKill: true,
      },
      {
        lootId: "loot-crown-omniscient-navigator",
        dropChancePct: 15,
        minQty: 1,
        maxQty: 1,
        guaranteedFirstKill: false,
      },
      {
        lootId: "loot-familiar-cyber-owl",
        dropChancePct: 40,
        minQty: 1,
        maxQty: 1,
        guaranteedFirstKill: false,
      },
    ],
    createdAt: 1762300240000,
  },
  {
    id: "mob-quantum-leviathan-singularity",
    courseId: "global",
    name: "Квантовый Левиафан Сингулярности",
    titleEpithet: "Мега-Босс Олимпиадного Горизонта Событий",
    entityRank: "world_megaboss",
    visualArchetype: "quantum_leviathan",
    iconEmoji: "🐋",
    auraColor: "#38bdf8",
    scaleFactor: 1.6,
    spawnCount: 1,
    baseHp: 2000,
    armorPct: 40,
    turnTimerSec: 35,
    aggressionAi: "time_warper",
    phases: [
      {
        hpThresholdPct: 100,
        phaseName: "Фаза 1: Гравитационная Линза",
        mechanicRule: "Искривляет условия задач: проверяйте размерности и граничные случаи.",
        damageMultiplier: 1.2,
        weaknessQuestionKind: "cloze",
      },
      {
        hpThresholdPct: 65,
        phaseName: "Фаза 2: Суперпозиция Состояний",
        mechanicRule: "Одновременно активны две учебные механики (Matching + Order).",
        damageMultiplier: 1.5,
        weaknessQuestionKind: "matching",
      },
      {
        hpThresholdPct: 30,
        phaseName: "Фаза 3: Коллапс Волновой Функции",
        mechanicRule:
          "Финальный рубеж: каждый точный ответ всего отряда вызывает цепной резонанс и дроп мифических реликвий.",
        damageMultiplier: 2.0,
        weaknessQuestionKind: "explorable",
      },
    ],
    battleCry:
      "«За горизонтом событий классические шаблоны бессильны — докажите теорему в общем виде!»",
    lootTable: [
      {
        lootId: "loot-crown-omniscient-navigator",
        dropChancePct: 28,
        minQty: 1,
        maxQty: 1,
        guaranteedFirstKill: true,
      },
      {
        lootId: "loot-blade-archimedes",
        dropChancePct: 45,
        minQty: 1,
        maxQty: 1,
        guaranteedFirstKill: true,
      },
      {
        lootId: "loot-cyber-synapse-mk4",
        dropChancePct: 60,
        minQty: 1,
        maxQty: 2,
        guaranteedFirstKill: false,
      },
    ],
    createdAt: 1762300250000,
  },
];

export function memWorldForgeStore(): WorldForgeStore {
  const themes = new Map<string, PlatformNarrativeTheme>();
  const monsters = new Map<string, CustomMonsterBoss>();
  const loot = new Map<string, CustomLootItem>();

  for (const t of SEED_NARRATIVE_THEMES) {
    themes.set(t.id, structuredClone(t));
  }
  for (const m of SEED_MONSTERS_BOSSES) {
    monsters.set(m.id, structuredClone(m));
  }
  for (const l of SEED_LOOT_CATALOG) {
    loot.set(l.id, structuredClone(l));
  }

  return {
    putTheme: (t) => {
      themes.set(t.id, structuredClone(t));
    },
    themeById: (id) => {
      const found = themes.get(id);
      return found ? structuredClone(found) : undefined;
    },
    listThemes: () => [...themes.values()].map((x) => structuredClone(x)),
    activeTheme: () => {
      const act = [...themes.values()].find((x) => x.isActive) ?? themes.get("high_fantasy") ?? SEED_NARRATIVE_THEMES[0]!;
      return structuredClone(act);
    },

    putMonster: (m) => {
      monsters.set(m.id, structuredClone(m));
    },
    monsterById: (id) => {
      const found = monsters.get(id);
      return found ? structuredClone(found) : undefined;
    },
    listMonsters: (courseId) => {
      const all = [...monsters.values()].sort((a, b) => a.createdAt - b.createdAt);
      if (!courseId || courseId === "all") return all.map((x) => structuredClone(x));
      return all
        .filter((x) => x.courseId === courseId || x.courseId === "global")
        .map((x) => structuredClone(x));
    },

    putLoot: (l) => {
      loot.set(l.id, structuredClone(l));
    },
    lootById: (id) => {
      const found = loot.get(id);
      return found ? structuredClone(found) : undefined;
    },
    listLoot: () =>
      [...loot.values()]
        .sort((a, b) => a.createdAt - b.createdAt)
        .map((x) => structuredClone(x)),
  };
}

export function getWorldForgeOverview(wf: WorldForgeStore, courseId?: string) {
  const themes = wf.listThemes();
  const activeTheme = wf.activeTheme();
  const monsters = wf.listMonsters(courseId);
  const lootCatalog = wf.listLoot();

  const totalBosses = monsters.filter(
    (m) => m.entityRank === "chapter_boss" || m.entityRank === "world_megaboss",
  ).length;
  const totalSwarmUnits = monsters.reduce((acc, m) => acc + Math.max(1, m.spawnCount), 0);
  const mythicAndLegendaryCount = lootCatalog.filter(
    (l) => l.rarity === "mythic" || l.rarity === "legendary",
  ).length;

  return {
    activeTheme,
    themes,
    monsters,
    lootCatalog,
    stats: {
      totalThemes: themes.length,
      activeThemeId: activeTheme.id,
      totalMonsters: monsters.length,
      totalBosses,
      totalSwarmUnits,
      totalLootItems: lootCatalog.length,
      mythicAndLegendaryCount,
    },
  };
}

const VALID_THEME_IDS: readonly NarrativeThemeId[] = [
  "high_fantasy",
  "cyberpunk_netrunner",
  "scifi_starfleet",
  "steampunk_academy",
  "cyber_fantasy",
  "custom_universe",
];

type OptionalFields<T> = { [K in keyof T]?: T[K] | undefined };

export function activateNarrativeTheme(
  wf: WorldForgeStore,
  input: {
    themeId: string;
    title?: string | undefined;
    subtitle?: string | undefined;
    narratorTone?: string | undefined;
    palette?: OptionalFields<ThemePalette> | undefined;
    lexicon?: OptionalFields<ThemeLexicon> | undefined;
    customPatch?: {
      title?: string | undefined;
      subtitle?: string | undefined;
      narratorTone?: string | undefined;
      palette?: OptionalFields<ThemePalette> | undefined;
      lexicon?: OptionalFields<ThemeLexicon> | undefined;
    } | undefined;
  },
): { ok: true; activeTheme: PlatformNarrativeTheme; themes: PlatformNarrativeTheme[] } | { error: string } {
  const themeId = input.themeId as NarrativeThemeId;
  if (!VALID_THEME_IDS.includes(themeId)) {
    return { error: "INVALID_THEME_ID" };
  }
  const target = wf.themeById(themeId);
  if (!target) {
    return { error: "THEME_NOT_FOUND" };
  }

  const patch = input.customPatch ?? input;
  const now = Date.now();
  const allThemes = wf.listThemes();
  for (const t of allThemes) {
    if (t.id === themeId) {
      const updated: PlatformNarrativeTheme = {
        ...t,
        isActive: true,
        title: patch?.title?.trim() || t.title,
        subtitle: patch?.subtitle?.trim() || t.subtitle,
        narratorTone: patch?.narratorTone?.trim() || t.narratorTone,
        palette: {
          ...t.palette,
          ...Object.fromEntries(Object.entries(patch?.palette ?? {}).filter(([, v]) => typeof v === "string" && v.trim() !== "")),
        },
        lexicon: {
          ...t.lexicon,
          ...Object.fromEntries(Object.entries(patch?.lexicon ?? {}).filter(([, v]) => typeof v === "string" && v.trim() !== "")),
        },
        updatedAt: now,
      };
      wf.putTheme(updated);
    } else if (t.isActive) {
      wf.putTheme({ ...t, isActive: false, updatedAt: now });
    }
  }

  return {
    ok: true,
    activeTheme: wf.activeTheme(),
    themes: wf.listThemes(),
  };
}

const VALID_RANKS: readonly EntityRank[] = [
  "minion_swarm",
  "elite_guardian",
  "chapter_boss",
  "world_megaboss",
];

const VALID_ARCHETYPES: readonly VisualArchetype[] = [
  "dragon_wyrm",
  "cyber_daemon",
  "quantum_leviathan",
  "clockwork_colossus",
  "shadow_sphinx",
  "glitch_swarm",
];

const VALID_AI: readonly AggressionAi[] = [
  "balanced_tactician",
  "berserk_enrage",
  "shield_regenerator",
  "swarm_multiplier",
  "time_warper",
];

const VALID_WEAKNESS: readonly WeaknessQuestionKind[] = [
  "quiz",
  "matching",
  "order",
  "cloze",
  "explorable",
];

export function saveCustomMonsterBoss(
  wf: WorldForgeStore,
  input: OptionalFields<CustomMonsterBoss> & { name?: string | undefined; title?: string | undefined },
): { ok: true; monster: CustomMonsterBoss } | { error: string } {
  const name = String(input.name ?? input.title ?? "").trim();
  if (!name) return { error: "MONSTER_NAME_REQUIRED" };

  const id = String(input.id ?? "").trim() || `mob-custom-${randomUUID().slice(0, 8)}`;
  const existing = wf.monsterById(id);

  const entityRank: EntityRank = VALID_RANKS.includes(input.entityRank as EntityRank)
    ? (input.entityRank as EntityRank)
    : existing?.entityRank ?? "chapter_boss";

  const visualArchetype: VisualArchetype = VALID_ARCHETYPES.includes(
    input.visualArchetype as VisualArchetype,
  )
    ? (input.visualArchetype as VisualArchetype)
    : existing?.visualArchetype ?? "dragon_wyrm";

  const aggressionAi: AggressionAi = VALID_AI.includes(input.aggressionAi as AggressionAi)
    ? (input.aggressionAi as AggressionAi)
    : existing?.aggressionAi ?? "balanced_tactician";

  const spawnCount = Math.max(1, Math.min(20, Math.round(Number(input.spawnCount ?? existing?.spawnCount ?? 1))));
  const baseHp = Math.max(50, Math.min(20000, Math.round(Number(input.baseHp ?? existing?.baseHp ?? 600))));
  const armorPct = Math.max(0, Math.min(85, Math.round(Number(input.armorPct ?? existing?.armorPct ?? 20))));
  const turnTimerSec = Math.max(8, Math.min(120, Math.round(Number(input.turnTimerSec ?? existing?.turnTimerSec ?? 25))));
  const scaleFactor = Math.max(0.6, Math.min(2.0, Number(input.scaleFactor ?? existing?.scaleFactor ?? 1.2)));

  const rawPhases = Array.isArray(input.phases) && input.phases.length > 0
    ? input.phases
    : existing?.phases ?? [
        {
          hpThresholdPct: 100,
          phaseName: "Фаза 1: Боевой Авангард",
          mechanicRule: "Базовая защита босса — атакуйте точными ответами по теме.",
          damageMultiplier: 1.0,
          weaknessQuestionKind: "quiz" as WeaknessQuestionKind,
        },
      ];

  const phases: MonsterPhase[] = rawPhases
    .map((p, idx) => ({
      hpThresholdPct: Math.max(5, Math.min(100, Math.round(Number(p.hpThresholdPct ?? (idx === 0 ? 100 : 50))))),
      phaseName: String(p.phaseName ?? `Фаза ${idx + 1}`).trim() || `Фаза ${idx + 1}`,
      mechanicRule: String(p.mechanicRule ?? "Атака по уязвимости босса").trim(),
      damageMultiplier: Math.max(0.5, Math.min(4.0, Number(p.damageMultiplier ?? 1.0))),
      weaknessQuestionKind: VALID_WEAKNESS.includes(p.weaknessQuestionKind as WeaknessQuestionKind)
        ? (p.weaknessQuestionKind as WeaknessQuestionKind)
        : "quiz",
    }))
    .sort((a, b) => b.hpThresholdPct - a.hpThresholdPct);

  const rawLoot = Array.isArray(input.lootTable)
    ? input.lootTable
    : existing?.lootTable ?? [
        {
          lootId: "loot-chronicle-quill",
          dropChancePct: 60,
          minQty: 1,
          maxQty: 2,
          guaranteedFirstKill: true,
        },
      ];

  const lootTable: LootDropRule[] = rawLoot
    .filter((r) => r && String(r.lootId ?? "").trim())
    .map((r) => {
      const minQty = Math.max(1, Math.min(10, Math.round(Number(r.minQty ?? 1))));
      const maxQty = Math.max(minQty, Math.min(20, Math.round(Number(r.maxQty ?? minQty))));
      return {
        lootId: String(r.lootId).trim(),
        dropChancePct: Math.max(1, Math.min(100, Math.round(Number(r.dropChancePct ?? 50)))),
        minQty,
        maxQty,
        guaranteedFirstKill: Boolean(r.guaranteedFirstKill),
      };
    });

  const monster: CustomMonsterBoss = {
    id,
    courseId: String(input.courseId ?? existing?.courseId ?? "global").trim() || "global",
    name,
    titleEpithet: String(input.titleEpithet ?? existing?.titleEpithet ?? "Страж Учебного Рубежа").trim(),
    entityRank,
    visualArchetype,
    iconEmoji: String(input.iconEmoji ?? existing?.iconEmoji ?? "🐉").trim() || "🐉",
    auraColor: String(input.auraColor ?? existing?.auraColor ?? "#f59e0b").trim() || "#f59e0b",
    scaleFactor,
    spawnCount,
    baseHp,
    armorPct,
    turnTimerSec,
    aggressionAi,
    phases,
    battleCry:
      String(
        input.battleCry ??
          existing?.battleCry ??
          "«Только безупречное знание теории пробьёт мою защиту!»",
      ).trim(),
    lootTable,
    createdAt: existing?.createdAt ?? Date.now(),
  };

  wf.putMonster(monster);
  return { ok: true, monster };
}

const VALID_RARITIES: readonly LootRarity[] = [
  "common",
  "rare",
  "epic",
  "legendary",
  "mythic",
];

const VALID_CATEGORIES: readonly LootCategory[] = [
  "weapon_artifact",
  "armor_relic",
  "consumable_buff",
  "cyber_implant",
  "pet_companion",
  "title_badge",
];

const VALID_STAT_TYPES: readonly LootStatType[] = [
  "boss_dmg_pct",
  "xp_boost_pct",
  "timer_bonus_sec",
  "party_shield_hp",
  "combo_shield",
  "coin_multiplier",
];

export function saveCustomLootItem(
  wf: WorldForgeStore,
  input: Partial<CustomLootItem> & { name?: string },
): { ok: true; lootItem: CustomLootItem } | { error: string } {
  const name = String(input.name ?? "").trim();
  if (!name) return { error: "LOOT_NAME_REQUIRED" };

  const id = String(input.id ?? "").trim() || `loot-custom-${randomUUID().slice(0, 8)}`;
  const existing = wf.lootById(id);

  const rarity: LootRarity = VALID_RARITIES.includes(input.rarity as LootRarity)
    ? (input.rarity as LootRarity)
    : existing?.rarity ?? "rare";

  const category: LootCategory = VALID_CATEGORIES.includes(input.category as LootCategory)
    ? (input.category as LootCategory)
    : existing?.category ?? "weapon_artifact";

  const statType: LootStatType = VALID_STAT_TYPES.includes(input.statType as LootStatType)
    ? (input.statType as LootStatType)
    : existing?.statType ?? "boss_dmg_pct";

  const statValue = Math.max(1, Math.min(500, Math.round(Number(input.statValue ?? existing?.statValue ?? 15))));

  const lootItem: CustomLootItem = {
    id,
    name,
    rarity,
    category,
    iconEmoji: String(input.iconEmoji ?? existing?.iconEmoji ?? "💎").trim() || "💎",
    statType,
    statValue,
    loreDescription:
      String(
        input.loreDescription ??
          existing?.loreDescription ??
          "Редкий трофей из Кузницы Миров, усиливающий боевые и учебные характеристики героя.",
      ).trim(),
    createdAt: existing?.createdAt ?? Date.now(),
  };

  wf.putLoot(lootItem);
  return { ok: true, lootItem };
}

function deterministicFloat(seed: string): number {
  const h = createHash("sha256").update(seed).digest();
  const u32 = h.readUInt32BE(0);
  return u32 / 0xffffffff;
}

export function simulateMonsterDrops(
  wf: WorldForgeStore,
  monsterId: string,
  killsCount = 10,
  seedStr = "saitory-sim-v1",
) {
  const monster = wf.monsterById(monsterId);
  if (!monster) return { error: "MONSTER_NOT_FOUND" as const };

  const kills = Math.max(1, Math.min(50, Math.round(Number(killsCount) || 10)));
  const lootCatalogMap = new Map(wf.listLoot().map((l) => [l.id, l]));

  // Swarm bonus: each extra minion in a wave slightly boosts drop quantity / chance (+3% per extra unit up to +25%)
  const swarmChanceBonusPct = Math.min(25, Math.max(0, (monster.spawnCount - 1) * 3));

  const itemTotals = new Map<
    string,
    {
      lootId: string;
      name: string;
      iconEmoji: string;
      rarity: LootRarity;
      category: LootCategory;
      statType: LootStatType;
      statValue: number;
      dropChancePct: number;
      timesDropped: number;
      totalQuantity: number;
      guaranteedFirstKillTriggered: boolean;
    }
  >();

  for (const rule of monster.lootTable) {
    const item = lootCatalogMap.get(rule.lootId) ?? {
      id: rule.lootId,
      name: rule.lootId,
      rarity: "rare" as LootRarity,
      category: "weapon_artifact" as LootCategory,
      iconEmoji: "🎁",
      statType: "xp_boost_pct" as LootStatType,
      statValue: 10,
      loreDescription: "",
      createdAt: 0,
    };
    itemTotals.set(rule.lootId, {
      lootId: rule.lootId,
      name: item.name,
      iconEmoji: item.iconEmoji,
      rarity: item.rarity,
      category: item.category,
      statType: item.statType,
      statValue: item.statValue,
      dropChancePct: Math.min(100, rule.dropChancePct + swarmChanceBonusPct),
      timesDropped: 0,
      totalQuantity: 0,
      guaranteedFirstKillTriggered: false,
    });
  }

  const rarityBreakdown: Record<LootRarity, number> = {
    common: 0,
    rare: 0,
    epic: 0,
    legendary: 0,
    mythic: 0,
  };

  const killLog: {
    killNumber: number;
    itemsDropped: {
      lootId: string;
      name: string;
      iconEmoji: string;
      rarity: LootRarity;
      qty: number;
    }[];
  }[] = [];

  let totalItemsAcrossKills = 0;
  let totalStatPowerAcrossKills = 0;

  for (let k = 1; k <= kills; k++) {
    const droppedThisKill: {
      lootId: string;
      name: string;
      iconEmoji: string;
      rarity: LootRarity;
      qty: number;
    }[] = [];

    for (const rule of monster.lootTable) {
      const agg = itemTotals.get(rule.lootId)!;
      const isGuaranteed = k === 1 && rule.guaranteedFirstKill;
      const rollPct = deterministicFloat(`${seedStr}|${monster.id}|kill:${k}|loot:${rule.lootId}`) * 100;
      const effectiveChance = Math.min(100, rule.dropChancePct + swarmChanceBonusPct);

      if (isGuaranteed || rollPct <= effectiveChance) {
        const qtyRoll = deterministicFloat(`${seedStr}|qty|${monster.id}|${k}|${rule.lootId}`);
        const baseSpan = Math.max(0, rule.maxQty - rule.minQty);
        const swarmExtraQty = monster.spawnCount >= 4 && qtyRoll > 0.6 ? 1 : 0;
        const qty = rule.minQty + Math.floor(qtyRoll * (baseSpan + 1)) + swarmExtraQty;

        agg.timesDropped += 1;
        agg.totalQuantity += qty;
        if (isGuaranteed) agg.guaranteedFirstKillTriggered = true;

        rarityBreakdown[agg.rarity] = (rarityBreakdown[agg.rarity] ?? 0) + qty;
        totalItemsAcrossKills += qty;
        totalStatPowerAcrossKills += qty * agg.statValue;

        droppedThisKill.push({
          lootId: rule.lootId,
          name: agg.name,
          iconEmoji: agg.iconEmoji,
          rarity: agg.rarity,
          qty,
        });
      }
    }

    killLog.push({
      killNumber: k,
      itemsDropped: droppedThisKill,
    });
  }

  return {
    monsterId: monster.id,
    monsterName: monster.name,
    entityRank: monster.entityRank,
    spawnCount: monster.spawnCount,
    swarmChanceBonusPct,
    killsSimulated: kills,
    dropsByItem: [...itemTotals.values()],
    rarityBreakdown,
    killLog,
    expectedValuePerEncounter: {
      avgItemsPerKill: Math.round((totalItemsAcrossKills / kills) * 100) / 100,
      avgStatPowerPerKill: Math.round((totalStatPowerAcrossKills / kills) * 10) / 10,
      firstKillGuaranteedCount: monster.lootTable.filter((r) => r.guaranteedFirstKill).length,
    },
  };
}

const ARCHETYPE_TO_CREATURE_ID: Record<VisualArchetype, string> = {
  dragon_wyrm: "manticore",
  cyber_daemon: "shifter-road",
  quantum_leviathan: "gate-guardian",
  clockwork_colossus: "rumblefoot",
  shadow_sphinx: "inkspinner",
  glitch_swarm: "gold-ants",
};

export function spawnMonsterIntoRaid(
  wf: WorldForgeStore,
  monsterId: string,
  deps: {
    userId: string;
    userRegion?: Region | undefined;
    store: Store;
    schools: SchoolStore;
    courses: CourseStore;
    dungeons: DungeonStore;
  },
): { ok: true; raid: Raid; raidUrl: string; monster: CustomMonsterBoss } | { error: string } {
  const monster = wf.monsterById(monsterId);
  if (!monster) return { error: "MONSTER_NOT_FOUND" };

  const now = Date.now();
  const creatureId = ARCHETYPE_TO_CREATURE_ID[monster.visualArchetype] ?? "manticore";

  // Find or create a school + class so the user (whether teacher or student) can immediately open #/raid/:raidId
  let st = deps.schools.schoolStudentByUserId(deps.userId);
  let schoolId = st?.schoolId;
  let classId = st?.classId;

  if (!schoolId || !classId) {
    const roles = deps.store.rolesOf(deps.userId);
    const teacherScopeSid = roles
      .map((r) => (r.scope as { schoolId?: string })?.schoolId)
      .find(Boolean);
    if (teacherScopeSid) {
      schoolId = teacherScopeSid;
      const existingClasses = deps.schools.classGroupsOfSchool(schoolId);
      if (existingClasses.length > 0) {
        classId = existingClasses[0]!.id;
      }
    }
  }

  if (!schoolId) {
    schoolId = "school-world-forge";
    if (!deps.schools.schoolById(schoolId)) {
      deps.schools.putSchool({
        id: schoolId,
        name: "Академия кузницы миров",
        region: deps.userRegion ?? "eu",
        contractFlags: { demo: true, homeWebAccess: true },
        createdAt: now,
      });
    }
  }

  // Pick a courseId
  const allCourses = deps.courses.catalog();
  const courseId =
    (monster.courseId !== "global" ? monster.courseId : allCourses[0]?.id) ??
    "course-world-forge-default";

  if (!classId) {
    classId = "class-world-forge-raiders";
    const existingClass = deps.schools.classGroupById(classId);
    deps.schools.putClassGroup({
      id: classId,
      schoolId,
      name: "Гвардия Охотников на Боссов",
      teacherIds: [deps.userId],
      courseIds: [...new Set([...(existingClass?.courseIds ?? []), courseId])],
    });
  }

  if (!st) {
    deps.schools.putSchoolStudent({
      userId: deps.userId,
      schoolId,
      classId,
      ageBand: 16,
      firstLoginCodeHash: null,
      firstLoginExpiresAt: null,
    });
  }

  const questions = [
    {
      id: `wf-q1-${monster.id}`,
      prompt: `[${monster.name} · ${monster.phases[0]?.phaseName ?? "Фаза 1"}] Вычислите точную сумму дробей 3/8 + 5/12 для пробития энергетического щита (${monster.armorPct}% брони):`,
      options: ["19/24", "8/20", "15/24", "11/12"],
      correct: 0,
      hard: false,
      lessonOrdinal: 1,
      lessonId: null,
      source: "teacher" as const,
    },
    {
      id: `wf-q2-${monster.id}`,
      prompt: `[${monster.name} · Уязвимость: ${monster.phases[0]?.weaknessQuestionKind ?? "quiz"}] Найдите корень линейного уравнения 4(x - 2) = 2x + 6:`,
      options: ["x = 7", "x = 5", "x = 4", "x = 8"],
      correct: 0,
      hard: false,
      lessonOrdinal: 1,
      lessonId: null,
      source: "teacher" as const,
    },
    {
      id: `wf-q3-${monster.id}`,
      prompt: `[${monster.name} · ${monster.phases[1]?.phaseName ?? "Фаза 2"}] По теореме Виета для уравнения x² - 9x + 20 = 0 укажите корни x₁ и x₂:`,
      options: ["4 и 5", "-4 и -5", "2 и 10", "3 и 6"],
      correct: 0,
      hard: true,
      lessonOrdinal: 2,
      lessonId: null,
      source: "teacher" as const,
    },
    {
      id: `wf-q4-${monster.id}`,
      prompt: `[${monster.name} · Контратака Роя x${monster.spawnCount}] Какова временная сложность бинарного поиска в отсортированном массиве из N элементов?`,
      options: ["O(log N)", "O(N)", "O(N log N)", "O(N²)"],
      correct: 0,
      hard: true,
      lessonOrdinal: 2,
      lessonId: null,
      source: "teacher" as const,
    },
    {
      id: `wf-q5-${monster.id}`,
      prompt: `[${monster.name} · ${monster.phases[monster.phases.length - 1]?.phaseName ?? "Финальная Фаза"}] Чему равна производная функции f(x) = 3x⁴ - 6x² + 11 в точке x = 1?`,
      options: ["0", "12", "-6", "6"],
      correct: 0,
      hard: true,
      lessonOrdinal: 3,
      lessonId: null,
      source: "teacher" as const,
    },
    {
      id: `wf-q6-${monster.id}`,
      prompt: `[${monster.name} · Финальный Удар по Боссу (${monster.baseHp} HP)] Если масштаб карты 1:50 000, какому реальному расстоянию соответствует отрезок 4 см?`,
      options: ["2 км", "200 м", "5 км", "0.5 км"],
      correct: 0,
      hard: true,
      lessonOrdinal: 3,
      lessonId: null,
      source: "teacher" as const,
    },
  ];

  const raidId = `raid-wf-${monster.id.replace(/[^a-z0-9-]/gi, "").slice(0, 18)}-${randomUUID().slice(0, 4)}`;
  const built = makeRaid(
    {
      id: raidId,
      schoolId,
      classId,
      courseId,
      creatureId,
      title: `${monster.iconEmoji} ${monster.name} — ${monster.titleEpithet}`,
      opensAt: now - 3600_000,
      closesAt: now + 14 * 86400_000,
      createdByUserId: deps.userId,
      now,
    },
    questions,
  );

  if ("error" in built) {
    return { error: built.error };
  }

  const raidWithCustomBossName: Raid = {
    ...built,
    bossName: `${monster.iconEmoji} ${monster.name}${monster.spawnCount > 1 ? ` (x${monster.spawnCount})` : ""}`,
  };
  deps.dungeons.raids.putRaid(raidWithCustomBossName);

  // Also mirror into any other classes of the school so demo students in the school see it immediately in #/raid
  for (const cg of deps.schools.classGroupsOfSchool(schoolId)) {
    if (cg.id === classId) continue;
    const altRaidId = `${raidId}-${cg.id.slice(0, 4)}`;
    const altBuilt = makeRaid(
      {
        id: altRaidId,
        schoolId,
        classId: cg.id,
        courseId,
        creatureId,
        title: `${monster.iconEmoji} ${monster.name} — ${monster.titleEpithet}`,
        opensAt: now - 3600_000,
        closesAt: now + 14 * 86400_000,
        createdByUserId: deps.userId,
        now,
      },
      questions,
    );
    if (!("error" in altBuilt)) {
      deps.dungeons.raids.putRaid({
        ...altBuilt,
        bossName: `${monster.iconEmoji} ${monster.name}${monster.spawnCount > 1 ? ` (x${monster.spawnCount})` : ""}`,
      });
    }
  }

  return {
    ok: true,
    raid: raidWithCustomBossName,
    raidUrl: `#/raid/${raidWithCustomBossName.id}`,
    monster,
  };
}
