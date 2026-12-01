/**
 * A3. Mnemonic Alchemy, 10 Schools of Cognitive Magic & Two-Currency Ethical Economy (`Coins` vs `Reputation`).
 *
 * Implements:
 * 1. Two Currencies:
 *    - `coins` (Золотые монеты): earned from lessons/quests/streaks; buys cosmetics, scroll drops, streak freeze.
 *    - `reputation` (Репутация Наставника): earned ONLY from helping others (peer review, knowledge relay mentoring,
 *      squad help, high-retention UGC mnemonics); buys spell slots, UGC mnemonics, expert critique tokens,
 *      partner brief entry tickets. Never sells answers or competence.
 * 2. 10 Cognitive Magic Schools (`MnemonicSchool`):
 *    - `loci`, `runes`, `crystallization`, `saga`, `illusion`,
 *      `spirit_interrogation`, `dual_sight`, `portal`, `elemental_rotation`, `maturation`.
 * 3. 4 Mandatory Safeguards:
 *    - Safeguard 1: Finite Active Spell Slots (3 default, upgradeable up to 5 with Reputation).
 *    - Safeguard 2: Memory Decay (`expiresAt` 7-day forgetting curve) + Active Recall recharge + Campfire Sleep mana recovery.
 *    - Safeguard 3: Disabled on Bosses & Certification Exams (`canUseMnemonicsInContext`) with motto:
 *      "Мнемоника поможет вспомнить правило. Понять и применить на боссе — только ты сам."
 *    - Safeguard 4: UGC Student Mnemonic Marketplace + measured `retentionLiftPct` + Reputation Royalties +
 *      «Ученик-Лавочник» (`Apprentice Shopkeeper`) rank & regional stall.
 */

export type MnemonicSchoolId =
  | "loci"
  | "runes"
  | "crystallization"
  | "saga"
  | "illusion"
  | "spirit_interrogation"
  | "dual_sight"
  | "portal"
  | "elemental_rotation"
  | "maturation";

export type MnemonicLanguage = "ru" | "en" | "hi-hinglish" | "sw";

export interface CognitiveMagicSchoolInfo {
  id: MnemonicSchoolId;
  order: number;
  titleRu: string;
  titleEn: string;
  cognitiveMethod: string;
  icon: string;
  manaCost: number;
  retentionBoostPct: number;
  descriptionRu: string;
  templatePromptRu: string;
  exampleRu: string;
}

export const COGNITIVE_MAGIC_SCHOOLS: CognitiveMagicSchoolInfo[] = [
  {
    id: "loci",
    order: 1,
    titleRu: "Чертоги Разума",
    titleEn: "Method of Loci / Memory Palace",
    cognitiveMethod: "Spatial Memory Palace (Method of Loci)",
    icon: "🏛️",
    manaCost: 20,
    retentionBoostPct: 28,
    descriptionRu: "Привязка формул и правил к знакомым комнатам дома или улицам родного квартала.",
    templatePromptRu: "В какой комнате стоит главный символ правила и что он делает?",
    exampleRu: "У порога стоит Знаменатель-Страж (НОК), не пускающий дроби в гостиную, пока они не наденут одинаковые плащи.",
  },
  {
    id: "runes",
    order: 2,
    titleRu: "Руны-Акронимы",
    titleEn: "Acronyms & Acrostics",
    cognitiveMethod: "First-Letter Phonetic Encoding",
    icon: "ᚱ",
    manaCost: 15,
    retentionBoostPct: 22,
    descriptionRu: "Сжатие длинных последовательностей и алгоритмов в звучную фразу по первым буквам.",
    templatePromptRu: "Сложите акроним или фразу из первых букв ключевых шагов:",
    exampleRu: "«Скобки → Степень → Умножение/Деление → Сложение/Вычитание» → Руна «С-С-УД-СВ».",
  },
  {
    id: "crystallization",
    order: 3,
    titleRu: "Кристаллизация",
    titleEn: "Chunking into 3–5 Blocks",
    cognitiveMethod: "Working Memory Chunking (Miller 4±1)",
    icon: "💎",
    manaCost: 15,
    retentionBoostPct: 24,
    descriptionRu: "Группировка разрозненных фактов в 3–5 плотных смысловых кристаллов.",
    templatePromptRu: "Разбейте тему на 3–4 компактных смысловых блока:",
    exampleRu: "[Кристалл 1: Найти НОК] → [Кристалл 2: Домножить числители] → [Кристалл 3: Сложить и сократить].",
  },
  {
    id: "saga",
    order: 4,
    titleRu: "Сказания",
    titleEn: "Narrative / Story Chain",
    cognitiveMethod: "Causal Narrative Chaining",
    icon: "📜",
    manaCost: 20,
    retentionBoostPct: 26,
    descriptionRu: "Превращение сухого алгоритма в короткую приключенческую историю с причиной и следствием.",
    templatePromptRu: "Свяжите шаги правила в короткую историю с героем и препятствием:",
    exampleRu: "Купец Икс (x) был связан коэффициентом 3 и налогом −2; сначала он отдал долг (+2), а затем разделил караван на 3.",
  },
  {
    id: "illusion",
    order: 5,
    titleRu: "Иллюзии Образов",
    titleEn: "Vivid Visual Association",
    cognitiveMethod: "Bizarre & Multisensory Imagery (Von Restorff Effect)",
    icon: "🔮",
    manaCost: 15,
    retentionBoostPct: 25,
    descriptionRu: "Яркий, парадоксальный зрительный образ, который невозможно забыть.",
    templatePromptRu: "Опишите гротескный или яркий визуальный образ для понятия:",
    exampleRu: "Биссектриса — это огненная крыса, которая бегает по углу и делит угол строго пополам.",
  },
  {
    id: "spirit_interrogation",
    order: 6,
    titleRu: "Допрос Духа",
    titleEn: "Feynman Technique — Explain Simply",
    cognitiveMethod: "Feynman Elaborative Interrogation",
    icon: "🕯️",
    manaCost: 25,
    retentionBoostPct: 34,
    descriptionRu: "Объяснение сложного принципа простыми словами так, чтобы понял младший брат или дух-новичок.",
    templatePromptRu: "Объясните правило в двух предложениях без заумных терминов:",
    exampleRu: "Процент — это просто один кусочек пирога, который заранее разрезали ровно на 100 одинаковых долек.",
  },
  {
    id: "dual_sight",
    order: 7,
    titleRu: "Двойное Зрение",
    titleEn: "Dual Coding: Text + Schematic Diagram",
    cognitiveMethod: "Paivio Dual Coding (Verbal + Visuospatial)",
    icon: "👁️",
    manaCost: 20,
    retentionBoostPct: 30,
    descriptionRu: "Одновременная опора на словесную формулу и ASCII/геометрическую схему.",
    templatePromptRu: "Запишите короткую формулу + текстовую схему соотношения:",
    exampleRu: "[ ████░░░░ ] 4/8 = [ ██░░ ] 1/2 — площадь закрашенного прямоугольника не меняется при укрупнении сетки.",
  },
  {
    id: "portal",
    order: 8,
    titleRu: "Портал Аналогий",
    titleEn: "Cultural / Everyday Analogy",
    cognitiveMethod: "Analogical Transfer from Familiar Culture",
    icon: "🌀",
    manaCost: 15,
    retentionBoostPct: 27,
    descriptionRu: "Перенос абстрактного закона на бытовой пример из жизни, кухни, спорта или ремесла.",
    templatePromptRu: "С каким предметом или действием из повседневной жизни совпадает это правило?",
    exampleRu: "Общий знаменатель — как единая валюта на базаре: нельзя сложить 2 рупии и 3 шиллинга без обмена по курсу.",
  },
  {
    id: "elemental_rotation",
    order: 9,
    titleRu: "Ротация Стихий",
    titleEn: "Interleaving Practice",
    cognitiveMethod: "Discriminative Contrast & Interleaving",
    icon: "🌪️",
    manaCost: 25,
    retentionBoostPct: 31,
    descriptionRu: "Чередование похожих, но разных типов задач (сложение vs умножение дробей), чтобы не путать сигнатуры.",
    templatePromptRu: "Как за 2 секунды отличить этот тип задачи от соседнего ложного двойника?",
    exampleRu: "Знак «+» требует общего знаменателя (НОК), а знак «×» бьёт напрямую: числитель на числитель, знаменатель на знаменатель!",
  },
  {
    id: "maturation",
    order: 10,
    titleRu: "Алхимическое Созревание",
    titleEn: "Spaced Repetition Brew",
    cognitiveMethod: "Expanding Interval Consolidation (1d → 3d → 7d → 21d)",
    icon: "⚗️",
    manaCost: 20,
    retentionBoostPct: 35,
    descriptionRu: "Интервальная выдержка эликсира памяти: повтор на грани забывания укрепляет синаптический след втрое.",
    templatePromptRu: "Контрольный вопрос для самопроверки через 1, 3 и 7 дней:",
    exampleRu: "Вспомни без шпаргалки: чему равен (a − b)² и почему удвоенное произведение со знаком минус?",
  },
];

export const MNEMONIC_BOSS_MOTTO_RU =
  "Мнемоника поможет вспомнить правило. Понять и применить на боссе — только ты сам.";

export type LearningContextKind =
  | "lesson"
  | "practice"
  | "homework"
  | "review"
  | "training_camp"
  | "boss"
  | "gatekeeper_boss"
  | "raid_boss"
  | "certification_exam"
  | "oral_defense";

const BLOCKED_MNEMONIC_CONTEXTS: ReadonlySet<string> = new Set([
  "boss",
  "gatekeeper_boss",
  "raid_boss",
  "certification_exam",
  "oral_defense",
]);

/**
 * Safeguard 3: Mnemonics are disabled on Bosses & Certification Exams.
 * Checks if mnemonic spells may be invoked in `contextKind`.
 */
export function canUseMnemonicsInContext(contextKind: string): {
  allowed: boolean;
  contextKind: string;
  mottoRu: string;
  reasonRu: string;
} {
  const normalized = (contextKind || "practice").trim().toLowerCase();
  if (BLOCKED_MNEMONIC_CONTEXTS.has(normalized)) {
    return {
      allowed: false,
      contextKind: normalized,
      mottoRu: MNEMONIC_BOSS_MOTTO_RU,
      reasonRu:
        "Подсказки-мнемоники отключены в битвах с боссами, перехватчиками и на сертификационных экзаменах.",
    };
  }
  return {
    allowed: true,
    contextKind: normalized,
    mottoRu: MNEMONIC_BOSS_MOTTO_RU,
    reasonRu: "Заклинания памяти доступны для тренировки, уроков и самопроверки.",
  };
}

export type ReputationSourceKind =
  | "peer_review"
  | "knowledge_relay"
  | "squad_help"
  | "mnemonic_royalty";

export type ReputationSpendKind =
  | "spell_slot_upgrade"
  | "buy_mnemonic"
  | "expert_critique_token"
  | "partner_brief_ticket";

export interface TwoCurrencyEconomySpec {
  coins: {
    nameRu: string;
    earnedFromRu: string[];
    spentOnRu: string[];
    forbiddenSpendRu: string[];
  };
  reputation: {
    nameRu: string;
    earnedFromRu: string[];
    spentOnRu: string[];
    forbiddenSpendRu: string[];
  };
  ethicalPledgeRu: string;
}

export const TWO_CURRENCY_ECONOMY_SPEC: TwoCurrencyEconomySpec = {
  coins: {
    nameRu: "Золотые Монеты (Coins)",
    earnedFromRu: [
      "Прохождение уроков и квестов",
      "Добрая серия активности (Kind Streaks)",
      "Победы в рейдах и экспедициях",
    ],
    spentOnRu: [
      "Косметика героя и питомца",
      "Свитки призыва у странствующего торговца",
      "Заморозка серии и походные зелья",
    ],
    forbiddenSpendRu: [
      "Покупка готовых ответов на контрольных",
      "Покупка оценок или сертификатов",
    ],
  },
  reputation: {
    nameRu: "Репутация Наставника (Reputation)",
    earnedFromRu: [
      "Взаимная проверка работ сверстников (Peer Review)",
      "Обучение младших в Эстафете Знаний (Knowledge Relay)",
      "Помощь соратникам по отряду (Squad Help)",
      "Роялти за эффективные мнемоники на Ярмарке (Retention Lift)",
    ],
    spentOnRu: [
      "Расширение активных слотов памяти (с 3 до 5)",
      "Покупка проверенных мнемоник других учеников",
      "Токены экспертного разбора проекта",
      "Допуск к партнёрским брифам и стажировкам",
    ],
    forbiddenSpendRu: [
      "Никогда не продаёт готовые ответы или пропуск босса",
      "Нельзя купить за деньги или нафармить в одиночку без пользы другим",
    ],
  },
  ethicalPledgeRu:
    "Монеты награждают личный труд. Репутация рождается только из помощи другим и открывает путь к мастерству, но никогда не подменяет знания.",
};

export interface AlchemyWallet {
  userId: string;
  coins: number;
  reputation: number;
  maxActiveSlots: number;        // default 3, max 5
  shopkeeperRank: "novice" | "apprentice_shopkeeper" | "master_alchemist";
  shopkeeperTitleRu: string;
  shopkeeperUnlocked: boolean;
  manaCurrent: number;
  manaMax: number;
  lastCampfireSleepAt: number | null;
  expertCritiqueTokens: number;
  partnerBriefTickets: number;
}

export interface MnemonicSpell {
  id: string;
  userId: string;
  unitId: string;
  unitTitle: string;
  courseId: string;
  school: MnemonicSchoolId;
  language: MnemonicLanguage;
  title: string;
  mnemonicText: string;
  visualAnchor: string;
  isEquipped: boolean;
  stabilityDays: number;
  createdAt: number;
  lastRechargedAt: number;
  expiresAt: number;             // Safeguard 2: 7-day decay window unless recharged
  decayed: boolean;              // computed dynamically from `now >= expiresAt`
  retentionLiftPct: number;
  usesCount: number;
}

export interface MarketMnemonicListing {
  id: string;
  spellId: string;
  authorId: string;
  authorName: string;
  unitId: string;
  unitTitle: string;
  courseId: string;
  school: MnemonicSchoolId;
  language: MnemonicLanguage;
  regionTag: string;
  title: string;
  mnemonicText: string;
  visualAnchor: string;
  priceReputation: number;
  purchasesCount: number;
  sampleSize: number;
  avgRetentionLiftPct: number;   // measured delta in recall % after equipping this mnemonic
  royaltiesPaidReputation: number;
  createdAt: number;
}

export const DEFAULT_ACTIVE_SPELL_SLOTS = 3;
export const MAX_ACTIVE_SPELL_SLOTS = 5;
export const SLOT_UPGRADE_REPUTATION_COST = 35;
export const SPELL_DECAY_WINDOW_MS = 7 * 86_400_000; // 7 days

const SEED_MARKET_LISTINGS: MarketMnemonicListing[] = [
  {
    id: "mkt-loci-fractions-ru",
    spellId: "seed-spell-1",
    authorId: "u-arina",
    authorName: "Арина (Ученик-Лавочник)",
    unitId: "les-1",
    unitTitle: "Сложение дробей с разными знаменателями",
    courseId: "course-math-5",
    school: "loci",
    language: "ru",
    regionTag: "RU / СНГ",
    title: "Страж Порога НОК в Прихожей",
    mnemonicText:
      "Представь дверь своего дома: у порога стоит Страж-Знаменатель. Пока две дроби (1/2 и 1/3) не наденут плащи одного цвета (6), в гостиную сложения их не пустят!",
    visualAnchor: "🏛️ Дверь прихожей → Страж №6 → Плащи числителей 3/6 и 2/6",
    priceReputation: 15,
    purchasesCount: 28,
    sampleSize: 24,
    avgRetentionLiftPct: 31.5,
    royaltiesPaidReputation: 84,
    createdAt: Date.now() - 5 * 86_400_000,
  },
  {
    id: "mkt-portal-ratios-hinglish",
    spellId: "seed-spell-2",
    authorId: "u-aarav",
    authorName: "Алексей (ученик)",
    unitId: "les-2",
    unitTitle: "Пропорции и отношения величин",
    courseId: "course-math-5",
    school: "portal",
    language: "ru",
    regionTag: "RU / СНГ",
    title: "Портал пропорций: рецепт 2:1",
    mnemonicText:
      "Представь рецепт на двоих: две части одного ингредиента и одна часть другого. Для шести порций умножь обе части на три — получится 6:3. Пропорции не складывают, их масштабируют.",
    visualAnchor: "🌀 2:1 → ×3 → 6:3",
    priceReputation: 12,
    purchasesCount: 19,
    sampleSize: 16,
    avgRetentionLiftPct: 27.8,
    royaltiesPaidReputation: 57,
    createdAt: Date.now() - 4 * 86_400_000,
  },
  {
    id: "mkt-saga-equations-sw",
    spellId: "seed-spell-3",
    authorId: "u-amina",
    authorName: "Амина (ученица)",
    unitId: "les-3",
    unitTitle: "Линейные уравнения и баланс весов",
    courseId: "course-math-5",
    school: "saga",
    language: "ru",
    regionTag: "RU / СНГ",
    title: "Весы для линейных уравнений",
    mnemonicText:
      "Убери 2 с обеих сторон уравнения 3x + 2 = 14, чтобы равновесие сохранилось. Затем раздели обе стороны на 3: x = 4.",
    visualAnchor: "⚖️ Убрать 2 с обеих сторон → разделить на 3 → x = 4",
    priceReputation: 12,
    purchasesCount: 14,
    sampleSize: 12,
    avgRetentionLiftPct: 24.2,
    royaltiesPaidReputation: 42,
    createdAt: Date.now() - 3 * 86_400_000,
  },
  {
    id: "mkt-feynman-percent-en",
    spellId: "seed-spell-4",
    authorId: "u-lucas",
    authorName: "Лукас (ученик)",
    unitId: "les-4",
    unitTitle: "Проценты и десятичные переходы",
    courseId: "course-math-5",
    school: "spirit_interrogation",
    language: "ru",
    regionTag: "RU / СНГ",
    title: "Мозаика из ста плиток",
    mnemonicText:
      "Процент означает «из ста». 25% — это 25 подсвеченных плиток на поле 10×10, то есть четверть (1/4) всего поля.",
    visualAnchor: "🕯️ 10×10 → 25 плиток = 0,25 = 1/4",
    priceReputation: 10,
    purchasesCount: 22,
    sampleSize: 18,
    avgRetentionLiftPct: 29.0,
    royaltiesPaidReputation: 66,
    createdAt: Date.now() - 2 * 86_400_000,
  },
];

export interface AlchemyMnemonicsStore {
  getWallet(userId: string): AlchemyWallet;
  addCoins(userId: string, amount: number): AlchemyWallet;
  getState(userId: string, now?: number): {
    wallet: AlchemyWallet;
    schools: CognitiveMagicSchoolInfo[];
    economySpec: TwoCurrencyEconomySpec;
    spells: MnemonicSpell[];
    equippedSpells: MnemonicSpell[];
    marketListings: MarketMnemonicListing[];
    bossMottoRu: string;
  };
  craftSpell(
    userId: string,
    input: {
      unitId: string;
      unitTitle?: string | undefined;
      courseId?: string | undefined;
      school: MnemonicSchoolId;
      language?: MnemonicLanguage | undefined;
      title: string;
      mnemonicText: string;
      visualAnchor?: string | undefined;
      equipImmediately?: boolean | undefined;
    },
    now?: number,
  ): { spell: MnemonicSpell; wallet: AlchemyWallet } | { error: string; messageRu: string };
  equipSpell(
    userId: string,
    spellId: string,
    equip: boolean,
    now?: number,
  ): { spell: MnemonicSpell; equippedCount: number; maxActiveSlots: number } | { error: string; messageRu: string };
  rechargeSpell(
    userId: string,
    spellId: string,
    recallAnswerText?: string | undefined,
    now?: number,
  ): { spell: MnemonicSpell; stabilityDays: number; expiresAt: number; xpBonus: number } | { error: string };
  campfireSleep(
    userId: string,
    now?: number,
  ): { wallet: AlchemyWallet; refreshedSpellsCount: number; messageRu: string };
  upgradeSpellSlots(
    userId: string,
  ): { wallet: AlchemyWallet; previousSlots: number; newSlots: number } | { error: string; messageRu: string };
  earnReputation(
    userId: string,
    source: ReputationSourceKind,
    amount?: number | undefined,
  ): { wallet: AlchemyWallet; addedReputation: number; source: ReputationSourceKind };
  spendReputation(
    userId: string,
    kind: ReputationSpendKind,
    amount?: number | undefined,
  ): { wallet: AlchemyWallet; spentReputation: number; kind: ReputationSpendKind } | { error: string; messageRu: string };
  publishToMarket(
    userId: string,
    input: {
      spellId: string;
      authorName?: string | undefined;
      priceReputation?: number | undefined;
      regionTag?: string | undefined;
    },
    now?: number,
  ): { listing: MarketMnemonicListing; wallet: AlchemyWallet } | { error: string; messageRu: string };
  buyFromMarket(
    buyerUserId: string,
    listingId: string,
    now?: number,
  ): {
    listing: MarketMnemonicListing;
    acquiredSpell: MnemonicSpell;
    buyerWallet: AlchemyWallet;
    royaltyPaidToAuthor: number;
  } | { error: string; messageRu: string };
  recordMarketOutcome(
    userId: string,
    listingId: string,
    input: {
      baselineRecallPct?: number | undefined;
      postMnemonicRecallPct?: number | undefined;
      recalledCorrectly?: boolean | undefined;
    },
  ): {
    listing: MarketMnemonicListing;
    measuredLiftPct: number;
    royaltyAwarded: number;
    authorWallet: AlchemyWallet;
  } | { error: string };
}

export function memAlchemyMnemonicsStore(): AlchemyMnemonicsStore {
  const wallets = new Map<string, AlchemyWallet>();
  const spellsByUser = new Map<string, MnemonicSpell[]>();
  const market = new Map<string, MarketMnemonicListing>();

  for (const item of SEED_MARKET_LISTINGS) {
    market.set(item.id, { ...item });
  }

  function ensureWallet(userId: string): AlchemyWallet {
    const uid = userId || "student";
    let w = wallets.get(uid);
    if (!w) {
      w = {
        userId: uid,
        coins: 120,
        reputation: 60,
        maxActiveSlots: DEFAULT_ACTIVE_SPELL_SLOTS,
        shopkeeperRank: "novice",
        shopkeeperTitleRu: "Formula seeker",
        shopkeeperUnlocked: false,
        manaCurrent: 100,
        manaMax: 100,
        lastCampfireSleepAt: null,
        expertCritiqueTokens: 1,
        partnerBriefTickets: 0,
      };
      wallets.set(uid, w);
    }
    return w;
  }

  function ensureSpells(userId: string, now = Date.now()): MnemonicSpell[] {
    const uid = userId || "student";
    let list = spellsByUser.get(uid);
    if (!list) {
      list = [
        {
          id: `sp-${uid}-loci-1`,
          userId: uid,
          unitId: "les-1",
          unitTitle: "Сложение дробей с разными знаменателями",
          courseId: "course-math-5",
          school: "loci",
          language: "ru",
          title: "Страж Порога НОК",
          mnemonicText:
            "У порога дома стоит Страж-Знаменатель: дроби входят только в одинаковых плащах общего знаменателя.",
          visualAnchor: "🏛️ Прихожая → Страж НОК → Сложение числителей",
          isEquipped: true,
          stabilityDays: 7,
          createdAt: now - 2 * 86_400_000,
          lastRechargedAt: now - 2 * 86_400_000,
          expiresAt: now + 5 * 86_400_000,
          decayed: false,
          retentionLiftPct: 28,
          usesCount: 4,
        },
        {
          id: `sp-${uid}-illusion-2`,
          userId: uid,
          unitId: "les-2",
          unitTitle: "Биссектриса и свойства углов",
          courseId: "course-math-5",
          school: "illusion",
          language: "ru",
          title: "Огненная Биссектриса",
          mnemonicText:
            "Биссектриса — это крыса, которая бегает по углу и делит угол ровно пополам лазерным лучом.",
          visualAnchor: "🔮 Луч делит угол α на α/2 и α/2",
          isEquipped: true,
          stabilityDays: 7,
          createdAt: now - 86_400_000,
          lastRechargedAt: now - 86_400_000,
          expiresAt: now + 6 * 86_400_000,
          decayed: false,
          retentionLiftPct: 25,
          usesCount: 3,
        },
      ];
      spellsByUser.set(uid, list);
    }
    // Recompute decay status against `now`
    for (const sp of list) {
      sp.decayed = now >= sp.expiresAt;
    }
    return list;
  }

  function updateShopkeeperStatus(w: AlchemyWallet, uid: string) {
    const myListings = [...market.values()].filter((m) => m.authorId === uid);
    const hasEffective = myListings.some((m) => m.avgRetentionLiftPct >= 10 || m.purchasesCount >= 1);
    if (myListings.length >= 1 && hasEffective) {
      w.shopkeeperUnlocked = true;
      if (myListings.some((m) => m.avgRetentionLiftPct >= 25 && m.purchasesCount >= 3)) {
        w.shopkeeperRank = "master_alchemist";
        w.shopkeeperTitleRu = "Алхимик местной лавки";
      } else {
        w.shopkeeperRank = "apprentice_shopkeeper";
        w.shopkeeperTitleRu = "Apprentice shopkeeper";
      }
    }
  }

  const store: AlchemyMnemonicsStore = {
    getWallet(userId) {
      const w = ensureWallet(userId);
      updateShopkeeperStatus(w, userId || "student");
      return { ...w };
    },

    addCoins(userId, amount) {
      const w = ensureWallet(userId);
      w.coins = Math.max(0, w.coins + Math.round(amount || 0));
      updateShopkeeperStatus(w, userId || "student");
      return { ...w };
    },

    getState(userId, now = Date.now()) {
      const uid = userId || "student";
      const wallet = ensureWallet(uid);
      updateShopkeeperStatus(wallet, uid);
      const spells = ensureSpells(uid, now).map((s) => ({ ...s }));
      const equippedSpells = spells.filter((s) => s.isEquipped && !s.decayed);
      const marketListings = [...market.values()]
        .sort((a, b) => b.avgRetentionLiftPct - a.avgRetentionLiftPct)
        .map((m) => ({ ...m }));

      return {
        wallet: { ...wallet },
        schools: COGNITIVE_MAGIC_SCHOOLS,
        economySpec: TWO_CURRENCY_ECONOMY_SPEC,
        spells,
        equippedSpells,
        marketListings,
        bossMottoRu: MNEMONIC_BOSS_MOTTO_RU,
      };
    },

    craftSpell(userId, input, now = Date.now()) {
      const uid = userId || "student";
      const schoolInfo = COGNITIVE_MAGIC_SCHOOLS.find((s) => s.id === input.school);
      if (!schoolInfo) {
        return { error: "BAD_SCHOOL", messageRu: "Неизвестная школа когнитивной магии." };
      }
      const title = (input.title || "").trim();
      const text = (input.mnemonicText || "").trim();
      if (!title || !text) {
        return { error: "EMPTY_MNEMONIC", messageRu: "Укажите название и текст мнемонической формулы." };
      }
      const wallet = ensureWallet(uid);
      if (wallet.manaCurrent < schoolInfo.manaCost) {
        return {
          error: "LOW_MANA",
          messageRu: `Недостаточно маны (${wallet.manaCurrent}/${schoolInfo.manaCost}). Отдохните у костра (Campfire Sleep), чтобы восстановить силы.`,
        };
      }

      const spells = ensureSpells(uid, now);
      const activeCount = spells.filter((s) => s.isEquipped && !s.decayed).length;
      const wantEquip = input.equipImmediately !== false;
      if (wantEquip && activeCount >= wallet.maxActiveSlots) {
        return {
          error: "SPELL_SLOTS_FULL",
          messageRu: `Все активные слоты памяти заняты (${activeCount}/${wallet.maxActiveSlots}). Снимите одно заклинание или расширьте слоты за Репутацию (до ${MAX_ACTIVE_SPELL_SLOTS}).`,
        };
      }

      wallet.manaCurrent = Math.max(0, wallet.manaCurrent - schoolInfo.manaCost);
      const spell: MnemonicSpell = {
        id: `sp-${uid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        userId: uid,
        unitId: (input.unitId || "les-1").trim(),
        unitTitle: (input.unitTitle || "Узел знаний").trim(),
        courseId: (input.courseId || "course-math-5").trim(),
        school: schoolInfo.id,
        language: input.language || "ru",
        title: title.slice(0, 120),
        mnemonicText: text.slice(0, 600),
        visualAnchor: (input.visualAnchor || `${schoolInfo.icon} ${schoolInfo.titleRu}`).slice(0, 200),
        isEquipped: wantEquip,
        stabilityDays: 7,
        createdAt: now,
        lastRechargedAt: now,
        expiresAt: now + SPELL_DECAY_WINDOW_MS,
        decayed: false,
        retentionLiftPct: schoolInfo.retentionBoostPct,
        usesCount: 1,
      };
      spells.push(spell);
      return { spell: { ...spell }, wallet: { ...wallet } };
    },

    equipSpell(userId, spellId, equip, now = Date.now()) {
      const uid = userId || "student";
      const wallet = ensureWallet(uid);
      const spells = ensureSpells(uid, now);
      const target = spells.find((s) => s.id === spellId);
      if (!target) {
        return { error: "SPELL_NOT_FOUND", messageRu: "Заклинание памяти не найдено." };
      }
      if (equip && !target.isEquipped) {
        const activeCount = spells.filter((s) => s.isEquipped && !s.decayed).length;
        if (activeCount >= wallet.maxActiveSlots) {
          return {
            error: "SPELL_SLOTS_FULL",
            messageRu: `Достигнут предел активных слотов памяти (${activeCount}/${wallet.maxActiveSlots}).`,
          };
        }
      }
      target.isEquipped = equip;
      const equippedCount = spells.filter((s) => s.isEquipped && !s.decayed).length;
      return {
        spell: { ...target },
        equippedCount,
        maxActiveSlots: wallet.maxActiveSlots,
      };
    },

    rechargeSpell(userId, spellId, recallAnswerText, now = Date.now()) {
      const uid = userId || "student";
      const spells = ensureSpells(uid, now);
      const target = spells.find((s) => s.id === spellId);
      if (!target) return { error: "SPELL_NOT_FOUND" };
      const bonus = recallAnswerText && recallAnswerText.trim().length >= 3 ? 7 : 5;
      target.stabilityDays = Math.min(60, target.stabilityDays + bonus);
      target.lastRechargedAt = now;
      target.expiresAt = now + target.stabilityDays * 86_400_000;
      target.decayed = false;
      target.usesCount += 1;
      return {
        spell: { ...target },
        stabilityDays: target.stabilityDays,
        expiresAt: target.expiresAt,
        xpBonus: 15,
      };
    },

    campfireSleep(userId, now = Date.now()) {
      const uid = userId || "student";
      const wallet = ensureWallet(uid);
      wallet.manaCurrent = wallet.manaMax;
      wallet.lastCampfireSleepAt = now;
      const spells = ensureSpells(uid, now);
      let refreshed = 0;
      for (const sp of spells) {
        if (sp.isEquipped) {
          sp.expiresAt = Math.max(sp.expiresAt, now + SPELL_DECAY_WINDOW_MS);
          sp.decayed = false;
          refreshed += 1;
        }
      }
      return {
        wallet: { ...wallet },
        refreshedSpellsCount: refreshed,
        messageRu: `Сон у костра восстановил Ману до ${wallet.manaMax}/${wallet.manaMax} и укрепил ${refreshed} активных заклинаний памяти во сне (консолидация памяти).`,
      };
    },

    upgradeSpellSlots(userId) {
      const uid = userId || "student";
      const wallet = ensureWallet(uid);
      if (wallet.maxActiveSlots >= MAX_ACTIVE_SPELL_SLOTS) {
        return {
          error: "MAX_SLOTS_REACHED",
          messageRu: `Достигнут абсолютный максимум активных слотов памяти (${MAX_ACTIVE_SPELL_SLOTS}).`,
        };
      }
      if (wallet.reputation < SLOT_UPGRADE_REPUTATION_COST) {
        return {
          error: "INSUFFICIENT_REPUTATION",
          messageRu: `Нужно ${SLOT_UPGRADE_REPUTATION_COST} ед. Репутации Наставника (сейчас ${wallet.reputation}). Помогите одноклассникам в Ревью или Эстафете Знаний!`,
        };
      }
      const previousSlots = wallet.maxActiveSlots;
      wallet.reputation -= SLOT_UPGRADE_REPUTATION_COST;
      wallet.maxActiveSlots += 1;
      return {
        wallet: { ...wallet },
        previousSlots,
        newSlots: wallet.maxActiveSlots,
      };
    },

    earnReputation(userId, source, amount) {
      const uid = userId || "student";
      const wallet = ensureWallet(uid);
      const defaultAmounts: Record<ReputationSourceKind, number> = {
        peer_review: 15,
        knowledge_relay: 20,
        squad_help: 12,
        mnemonic_royalty: 10,
      };
      const added = Math.max(1, amount ?? defaultAmounts[source] ?? 10);
      wallet.reputation += added;
      return {
        wallet: { ...wallet },
        addedReputation: added,
        source,
      };
    },

    spendReputation(userId, kind, amount) {
      const uid = userId || "student";
      const wallet = ensureWallet(uid);
      const defaultCosts: Record<ReputationSpendKind, number> = {
        spell_slot_upgrade: SLOT_UPGRADE_REPUTATION_COST,
        buy_mnemonic: 12,
        expert_critique_token: 25,
        partner_brief_ticket: 40,
      };
      const cost = Math.max(1, amount ?? defaultCosts[kind] ?? 15);
      if (wallet.reputation < cost) {
        return {
          error: "INSUFFICIENT_REPUTATION",
          messageRu: `Недостаточно Репутации Наставника (${wallet.reputation}/${cost}).`,
        };
      }
      wallet.reputation -= cost;
      if (kind === "expert_critique_token") wallet.expertCritiqueTokens += 1;
      if (kind === "partner_brief_ticket") wallet.partnerBriefTickets += 1;
      if (kind === "spell_slot_upgrade" && wallet.maxActiveSlots < MAX_ACTIVE_SPELL_SLOTS) {
        wallet.maxActiveSlots += 1;
      }
      return {
        wallet: { ...wallet },
        spentReputation: cost,
        kind,
      };
    },

    publishToMarket(userId, input, now = Date.now()) {
      const uid = userId || "student";
      const wallet = ensureWallet(uid);
      const spells = ensureSpells(uid, now);
      const spell = spells.find((s) => s.id === input.spellId);
      if (!spell) {
        return { error: "SPELL_NOT_FOUND", messageRu: "Сначала создайте мнемонику в кузнице алхимии." };
      }
      const price = Math.max(5, Math.min(50, Math.round(input.priceReputation ?? 12)));
      const regionMap: Record<MnemonicLanguage, string> = {
        ru: "RU / СНГ",
        en: "RU / СНГ",
        "hi-hinglish": "RU / СНГ",
        sw: "RU / СНГ",
      };
      const listing: MarketMnemonicListing = {
        id: `mkt-${uid}-${Date.now()}`,
        spellId: spell.id,
        authorId: uid,
        authorName: (input.authorName || "Ученик-Алхимик").trim(),
        unitId: spell.unitId,
        unitTitle: spell.unitTitle,
        courseId: spell.courseId,
        school: spell.school,
        language: spell.language,
        regionTag: input.regionTag || regionMap[spell.language] || "RU / СНГ",
        title: spell.title,
        mnemonicText: spell.mnemonicText,
        visualAnchor: spell.visualAnchor,
        priceReputation: price,
        purchasesCount: 0,
        sampleSize: 1,
        avgRetentionLiftPct: spell.retentionLiftPct,
        royaltiesPaidReputation: 0,
        createdAt: now,
      };
      market.set(listing.id, listing);
      wallet.reputation += 10; // initial craftsmanship reputation bonus
      updateShopkeeperStatus(wallet, uid);
      return { listing: { ...listing }, wallet: { ...wallet } };
    },

    buyFromMarket(buyerUserId, listingId, now = Date.now()) {
      const buyerId = buyerUserId || "student";
      const listing = market.get(listingId);
      if (!listing) {
        return { error: "LISTING_NOT_FOUND", messageRu: "Свиток на ярмарке не найден." };
      }
      const buyerWallet = ensureWallet(buyerId);
      if (buyerWallet.reputation < listing.priceReputation) {
        return {
          error: "INSUFFICIENT_REPUTATION",
          messageRu: `Нужно ${listing.priceReputation} Репутации для покупки этой мнемоники.`,
        };
      }
      buyerWallet.reputation -= listing.priceReputation;

      const royalty = Math.max(3, Math.round(listing.priceReputation * 0.4));
      listing.purchasesCount += 1;
      listing.royaltiesPaidReputation += royalty;

      const authorWallet = ensureWallet(listing.authorId);
      authorWallet.reputation += royalty;
      updateShopkeeperStatus(authorWallet, listing.authorId);

      const buyerSpells = ensureSpells(buyerId, now);
      const activeCount = buyerSpells.filter((s) => s.isEquipped && !s.decayed).length;
      const acquiredSpell: MnemonicSpell = {
        id: `sp-bought-${buyerId}-${Date.now()}`,
        userId: buyerId,
        unitId: listing.unitId,
        unitTitle: listing.unitTitle,
        courseId: listing.courseId,
        school: listing.school,
        language: listing.language,
        title: listing.title,
        mnemonicText: listing.mnemonicText,
        visualAnchor: listing.visualAnchor,
        isEquipped: activeCount < buyerWallet.maxActiveSlots,
        stabilityDays: 7,
        createdAt: now,
        lastRechargedAt: now,
        expiresAt: now + SPELL_DECAY_WINDOW_MS,
        decayed: false,
        retentionLiftPct: listing.avgRetentionLiftPct,
        usesCount: 1,
      };
      buyerSpells.push(acquiredSpell);

      return {
        listing: { ...listing },
        acquiredSpell: { ...acquiredSpell },
        buyerWallet: { ...buyerWallet },
        royaltyPaidToAuthor: royalty,
      };
    },

    recordMarketOutcome(_userId, listingId, input) {
      const listing = market.get(listingId);
      if (!listing) return { error: "LISTING_NOT_FOUND" };
      const base = input.baselineRecallPct ?? 55;
      const post =
        input.postMnemonicRecallPct ??
        (input.recalledCorrectly === false ? base + 5 : base + 30);
      const measuredLiftPct = Math.max(0, +(post - base).toFixed(1));

      const prevTotal = listing.avgRetentionLiftPct * listing.sampleSize;
      listing.sampleSize += 1;
      listing.avgRetentionLiftPct = +((prevTotal + measuredLiftPct) / listing.sampleSize).toFixed(1);

      // Royalties scale with measured retention lift!
      const royaltyAwarded = measuredLiftPct >= 20 ? 8 : measuredLiftPct >= 10 ? 5 : 2;
      listing.royaltiesPaidReputation += royaltyAwarded;

      const authorWallet = ensureWallet(listing.authorId);
      authorWallet.reputation += royaltyAwarded;
      updateShopkeeperStatus(authorWallet, listing.authorId);

      return {
        listing: { ...listing },
        measuredLiftPct,
        royaltyAwarded,
        authorWallet: { ...authorWallet },
      };
    },
  };

  return store;
}
