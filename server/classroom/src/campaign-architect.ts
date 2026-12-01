/**
 * Hero's Path Campaign Builder, Multi-Room Dungeon Architect & Arena Ruleset Designer (#/campaign-architect).
 * Cross-linked with #/world-forge, #/teacher, #/training, and #/hero.
 */

import { uuid } from "./auth";

export type CampaignThemeStyle = "high_fantasy" | "cyberpunk_netrunner" | "scifi_starfleet" | "steampunk_academy";
export type CampaignDifficultyTier = "story" | "heroic" | "mythic_olympiad";
export type CampaignNodeLane = "main" | "upper_branch" | "lower_branch";
export type CampaignNodeType =
  | "lesson_gate"
  | "training_camp"
  | "dungeon_delve"
  | "campfire_merchant"
  | "arena_clash"
  | "boss_raid"
  | "top100_trial";

export interface CampaignMilestoneNode {
  id: string;
  stepOrder: number;
  lane: CampaignNodeLane;
  nodeType: CampaignNodeType;
  title: string;
  subtitle: string;
  prerequisiteIds: string[];
  minScorePct: number;
  enemyCount: number;
  rewardXp: number;
  rewardCoins: number;
  rewardLootName: string;
}

export interface CampaignEdge {
  from: string;
  to: string;
  branchLabel: string;
}

export interface HeroPathCampaign {
  id: string;
  courseId: string;
  title: string;
  subtitle: string;
  themeStyle: CampaignThemeStyle;
  difficultyTier: CampaignDifficultyTier;
  nodes: CampaignMilestoneNode[];
  edges: CampaignEdge[];
  totalXpReward: number;
  updatedAt: number;
}

export type DungeonBiomeStyle =
  | "ancient_crypt"
  | "neon_mainframe"
  | "orbital_reactor"
  | "clockwork_vault"
  | "crystal_observatory";

export type DungeonModifierId = "fog_of_war" | "double_loot" | "no_hints_hardcore" | "chrono_anomaly";
export type DungeonRoomType = "monster_wave" | "trap_puzzle" | "treasure_chest" | "shrine_blessing" | "floor_boss";
export type DungeonQuestionMechanic = "matching" | "order" | "cloze" | "explorable";

export interface DungeonRoomBlueprint {
  roomOrder: number;
  roomType: DungeonRoomType;
  title: string;
  monsterArchetype: string;
  monsterCount: number;
  questionMechanic: DungeonQuestionMechanic;
  trapPenaltyHp: number;
  lootDropChancePct: number;
  rewardSummary: string;
}

export interface CustomDungeonBlueprint {
  id: string;
  courseId: string;
  title: string;
  biomeStyle: DungeonBiomeStyle;
  floorsCount: number;
  partySizeRecommended: number;
  modifiers: DungeonModifierId[];
  rooms: DungeonRoomBlueprint[];
  updatedAt: number;
}

export type ArenaModeId = "1v1_duel" | "squad_clash_4v4" | "class_battle_royale" | "olympiad_speed_blitz";
export type ArenaEnvironmentStyle =
  | "archimedes_colosseum"
  | "cyber_grid_dome"
  | "zero_g_station"
  | "grand_alchemist_hall";
export type ArenaHazardRule =
  | "none"
  | "sudden_death_combo"
  | "shrinking_timer"
  | "mirror_damage"
  | "boss_interference";
export type ArenaAllowedMechanic = "quiz" | "matching" | "order" | "cloze" | "explorable";

export interface CustomArenaBlueprint {
  id: string;
  title: string;
  arenaMode: ArenaModeId;
  environmentStyle: ArenaEnvironmentStyle;
  roundsCount: number;
  timePerQuestionSec: number;
  hazardRule: ArenaHazardRule;
  allowedMechanics: ArenaAllowedMechanic[];
  allowStancesAndPotions: boolean;
  prizePoolTokens: number;
  trophyTitle: string;
  updatedAt: number;
}

export interface CampaignSimulationReport {
  campaignId: string;
  campaignTitle: string;
  estimatedDurationMin: number;
  mainPathDurationMin: number;
  upperShortcutDurationMin: number;
  lowerSafeDurationMin: number;
  totalXpYield: number;
  totalCoinYield: number;
  totalEnemyWaves: number;
  recommendedStudentLevel: number;
  balanceRating: "optimal" | "intense" | "extreme";
  difficultyCurve: {
    nodeId: string;
    stepOrder: number;
    lane: CampaignNodeLane;
    nodeType: CampaignNodeType;
    title: string;
    difficultyScore: number;
    estimatedMin: number;
    minScorePct: number;
    enemyCount: number;
  }[];
  bottleneckWarnings: string[];
  studentPreviewRoute: string;
}

export interface CampaignArchitectOverview {
  heroPaths: HeroPathCampaign[];
  dungeons: CustomDungeonBlueprint[];
  arenas: CustomArenaBlueprint[];
  telemetry: {
    totalCampaigns: number;
    totalBranchingNodes: number;
    totalDungeonBlueprints: number;
    totalDungeonRooms: number;
    totalMonsterWavesCount: number;
    totalArenaRulesets: number;
  };
}

const SEED_HERO_PATHS: HeroPathCampaign[] = [
  {
    id: "campaign-fantasy-math-citadel",
    courseId: "course-math-5",
    title: "⚔️ Путь Героя: Цитадель Архимеда и Тайны Дробей",
    subtitle: "Сюжетная RPG-кампания с развилками: хардкор-срез через Элитного Стража или подготовка у Костра и в Лагере",
    themeStyle: "high_fantasy",
    difficultyTier: "heroic",
    nodes: [
      { id: "node-1", stepOrder: 1, lane: "main", nodeType: "lesson_gate", title: "🎬 Врата Аксиом: Понятие Дроби", subtitle: "Видеоурок с 3D VRM-наставником и входным рубежом", prerequisiteIds: [], minScorePct: 70, enemyCount: 2, rewardXp: 150, rewardCoins: 30, rewardLootName: "Амулет Числителя" },
      { id: "node-2", stepOrder: 2, lane: "lower_branch", nodeType: "training_camp", title: "⛺ Тренировочный Лагерь: Приведение к знаменателю", subtitle: "Нижняя ветка: отработка комбо на манекенах без риска HP", prerequisiteIds: ["node-1"], minScorePct: 75, enemyCount: 3, rewardXp: 180, rewardCoins: 35, rewardLootName: "Перчатки Точного Счёта" },
      { id: "node-3", stepOrder: 2, lane: "upper_branch", nodeType: "dungeon_delve", title: "🗝️ Хардкор-срез: Крипта Неправильных Дробей", subtitle: "Верхняя ветка: срез через Элитного Стража с двойным лутом", prerequisiteIds: ["node-1"], minScorePct: 90, enemyCount: 6, rewardXp: 320, rewardCoins: 75, rewardLootName: "Клинок Золотого Сечения" },
      { id: "node-4", stepOrder: 3, lane: "main", nodeType: "lesson_gate", title: "🎬 Умножение и Деление Смешанных Чисел", subtitle: "Центральный бастион: интерактивные моменты и формулы", prerequisiteIds: ["node-2", "node-3"], minScorePct: 80, enemyCount: 4, rewardXp: 220, rewardCoins: 45, rewardLootName: "Кольцо Равновесия" },
      { id: "node-5", stepOrder: 4, lane: "lower_branch", nodeType: "campfire_merchant", title: "🔥 Привал у Костра и Лавка Алхимика", subtitle: "Нижняя ветка: восстановление щита отряда и покупка свитков", prerequisiteIds: ["node-4"], minScorePct: 60, enemyCount: 1, rewardXp: 120, rewardCoins: 50, rewardLootName: "Эликсир Ясного Ума" },
      { id: "node-6", stepOrder: 4, lane: "upper_branch", nodeType: "arena_clash", title: "⚔️ Колизей Пропорций: Дуэль Отрядов", subtitle: "Верхняя ветка: блиц-схватка 4v4 на скорость вычислений", prerequisiteIds: ["node-4"], minScorePct: 88, enemyCount: 5, rewardXp: 290, rewardCoins: 80, rewardLootName: "Знамя Триумфатора" },
      { id: "node-7", stepOrder: 5, lane: "main", nodeType: "top100_trial", title: "🏆 Рубеж Топ-100: Спринт Архимеда", subtitle: "Квалификационное испытание перед тронным залом", prerequisiteIds: ["node-5", "node-6"], minScorePct: 85, enemyCount: 5, rewardXp: 300, rewardCoins: 90, rewardLootName: "Печать Гранд-Мастера" },
      { id: "node-8", stepOrder: 6, lane: "main", nodeType: "boss_raid", title: "🐉 Финальный Босс-Рейд: Хроно-Титан Дробей", subtitle: "Кооперативный рейд: 3 фазы и защита щита класса", prerequisiteIds: ["node-7"], minScorePct: 90, enemyCount: 8, rewardXp: 500, rewardCoins: 150, rewardLootName: "Корона Цитадели Архимеда" },
    ],
    edges: [
      { from: "node-1", to: "node-2", branchLabel: "Нижняя ветка: Лагерь" },
      { from: "node-1", to: "node-3", branchLabel: "Верхняя ветка: Хардкор-срез" },
      { from: "node-2", to: "node-4", branchLabel: "Основной путь" },
      { from: "node-3", to: "node-4", branchLabel: "Слияние со среза" },
      { from: "node-4", to: "node-5", branchLabel: "Путь Привала и Торговца" },
      { from: "node-4", to: "node-6", branchLabel: "Путь Боевой Арены" },
      { from: "node-5", to: "node-7", branchLabel: "К Рубежу Топ-100" },
      { from: "node-6", to: "node-7", branchLabel: "К Рубежу Топ-100" },
      { from: "node-7", to: "node-8", branchLabel: "Финальный Штурм" },
    ],
    totalXpReward: 2080,
    updatedAt: 1762251000000,
  },
  {
    id: "campaign-cyberpunk-python-net",
    courseId: "course-imported-python-alg",
    title: "🌐 Кибер-Протокол: Нейросеть Алгоритмов и Графов",
    subtitle: "Неоновая кампания для курса Python: обход брандмауэров, взлом узлов рекурсии и рейд на ИИ-Архонта",
    themeStyle: "cyberpunk_netrunner",
    difficultyTier: "mythic_olympiad",
    nodes: [
      { id: "cp-1", stepOrder: 1, lane: "main", nodeType: "lesson_gate", title: "🎬 Инициализация: Циклы и Сложность O(N)", subtitle: "Вход в матрицу кода и разбор инвариантов", prerequisiteIds: [], minScorePct: 75, enemyCount: 3, rewardXp: 180, rewardCoins: 40, rewardLootName: "Нейро-Чип Быстрого Цикла" },
      { id: "cp-2", stepOrder: 2, lane: "upper_branch", nodeType: "dungeon_delve", title: "🗝️ Хардкор-срез: Мейнфрейм Рекурсии", subtitle: "Верхняя ветка: глубокий стек вызовов без подсказок", prerequisiteIds: ["cp-1"], minScorePct: 92, enemyCount: 7, rewardXp: 350, rewardCoins: 95, rewardLootName: "Декодер Квантового Стека" },
      { id: "cp-3", stepOrder: 2, lane: "lower_branch", nodeType: "training_camp", title: "⛺ Кибер-Полигон: Структуры Данных", subtitle: "Нижняя ветка: тренировка списков, словарей и очередей", prerequisiteIds: ["cp-1"], minScorePct: 78, enemyCount: 3, rewardXp: 200, rewardCoins: 45, rewardLootName: "Модуль Кэш-Памяти" },
      { id: "cp-4", stepOrder: 3, lane: "main", nodeType: "lesson_gate", title: "🎬 Алгоритмы Поиска в Ширину и Глубину (BFS/DFS)", subtitle: "Интерактивный граф маршрутизации пакетов", prerequisiteIds: ["cp-2", "cp-3"], minScorePct: 82, enemyCount: 4, rewardXp: 250, rewardCoins: 60, rewardLootName: "Визор Топологии Графа" },
      { id: "cp-5", stepOrder: 4, lane: "upper_branch", nodeType: "arena_clash", title: "⚔️ Кибер-Купол: Блиц-Хакатон 1v1", subtitle: "Скоростная отладка алгоритмов под сжатием таймера", prerequisiteIds: ["cp-4"], minScorePct: 88, enemyCount: 5, rewardXp: 310, rewardCoins: 85, rewardLootName: "Плащ Главного Нетраннера" },
      { id: "cp-6", stepOrder: 4, lane: "lower_branch", nodeType: "campfire_merchant", title: "🔥 Неоновый Хаб и Чёрный Рынок Эксплойтов", subtitle: "Перезарядка нейро-щита и обмен токенов на бустеры", prerequisiteIds: ["cp-4"], minScorePct: 65, enemyCount: 1, rewardXp: 140, rewardCoins: 55, rewardLootName: "Стимулятор Синхронизации" },
      { id: "cp-7", stepOrder: 5, lane: "main", nodeType: "boss_raid", title: "🐉 Босс-Рейд: Ядро Архитектора Сингулярности", subtitle: "Финальный взлом 3-уровневого ИИ-босса всем классом", prerequisiteIds: ["cp-5", "cp-6"], minScorePct: 90, enemyCount: 9, rewardXp: 550, rewardCoins: 180, rewardLootName: "Ключ Корневого Доступа" },
    ],
    edges: [
      { from: "cp-1", to: "cp-2", branchLabel: "Верхняя ветка: Хардкор-срез" },
      { from: "cp-1", to: "cp-3", branchLabel: "Нижняя ветка: Кибер-Полигон" },
      { from: "cp-2", to: "cp-4", branchLabel: "Слияние в узел BFS/DFS" },
      { from: "cp-3", to: "cp-4", branchLabel: "Основной канал" },
      { from: "cp-4", to: "cp-5", branchLabel: "Арена Хакатона" },
      { from: "cp-4", to: "cp-6", branchLabel: "Неоновый Хаб" },
      { from: "cp-5", to: "cp-7", branchLabel: "Штурм Ядра" },
      { from: "cp-6", to: "cp-7", branchLabel: "Штурм Ядра" },
    ],
    totalXpReward: 1980,
    updatedAt: 1762251500000,
  },
  {
    id: "campaign-scifi-physics-odyssey",
    courseId: "course-imported-physics-circuits",
    title: "🚀 Звёздная Одиссея: Орбитальный Реактор и Законы Поля",
    subtitle: "Научно-фантастическая экспедиция по электрическим цепям, магнетизму и квантовому резонансу",
    themeStyle: "scifi_starfleet",
    difficultyTier: "story",
    nodes: [
      { id: "sf-1", stepOrder: 1, lane: "main", nodeType: "lesson_gate", title: "🎬 Отсек Навигации: Закон Ома и Сила Тока", subtitle: "Запуск бортовых систем и расчёт сопротивления", prerequisiteIds: [], minScorePct: 70, enemyCount: 2, rewardXp: 160, rewardCoins: 35, rewardLootName: "Батарея Плазменного Контура" },
      { id: "sf-2", stepOrder: 2, lane: "lower_branch", nodeType: "training_camp", title: "⛺ Симулятор Экипажа: Сборка Цепей", subtitle: "Безопасная калибровка последовательных и параллельных узлов", prerequisiteIds: ["sf-1"], minScorePct: 75, enemyCount: 3, rewardXp: 190, rewardCoins: 40, rewardLootName: "Мультиметр Инженера" },
      { id: "sf-3", stepOrder: 2, lane: "upper_branch", nodeType: "dungeon_delve", title: "🗝️ Хардкор-срез: Перегруженный Реактор Сектора-9", subtitle: "Экстремальная стабилизация магнитного потока", prerequisiteIds: ["sf-1"], minScorePct: 90, enemyCount: 6, rewardXp: 330, rewardCoins: 85, rewardLootName: "Ядро Сверхпроводника" },
      { id: "sf-4", stepOrder: 3, lane: "main", nodeType: "lesson_gate", title: "🎬 Магнитная Индукция и Правило Ленца", subtitle: "Защита станции от солнечного шторма", prerequisiteIds: ["sf-2", "sf-3"], minScorePct: 80, enemyCount: 4, rewardXp: 230, rewardCoins: 50, rewardLootName: "Щит Токамака" },
      { id: "sf-5", stepOrder: 4, lane: "lower_branch", nodeType: "campfire_merchant", title: "🔥 Кают-Компания и Арсенал Нано-Модулей", subtitle: "Отдых экипажа перед выходом в открытый космос", prerequisiteIds: ["sf-4"], minScorePct: 60, enemyCount: 1, rewardXp: 130, rewardCoins: 45, rewardLootName: "Капсула Антигравитации" },
      { id: "sf-6", stepOrder: 4, lane: "upper_branch", nodeType: "top100_trial", title: "🏆 Олимпиадный Рубеж: Квантовый Спринт Топ-100", subtitle: "Решение нестандартных задач на скорость в невесомости", prerequisiteIds: ["sf-4"], minScorePct: 88, enemyCount: 5, rewardXp: 320, rewardCoins: 95, rewardLootName: "Знак Командора Звёздного Флота" },
      { id: "sf-7", stepOrder: 5, lane: "main", nodeType: "boss_raid", title: "🐉 Босс-Рейд: Левиафан Магнитной Бури", subtitle: "Синхронный залп отряда по энергетическим узлам босса", prerequisiteIds: ["sf-5", "sf-6"], minScorePct: 88, enemyCount: 8, rewardXp: 480, rewardCoins: 140, rewardLootName: "Звёздный Компас Гиперпрыжка" },
    ],
    edges: [
      { from: "sf-1", to: "sf-2", branchLabel: "Нижняя ветка: Симулятор" },
      { from: "sf-1", to: "sf-3", branchLabel: "Верхняя ветка: Реактор-срез" },
      { from: "sf-2", to: "sf-4", branchLabel: "К Магнитной Индукции" },
      { from: "sf-3", to: "sf-4", branchLabel: "Слияние со среза" },
      { from: "sf-4", to: "sf-5", branchLabel: "Кают-Компания" },
      { from: "sf-4", to: "sf-6", branchLabel: "Рубеж Топ-100" },
      { from: "sf-5", to: "sf-7", branchLabel: "Финальный Бой" },
      { from: "sf-6", to: "sf-7", branchLabel: "Финальный Бой" },
    ],
    totalXpReward: 1840,
    updatedAt: 1762252000000,
  },
];

const SEED_DUNGEONS: CustomDungeonBlueprint[] = [
  {
    id: "dungeon-ancient-crypt-fractions",
    courseId: "course-math-5",
    title: "🏰 Древняя Крипта Расколотых Теорем",
    biomeStyle: "ancient_crypt",
    floorsCount: 3,
    partySizeRecommended: 4,
    modifiers: ["fog_of_war", "double_loot"],
    rooms: [
      { roomOrder: 1, roomType: "monster_wave", title: "Авангард Костяных Счетоводов", monsterArchetype: "Скелет-Арифмометр", monsterCount: 4, questionMechanic: "matching", trapPenaltyHp: 10, lootDropChancePct: 45, rewardSummary: "+120 XP · 35 монет" },
      { roomOrder: 2, roomType: "trap_puzzle", title: "Плиты Пропорционального Равновесия", monsterArchetype: "Механизм Маятника", monsterCount: 2, questionMechanic: "order", trapPenaltyHp: 25, lootDropChancePct: 60, rewardSummary: "+150 XP · Свиток Прозрения" },
      { roomOrder: 3, roomType: "shrine_blessing", title: "Алтарь Золотой Пропорции", monsterArchetype: "Дух Хранителя Аксиом", monsterCount: 1, questionMechanic: "cloze", trapPenaltyHp: 5, lootDropChancePct: 85, rewardSummary: "Благословение +20% к криту отряда" },
      { roomOrder: 4, roomType: "monster_wave", title: "Зал Теневых Иллюзионистов", monsterArchetype: "Фантом Ложного Знаменателя", monsterCount: 6, questionMechanic: "explorable", trapPenaltyHp: 18, lootDropChancePct: 70, rewardSummary: "+210 XP · 60 монет" },
      { roomOrder: 5, roomType: "treasure_chest", title: "Сокровищница Александрийской Библиотеки", monsterArchetype: "Мимик Древнего Фолианта", monsterCount: 2, questionMechanic: "matching", trapPenaltyHp: 15, lootDropChancePct: 95, rewardSummary: "Редкий артефакт: Перстень Евклида" },
      { roomOrder: 6, roomType: "floor_boss", title: "Тронный Свод: Голем Несократимой Дроби", monsterArchetype: "Архи-Голем Знаменателей", monsterCount: 8, questionMechanic: "explorable", trapPenaltyHp: 30, lootDropChancePct: 100, rewardSummary: "+400 XP · 120 монет · Сундук Легенды" },
    ],
    updatedAt: 1762252500000,
  },
  {
    id: "dungeon-neon-mainframe-alg",
    courseId: "course-imported-python-alg",
    title: "🌐 Неоновый Мейнфрейм: Лабиринт Бесконечной Рекурсии",
    biomeStyle: "neon_mainframe",
    floorsCount: 4,
    partySizeRecommended: 4,
    modifiers: ["no_hints_hardcore", "chrono_anomaly", "double_loot"],
    rooms: [
      { roomOrder: 1, roomType: "monster_wave", title: "Шлюз Брандмауэра: Рой Синтаксических Багов", monsterArchetype: "Дрон-Перехватчик O(N²)", monsterCount: 5, questionMechanic: "order", trapPenaltyHp: 15, lootDropChancePct: 50, rewardSummary: "+160 XP · 45 кибер-кредитов" },
      { roomOrder: 2, roomType: "trap_puzzle", title: "Ловушка Переполнения Стека (Stack Overflow)", monsterArchetype: "Лазерный Узел Вызова", monsterCount: 3, questionMechanic: "cloze", trapPenaltyHp: 28, lootDropChancePct: 65, rewardSummary: "+180 XP · Патч Оптимизации" },
      { roomOrder: 3, roomType: "treasure_chest", title: "Крипто-Хранилище Хеш-Таблиц", monsterArchetype: "Страж Коллизий", monsterCount: 2, questionMechanic: "matching", trapPenaltyHp: 12, lootDropChancePct: 92, rewardSummary: "Легендарный чип: Квантовый Дешифратор" },
      { roomOrder: 4, roomType: "monster_wave", title: "Серверный Кластер: Волна Дедлоков", monsterArchetype: "Кибер-Страж Блокировки", monsterCount: 7, questionMechanic: "explorable", trapPenaltyHp: 22, lootDropChancePct: 75, rewardSummary: "+240 XP · 75 кибер-кредитов" },
      { roomOrder: 5, roomType: "floor_boss", title: "Центральное Ядро: Нейро-Демон Графов", monsterArchetype: "Владыка Направленных Циклов", monsterCount: 9, questionMechanic: "explorable", trapPenaltyHp: 35, lootDropChancePct: 100, rewardSummary: "+480 XP · 160 кибер-кредитов · Корона Архитектора" },
    ],
    updatedAt: 1762253000000,
  },
  {
    id: "dungeon-orbital-reactor-physics",
    courseId: "course-imported-physics-circuits",
    title: "🛰️ Орбитальный Реактор «Гелиос-IX»: Плазменный Контур",
    biomeStyle: "orbital_reactor",
    floorsCount: 3,
    partySizeRecommended: 3,
    modifiers: ["fog_of_war", "chrono_anomaly"],
    rooms: [
      { roomOrder: 1, roomType: "monster_wave", title: "Шлюз Декомпрессии: Ионные Аномалии", monsterArchetype: "Плазменный Элементаль", monsterCount: 4, questionMechanic: "matching", trapPenaltyHp: 14, lootDropChancePct: 55, rewardSummary: "+140 XP · 40 энерго-ячеек" },
      { roomOrder: 2, roomType: "trap_puzzle", title: "Короткое Замыкание Магнитной Катушки", monsterArchetype: "Импульсный Разрядник", monsterCount: 2, questionMechanic: "explorable", trapPenaltyHp: 24, lootDropChancePct: 68, rewardSummary: "+175 XP · Изолятор Поля" },
      { roomOrder: 3, roomType: "shrine_blessing", title: "Криогенная Станция Подзарядки", monsterArchetype: "Голограмма Главного Инженера", monsterCount: 1, questionMechanic: "cloze", trapPenaltyHp: 5, lootDropChancePct: 88, rewardSummary: "Щит отряда +25% · Сброс перезарядки" },
      { roomOrder: 4, roomType: "treasure_chest", title: "Контейнер Сверхпроводников", monsterArchetype: "Автономная Турель Охраны", monsterCount: 3, questionMechanic: "order", trapPenaltyHp: 16, lootDropChancePct: 90, rewardSummary: "Редкий модуль: Резонатор Теслы" },
      { roomOrder: 5, roomType: "floor_boss", title: "Зал Сингулярности: Титан Лоренца", monsterArchetype: "Колосс Электромагнитного Вихря", monsterCount: 7, questionMechanic: "explorable", trapPenaltyHp: 32, lootDropChancePct: 100, rewardSummary: "+440 XP · 135 энерго-ячеек · Ядро Гелиоса" },
    ],
    updatedAt: 1762253500000,
  },
];

const SEED_ARENAS: CustomArenaBlueprint[] = [
  {
    id: "arena-archimedes-colosseum-1v1",
    title: "🏛️ Колизей Архимеда: Гладиаторская Дуэль 1v1",
    arenaMode: "1v1_duel",
    environmentStyle: "archimedes_colosseum",
    roundsCount: 5,
    timePerQuestionSec: 20,
    hazardRule: "sudden_death_combo",
    allowedMechanics: ["quiz", "matching", "order", "cloze"],
    allowStancesAndPotions: true,
    prizePoolTokens: 250,
    trophyTitle: "🏆 Чемпион Колизея Архимеда",
    updatedAt: 1762254000000,
  },
  {
    id: "arena-cyber-dome-squad-4v4",
    title: "⚡ Кибер-Купол Матрицы: Битва Отрядов 4v4",
    arenaMode: "squad_clash_4v4",
    environmentStyle: "cyber_grid_dome",
    roundsCount: 7,
    timePerQuestionSec: 18,
    hazardRule: "shrinking_timer",
    allowedMechanics: ["matching", "order", "explorable"],
    allowStancesAndPotions: true,
    prizePoolTokens: 450,
    trophyTitle: "🌐 Гранд-Легион Неоновой Матрицы",
    updatedAt: 1762254500000,
  },
  {
    id: "arena-zero-g-station-royale",
    title: "🛸 Орбитальная Станция 0-G: Королевская Битва Класса",
    arenaMode: "class_battle_royale",
    environmentStyle: "zero_g_station",
    roundsCount: 10,
    timePerQuestionSec: 15,
    hazardRule: "boss_interference",
    allowedMechanics: ["quiz", "matching", "order", "cloze", "explorable"],
    allowStancesAndPotions: true,
    prizePoolTokens: 600,
    trophyTitle: "🚀 Повелитель Орбитального Сектора 0-G",
    updatedAt: 1762255000000,
  },
  {
    id: "arena-alchemist-hall-olympiad-blitz",
    title: "⚗️ Зал Великих Алхимиков: Олимпиадный Спринт Топ-100",
    arenaMode: "olympiad_speed_blitz",
    environmentStyle: "grand_alchemist_hall",
    roundsCount: 8,
    timePerQuestionSec: 12,
    hazardRule: "mirror_damage",
    allowedMechanics: ["order", "cloze", "explorable"],
    allowStancesAndPotions: false,
    prizePoolTokens: 800,
    trophyTitle: "👑 Магистр Олимпиадного Блица Топ-100",
    updatedAt: 1762255500000,
  },
];

const NODE_BASE_MIN: Record<CampaignNodeType, number> = {
  lesson_gate: 8,
  training_camp: 6,
  dungeon_delve: 11,
  campfire_merchant: 4,
  arena_clash: 7,
  top100_trial: 9,
  boss_raid: 14,
};

export function buildAutoEdges(nodes: CampaignMilestoneNode[]): CampaignEdge[] {
  const sorted = [...nodes].sort((a, b) => a.stepOrder - b.stepOrder);
  const edges: CampaignEdge[] = [];
  for (const n of sorted) {
    for (const pre of n.prerequisiteIds) {
      const label =
        n.lane === "upper_branch"
          ? "Верхняя ветка: Хардкор-срез"
          : n.lane === "lower_branch"
            ? "Нижняя ветка: Лагерь / Привал"
            : "Основной путь";
      edges.push({ from: pre, to: n.id, branchLabel: label });
    }
  }
  return edges;
}

export function simulateCampaignBalance(campaign: HeroPathCampaign): CampaignSimulationReport {
  const sorted = [...campaign.nodes].sort((a, b) => a.stepOrder - b.stepOrder);
  const tierMult = campaign.difficultyTier === "mythic_olympiad" ? 1.25 : campaign.difficultyTier === "heroic" ? 1.1 : 0.92;

  let mainPathDurationMin = 0;
  let upperShortcutDurationMin = 0;
  let lowerSafeDurationMin = 0;
  let totalXpYield = 0;
  let totalCoinYield = 0;
  let totalEnemyWaves = 0;
  const warnings: string[] = [];

  const curve = sorted.map((n) => {
    const baseMin = NODE_BASE_MIN[n.nodeType] ?? 8;
    const estimatedMin = Math.max(3, Math.round((baseMin + n.enemyCount * 1.1) * tierMult));
    const difficultyScore = Math.min(
      100,
      Math.round((n.minScorePct * 0.65 + n.enemyCount * 4.5 + (n.lane === "upper_branch" ? 10 : 0)) * tierMult),
    );
    totalXpYield += Number(n.rewardXp || 0);
    totalCoinYield += Number(n.rewardCoins || 0);
    totalEnemyWaves += Number(n.enemyCount || 0);

    if (n.lane === "main") {
      mainPathDurationMin += estimatedMin;
      upperShortcutDurationMin += estimatedMin;
      lowerSafeDurationMin += estimatedMin;
    } else if (n.lane === "upper_branch") {
      upperShortcutDurationMin += estimatedMin;
    } else {
      lowerSafeDurationMin += estimatedMin;
    }

    if (n.minScorePct >= 90 && n.enemyCount >= 6) {
      warnings.push(`Узел «${n.title}» требует ${n.minScorePct}% при ${n.enemyCount} волнах врагов — высокий риск потери щита без Привала.`);
    }
    return {
      nodeId: n.id,
      stepOrder: n.stepOrder,
      lane: n.lane,
      nodeType: n.nodeType,
      title: n.title,
      difficultyScore,
      estimatedMin,
      minScorePct: n.minScorePct,
      enemyCount: n.enemyCount,
    };
  });

  const hasCampfire = sorted.some((n) => n.nodeType === "campfire_merchant" || n.nodeType === "training_camp");
  if (!hasCampfire) {
    warnings.push("В кампании нет Тренировочного Лагеря или Привала у Костра перед Финальным Боссом.");
  }
  if (warnings.length === 0) {
    warnings.push("Кривая сложности сбалансирована: есть безопасная ветка подготовки и хардкор-срез для лидеров.");
  }

  const avgDiff = curve.length ? curve.reduce((acc, c) => acc + c.difficultyScore, 0) / curve.length : 60;
  const balanceRating: "optimal" | "intense" | "extreme" =
    avgDiff >= 82 ? "extreme" : avgDiff >= 68 ? "intense" : "optimal";
  const estimatedDurationMin = Math.round((upperShortcutDurationMin + lowerSafeDurationMin) / 2) || mainPathDurationMin;
  const recommendedStudentLevel = Math.max(1, Math.min(20, Math.round(avgDiff / 8)));

  return {
    campaignId: campaign.id,
    campaignTitle: campaign.title,
    estimatedDurationMin,
    mainPathDurationMin,
    upperShortcutDurationMin,
    lowerSafeDurationMin,
    totalXpYield,
    totalCoinYield,
    totalEnemyWaves,
    recommendedStudentLevel,
    balanceRating,
    difficultyCurve: curve,
    bottleneckWarnings: warnings,
    studentPreviewRoute: "#/hero",
  };
}

export type OptionalFields<T> = { [K in keyof T]?: T[K] | undefined };

export interface CampaignArchitectStore {
  putHeroPath(c: HeroPathCampaign): void;
  getHeroPath(id: string): HeroPathCampaign | undefined;
  listHeroPaths(courseId?: string): HeroPathCampaign[];
  saveHeroPath(input: OptionalFields<HeroPathCampaign> & { title: string }): HeroPathCampaign;
  simulateHeroPath(id: string): CampaignSimulationReport;
  putDungeon(d: CustomDungeonBlueprint): void;
  getDungeon(id: string): CustomDungeonBlueprint | undefined;
  listDungeons(courseId?: string): CustomDungeonBlueprint[];
  saveDungeon(input: OptionalFields<CustomDungeonBlueprint> & { title: string }): CustomDungeonBlueprint;
  putArena(a: CustomArenaBlueprint): void;
  getArena(id: string): CustomArenaBlueprint | undefined;
  listArenas(): CustomArenaBlueprint[];
  saveArena(input: OptionalFields<CustomArenaBlueprint> & { title: string }): CustomArenaBlueprint;
  getOverview(courseId?: string): CampaignArchitectOverview;
}

export function memCampaignArchitectStore(): CampaignArchitectStore {
  const heroPaths = new Map<string, HeroPathCampaign>();
  const dungeons = new Map<string, CustomDungeonBlueprint>();
  const arenas = new Map<string, CustomArenaBlueprint>();

  for (const hp of SEED_HERO_PATHS) heroPaths.set(hp.id, structuredClone(hp));
  for (const dg of SEED_DUNGEONS) dungeons.set(dg.id, structuredClone(dg));
  for (const ar of SEED_ARENAS) arenas.set(ar.id, structuredClone(ar));

  const store: CampaignArchitectStore = {
    putHeroPath(c) {
      heroPaths.set(c.id, c);
    },
    getHeroPath(id) {
      return heroPaths.get(id);
    },
    listHeroPaths(courseId) {
      const all = [...heroPaths.values()].sort((a, b) => b.updatedAt - a.updatedAt);
      if (!courseId || courseId === "all" || courseId === "global") return all;
      const filtered = all.filter((c) => c.courseId === courseId || c.courseId === "global");
      return filtered.length ? filtered : all;
    },
    saveHeroPath(input) {
      const id = input.id && input.id.trim() ? input.id.trim() : `campaign-${uuid().slice(0, 8)}`;
      const existing = heroPaths.get(id);
      const nodes: CampaignMilestoneNode[] = Array.isArray(input.nodes) && input.nodes.length
        ? input.nodes.map((n, idx) => ({
            id: n.id || `node-${idx + 1}`,
            stepOrder: Number(n.stepOrder ?? idx + 1),
            lane: (["main", "upper_branch", "lower_branch"].includes(n.lane) ? n.lane : "main") as CampaignNodeLane,
            nodeType: (["lesson_gate", "training_camp", "dungeon_delve", "campfire_merchant", "arena_clash", "boss_raid", "top100_trial"].includes(n.nodeType)
              ? n.nodeType
              : "lesson_gate") as CampaignNodeType,
            title: String(n.title || `Этап ${idx + 1}`),
            subtitle: String(n.subtitle || "Этап маршрута героя"),
            prerequisiteIds: Array.isArray(n.prerequisiteIds) ? n.prerequisiteIds.map(String) : [],
            minScorePct: Math.max(0, Math.min(100, Number(n.minScorePct ?? 75))),
            enemyCount: Math.max(1, Math.min(15, Number(n.enemyCount ?? 3))),
            rewardXp: Math.max(10, Number(n.rewardXp ?? 150)),
            rewardCoins: Math.max(0, Number(n.rewardCoins ?? 40)),
            rewardLootName: String(n.rewardLootName || "Сундук Знаний"),
          }))
        : existing?.nodes ?? structuredClone(SEED_HERO_PATHS[0]!.nodes);
      const edges = Array.isArray(input.edges) && input.edges.length ? input.edges : buildAutoEdges(nodes);
      const totalXpReward = nodes.reduce((sum, n) => sum + Number(n.rewardXp || 0), 0);
      const saved: HeroPathCampaign = {
        id,
        courseId: String(input.courseId || existing?.courseId || "course-math-5"),
        title: String(input.title || existing?.title || "Новая Кампания Пути Героя"),
        subtitle: String(input.subtitle || existing?.subtitle || "Разветвлённый маршрут с подземельями и аренами"),
        themeStyle: (["high_fantasy", "cyberpunk_netrunner", "scifi_starfleet", "steampunk_academy"].includes(String(input.themeStyle))
          ? input.themeStyle
          : existing?.themeStyle ?? "high_fantasy") as CampaignThemeStyle,
        difficultyTier: (["story", "heroic", "mythic_olympiad"].includes(String(input.difficultyTier))
          ? input.difficultyTier
          : existing?.difficultyTier ?? "heroic") as CampaignDifficultyTier,
        nodes,
        edges,
        totalXpReward,
        updatedAt: Date.now(),
      };
      store.putHeroPath(saved);
      return saved;
    },
    simulateHeroPath(id) {
      const found = heroPaths.get(id) ?? [...heroPaths.values()][0] ?? SEED_HERO_PATHS[0]!;
      return simulateCampaignBalance(found);
    },
    putDungeon(d) {
      dungeons.set(d.id, d);
    },
    getDungeon(id) {
      return dungeons.get(id);
    },
    listDungeons(courseId) {
      const all = [...dungeons.values()].sort((a, b) => b.updatedAt - a.updatedAt);
      if (!courseId || courseId === "all" || courseId === "global") return all;
      const filtered = all.filter((d) => d.courseId === courseId || d.courseId === "global");
      return filtered.length ? filtered : all;
    },
    saveDungeon(input) {
      const id = input.id && input.id.trim() ? input.id.trim() : `dungeon-${uuid().slice(0, 8)}`;
      const existing = dungeons.get(id);
      const rooms: DungeonRoomBlueprint[] = Array.isArray(input.rooms) && input.rooms.length
        ? input.rooms.map((r, idx) => ({
            roomOrder: Number(r.roomOrder ?? idx + 1),
            roomType: (["monster_wave", "trap_puzzle", "treasure_chest", "shrine_blessing", "floor_boss"].includes(r.roomType)
              ? r.roomType
              : "monster_wave") as DungeonRoomType,
            title: String(r.title || `Комната #${idx + 1}`),
            monsterArchetype: String(r.monsterArchetype || "Страж Подземелья"),
            monsterCount: Math.max(1, Math.min(10, Number(r.monsterCount ?? 3))),
            questionMechanic: (["matching", "order", "cloze", "explorable"].includes(r.questionMechanic)
              ? r.questionMechanic
              : "matching") as DungeonQuestionMechanic,
            trapPenaltyHp: Math.max(0, Math.min(100, Number(r.trapPenaltyHp ?? 15))),
            lootDropChancePct: Math.max(0, Math.min(100, Number(r.lootDropChancePct ?? 65))),
            rewardSummary: String(r.rewardSummary || "+150 XP · Редкий трофей"),
          }))
        : existing?.rooms ?? structuredClone(SEED_DUNGEONS[0]!.rooms);
      const saved: CustomDungeonBlueprint = {
        id,
        courseId: String(input.courseId || existing?.courseId || "course-math-5"),
        title: String(input.title || existing?.title || "Новое Подземелье Знаний"),
        biomeStyle: (["ancient_crypt", "neon_mainframe", "orbital_reactor", "clockwork_vault", "crystal_observatory"].includes(String(input.biomeStyle))
          ? input.biomeStyle
          : existing?.biomeStyle ?? "ancient_crypt") as DungeonBiomeStyle,
        floorsCount: Math.max(1, Math.min(10, Number(input.floorsCount ?? existing?.floorsCount ?? 3))),
        partySizeRecommended: Math.max(1, Math.min(8, Number(input.partySizeRecommended ?? existing?.partySizeRecommended ?? 4))),
        modifiers: Array.isArray(input.modifiers)
          ? (input.modifiers.filter((m) => ["fog_of_war", "double_loot", "no_hints_hardcore", "chrono_anomaly"].includes(String(m))) as DungeonModifierId[])
          : existing?.modifiers ?? ["fog_of_war"],
        rooms,
        updatedAt: Date.now(),
      };
      store.putDungeon(saved);
      return saved;
    },
    putArena(a) {
      arenas.set(a.id, a);
    },
    getArena(id) {
      return arenas.get(id);
    },
    listArenas() {
      return [...arenas.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    },
    saveArena(input) {
      const id = input.id && input.id.trim() ? input.id.trim() : `arena-${uuid().slice(0, 8)}`;
      const existing = arenas.get(id);
      const saved: CustomArenaBlueprint = {
        id,
        title: String(input.title || existing?.title || "Новая Боевая Арена"),
        arenaMode: (["1v1_duel", "squad_clash_4v4", "class_battle_royale", "olympiad_speed_blitz"].includes(String(input.arenaMode))
          ? input.arenaMode
          : existing?.arenaMode ?? "1v1_duel") as ArenaModeId,
        environmentStyle: (["archimedes_colosseum", "cyber_grid_dome", "zero_g_station", "grand_alchemist_hall"].includes(String(input.environmentStyle))
          ? input.environmentStyle
          : existing?.environmentStyle ?? "archimedes_colosseum") as ArenaEnvironmentStyle,
        roundsCount: Math.max(3, Math.min(15, Number(input.roundsCount ?? existing?.roundsCount ?? 5))),
        timePerQuestionSec: Math.max(10, Math.min(60, Number(input.timePerQuestionSec ?? existing?.timePerQuestionSec ?? 20))),
        hazardRule: (["none", "sudden_death_combo", "shrinking_timer", "mirror_damage", "boss_interference"].includes(String(input.hazardRule))
          ? input.hazardRule
          : existing?.hazardRule ?? "none") as ArenaHazardRule,
        allowedMechanics: Array.isArray(input.allowedMechanics) && input.allowedMechanics.length
          ? (input.allowedMechanics.filter((m) => ["quiz", "matching", "order", "cloze", "explorable"].includes(String(m))) as ArenaAllowedMechanic[])
          : existing?.allowedMechanics ?? ["quiz", "matching", "order", "cloze"],
        allowStancesAndPotions: input.allowStancesAndPotions !== undefined ? Boolean(input.allowStancesAndPotions) : existing?.allowStancesAndPotions ?? true,
        prizePoolTokens: Math.max(50, Number(input.prizePoolTokens ?? existing?.prizePoolTokens ?? 250)),
        trophyTitle: String(input.trophyTitle || existing?.trophyTitle || "🏆 Чемпион Арены Знаний"),
        updatedAt: Date.now(),
      };
      store.putArena(saved);
      return saved;
    },
    getOverview(courseId) {
      const hpList = store.listHeroPaths(courseId);
      const dgList = store.listDungeons(courseId);
      const arList = store.listArenas();
      const totalBranchingNodes = hpList.reduce((sum, c) => sum + c.nodes.length, 0);
      const totalDungeonRooms = dgList.reduce((sum, d) => sum + d.rooms.length, 0);
      const totalMonsterWavesCount = dgList.reduce(
        (sum, d) => sum + d.rooms.reduce((rSum, r) => rSum + Number(r.monsterCount || 0), 0),
        0,
      );
      return {
        heroPaths: hpList,
        dungeons: dgList,
        arenas: arList,
        telemetry: {
          totalCampaigns: hpList.length,
          totalBranchingNodes,
          totalDungeonBlueprints: dgList.length,
          totalDungeonRooms,
          totalMonsterWavesCount,
          totalArenaRulesets: arList.length,
        },
      };
    },
  };

  return store;
}
