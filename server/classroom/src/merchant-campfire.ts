/**
 * Proposal #7: Knowledge Merchant ("Торговец Знаниями") & Interactive Campfire Rest ("Привал у костра").
 *
 * Part A — Knowledge Merchant:
 *   - 7 study-utility & tactical items (Streak Freeze, Focus Elixir +50% XP,
 *     Sage's Lantern, Aegis Buckler, Vitality Tonic, Mystery Lore Scroll,
 *     Knowledge Scroll).
 *   - Riddle Barter ("Сторговаться за знание"): answer a curriculum riddle to
 *     unlock a 40% coin discount + +5 XP before buying.
 *
 * Part B — Interactive Campfire Rest:
 *   - Memory Spark ("Подбросить хворост"): daily recall question + mood check-in
 *     ignites the campfire and grants Well-Rested (+25% XP), +15 XP, and +5/+10 coins.
 *   - Squad Campfire Stew ("Общий котелок отряда"): squad members pool coins
 *     (target 45) to activate a squad-wide Boss Raid buff (+1 Shield & +1 Potion).
 *   - Mindful Fire Break ("Передышка у огня"): guided breathing ritual that
 *     awards +10 coins, +10 XP, and +1 Well-Rested charge.
 */

import type { ItemKind } from "./items";

export type MerchantCategory = "protection" | "buff" | "tactical" | "mystery" | "card";
export type MerchantItemId =
  | "streak_freeze"
  | "focus_elixir"
  | "sage_lantern"
  | "aegis_buckler"
  | "vitality_tonic"
  | "mystery_scroll"
  | "knowledge_scroll";

export interface MerchantRiddle {
  prompt: string;
  options: string[];
  correctIndex: number;
  promptKey: string;
  optionKeys: string[];
}

export interface MerchantCatalogItem {
  id: MerchantItemId;
  category: MerchantCategory;
  icon: "flame" | "bolt" | "insight" | "shield" | "potion" | "star";
  basePrice: number;
  discountedPrice: number;
  titleKey: string;
  descKey: string;
  titleEn: string;
  descEn: string;
  riddle: MerchantRiddle;
}

export const HAGGLE_DISCOUNT_FACTOR = 0.6; // -40% discount
export const HAGGLE_XP = 5;
export const MYSTERY_SCROLL_XP = 25;
export const SPARK_XP = 15;
export const SPARK_COINS_BASE = 5;
export const SPARK_COINS_CORRECT = 10;
export const MINDFUL_BREAK_COINS = 10;
export const MINDFUL_BREAK_XP = 10;
export const STEW_DEFAULT_CONTRIBUTION = 15;
export const STEW_DEFAULT_TARGET = 45;

export const discountedPriceFor = (basePrice: number): number =>
  Math.ceil(basePrice * HAGGLE_DISCOUNT_FACTOR);

export const MERCHANT_CATALOG: readonly MerchantCatalogItem[] = [
  {
    id: "streak_freeze",
    category: "protection",
    icon: "flame",
    basePrice: 35,
    discountedPrice: discountedPriceFor(35), // 21
    titleKey: "classroom.merchant.item.streak_freeze.title",
    descKey: "classroom.merchant.item.streak_freeze.desc",
    titleEn: "Streak Freeze Ember",
    descEn: "Protects your daily learning streak across one missed day.",
    riddle: {
      prompt: "What is 3/4 + 1/4 expressed as a whole number?",
      options: ["1", "2", "3/8", "4/8"],
      correctIndex: 0,
      promptKey: "classroom.merchant.riddle.streak_freeze.q",
      optionKeys: [
        "classroom.merchant.riddle.streak_freeze.o1",
        "classroom.merchant.riddle.streak_freeze.o2",
        "classroom.merchant.riddle.streak_freeze.o3",
        "classroom.merchant.riddle.streak_freeze.o4",
      ],
    },
  },
  {
    id: "focus_elixir",
    category: "buff",
    icon: "bolt",
    basePrice: 30,
    discountedPrice: discountedPriceFor(30), // 18
    titleKey: "classroom.merchant.item.focus_elixir.title",
    descKey: "classroom.merchant.item.focus_elixir.desc",
    titleEn: "Focus Elixir (+50% XP)",
    descEn: "Grants +1 XP boost charge (+50% XP on your next lesson or moment).",
    riddle: {
      prompt: "If a train travels 120 km in 2 hours, what is its average speed?",
      options: ["40 km/h", "60 km/h", "80 km/h", "240 km/h"],
      correctIndex: 1,
      promptKey: "classroom.merchant.riddle.focus_elixir.q",
      optionKeys: [
        "classroom.merchant.riddle.focus_elixir.o1",
        "classroom.merchant.riddle.focus_elixir.o2",
        "classroom.merchant.riddle.focus_elixir.o3",
        "classroom.merchant.riddle.focus_elixir.o4",
      ],
    },
  },
  {
    id: "sage_lantern",
    category: "tactical",
    icon: "insight",
    basePrice: 25,
    discountedPrice: discountedPriceFor(25), // 15
    titleKey: "classroom.merchant.item.sage_lantern.title",
    descKey: "classroom.merchant.item.sage_lantern.desc",
    titleEn: "Sage's Lantern",
    descEn: "Adds +1 Insight scroll to your Boss Raid bag for revealing lesson hints.",
    riddle: {
      prompt: "Which gas do green leaves absorb from the air to make food?",
      options: ["Oxygen", "Carbon dioxide", "Nitrogen", "Hydrogen"],
      correctIndex: 1,
      promptKey: "classroom.merchant.riddle.sage_lantern.q",
      optionKeys: [
        "classroom.merchant.riddle.sage_lantern.o1",
        "classroom.merchant.riddle.sage_lantern.o2",
        "classroom.merchant.riddle.sage_lantern.o3",
        "classroom.merchant.riddle.sage_lantern.o4",
      ],
    },
  },
  {
    id: "aegis_buckler",
    category: "tactical",
    icon: "shield",
    basePrice: 20,
    discountedPrice: discountedPriceFor(20), // 12
    titleKey: "classroom.merchant.item.aegis_buckler.title",
    descKey: "classroom.merchant.item.aegis_buckler.desc",
    titleEn: "Aegis Buckler",
    descEn: "Adds +1 Guardian Shield to block stamina loss on a missed raid question.",
    riddle: {
      prompt: "A recipe uses rice and dal in the ratio 3 : 1. For 6 cups of rice, how much dal is needed?",
      options: ["1 cup", "2 cups", "3 cups", "18 cups"],
      correctIndex: 1,
      promptKey: "classroom.merchant.riddle.aegis_buckler.q",
      optionKeys: [
        "classroom.merchant.riddle.aegis_buckler.o1",
        "classroom.merchant.riddle.aegis_buckler.o2",
        "classroom.merchant.riddle.aegis_buckler.o3",
        "classroom.merchant.riddle.aegis_buckler.o4",
      ],
    },
  },
  {
    id: "vitality_tonic",
    category: "tactical",
    icon: "potion",
    basePrice: 15,
    discountedPrice: discountedPriceFor(15), // 9
    titleKey: "classroom.merchant.item.vitality_tonic.title",
    descKey: "classroom.merchant.item.vitality_tonic.desc",
    titleEn: "Vitality Tonic",
    descEn: "Adds +1 Stamina Potion to restore energy during Boss Raids.",
    riddle: {
      prompt: "What is ₹12.50 + ₹7.75?",
      options: ["₹19.25", "₹20.25", "₹20.75", "₹21.25"],
      correctIndex: 1,
      promptKey: "classroom.merchant.riddle.vitality_tonic.q",
      optionKeys: [
        "classroom.merchant.riddle.vitality_tonic.o1",
        "classroom.merchant.riddle.vitality_tonic.o2",
        "classroom.merchant.riddle.vitality_tonic.o3",
        "classroom.merchant.riddle.vitality_tonic.o4",
      ],
    },
  },
  {
    id: "mystery_scroll",
    category: "mystery",
    icon: "star",
    basePrice: 40,
    discountedPrice: discountedPriceFor(40), // 24
    titleKey: "classroom.merchant.item.mystery_scroll.title",
    descKey: "classroom.merchant.item.mystery_scroll.desc",
    titleEn: "Mystery Lore Scroll",
    descEn: "Unseals +1 random Boss Raid battle item and +25 bonus XP.",
    riddle: {
      prompt: "What is the value of 2³ × 5?",
      options: ["30", "40", "25", "80"],
      correctIndex: 1,
      promptKey: "classroom.merchant.riddle.mystery_scroll.q",
      optionKeys: [
        "classroom.merchant.riddle.mystery_scroll.o1",
        "classroom.merchant.riddle.mystery_scroll.o2",
        "classroom.merchant.riddle.mystery_scroll.o3",
        "classroom.merchant.riddle.mystery_scroll.o4",
      ],
    },
  },
  {
    id: "knowledge_scroll",
    category: "card",
    icon: "insight",
    basePrice: 25,
    discountedPrice: discountedPriceFor(25), // 15
    titleKey: "classroom.merchant.item.knowledge_scroll.title",
    descKey: "classroom.merchant.item.knowledge_scroll.desc",
    titleEn: "Knowledge Scroll",
    descEn: "Unseals one knowledge card from your course's battle deck.",
    riddle: {
      prompt: "Which shape has three sides and three angles?",
      options: ["Square", "Circle", "Triangle", "Hexagon"],
      correctIndex: 2,
      promptKey: "classroom.merchant.riddle.knowledge_scroll.q",
      optionKeys: [
        "classroom.merchant.riddle.knowledge_scroll.o1",
        "classroom.merchant.riddle.knowledge_scroll.o2",
        "classroom.merchant.riddle.knowledge_scroll.o3",
        "classroom.merchant.riddle.knowledge_scroll.o4",
      ],
    },
  },
] as const;

export const merchantItemById = (id: unknown): MerchantCatalogItem | undefined =>
  MERCHANT_CATALOG.find((x) => x.id === id);

export const CAMPFIRE_MOODS = ["focused", "curious", "calm", "tired", "energized"] as const;
export type CampfireMood = (typeof CAMPFIRE_MOODS)[number];
export const isCampfireMood = (x: unknown): x is CampfireMood =>
  typeof x === "string" && (CAMPFIRE_MOODS as readonly string[]).includes(x);

export interface CampfireSparkQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  promptKey: string;
  optionKeys: string[];
}

export const CAMPFIRE_SPARK_QUESTION: CampfireSparkQuestion = {
  id: "spark_daily_1",
  prompt: "When two fractions have the same denominator, how do you add them?",
  options: [
    "Add both numerators and denominators",
    "Add the numerators and keep the denominator",
    "Multiply the numerators together",
    "Subtract the smaller numerator from the denominator",
  ],
  correctIndex: 1,
  promptKey: "classroom.campfire.spark.q",
  optionKeys: [
    "classroom.campfire.spark.o1",
    "classroom.campfire.spark.o2",
    "classroom.campfire.spark.o3",
    "classroom.campfire.spark.o4",
  ],
};

export interface MerchantDailyState {
  userId: string;
  dayKey: string;
  purchasedIds: MerchantItemId[];
  haggledIds: MerchantItemId[];
  streakFreezes: number;
  xpBoostCharges: number;
  updatedAt: number;
}

export interface CampfireRestState {
  userId: string;
  lastRestDay: string | null;
  wellRestedCharges: number;
  mindfulBreaksCount: number;
  sparkStreak: number;
  lastMood: CampfireMood | null;
  updatedAt: number;
}

export interface SquadCampfireStew {
  squadId: string;
  potCoins: number;
  targetCoins: number;
  contributors: string[];
  buffActive: boolean;
  buffKind: string;
  updatedAt: number;
}

export interface MerchantHeroWallet {
  coins(userId: string): number;
  addCoins(userId: string, amount: number): number;
  spendCoins(userId: string, amount: number): { ok: true; coins: number } | { ok: false; error: "INSUFFICIENT_COINS"; coins: number };
  grantItem(userId: string, kind: ItemKind, count?: number): void;
  items(userId: string): Record<ItemKind, number>;
}

export interface PublicMerchantCatalogItem {
  id: MerchantItemId;
  category: MerchantCategory;
  icon: MerchantCatalogItem["icon"];
  basePrice: number;
  discountedPrice: number;
  effectivePrice: number;
  haggled: boolean;
  purchased: boolean;
  titleKey: string;
  descKey: string;
  titleEn: string;
  descEn: string;
  riddle: {
    prompt: string;
    options: string[];
    promptKey: string;
    optionKeys: string[];
  };
}

export interface MerchantView {
  userId: string;
  dayKey: string;
  coins: number;
  streakFreezes: number;
  xpBoostCharges: number;
  inventory: Record<ItemKind, number>;
  items: PublicMerchantCatalogItem[];
}

export interface CampfireView {
  userId: string;
  dayKey: string;
  coins: number;
  lastRestDay: string | null;
  restedToday: boolean;
  wellRestedCharges: number;
  wellRestedBuffPct: number;
  mindfulBreaksCount: number;
  sparkStreak: number;
  lastMood: CampfireMood | null;
  moods: readonly CampfireMood[];
  sparkQuestion: {
    id: string;
    prompt: string;
    options: string[];
    promptKey: string;
    optionKeys: string[];
  };
  stew: {
    squadId: string;
    potCoins: number;
    targetCoins: number;
    contributors: string[];
    buffActive: boolean;
    buffKind: string;
    progressPct: number;
  };
}

export type HaggleResult =
  | {
      ok: true;
      correct: boolean;
      alreadyHaggled?: boolean;
      itemId: MerchantItemId;
      basePrice: number;
      effectivePrice: number;
      discountPct: number;
      xpAwarded: number;
      state: MerchantDailyState;
    }
  | { ok: false; code: number; error: string };

export type BuyResult =
  | {
      ok: true;
      itemId: MerchantItemId;
      pricePaid: number;
      haggled: boolean;
      coins: number;
      streakFreezes: number;
      xpBoostCharges: number;
      grantedItem: ItemKind | null;
      xpAwarded: number;
      state: MerchantDailyState;
    }
  | { ok: false; code: number; error: string; coins?: number; required?: number };

export type SparkResult =
  | {
      ok: true;
      correct: boolean;
      xpAwarded: number;
      coinsAwarded: number;
      coins: number;
      rest: CampfireRestState;
    }
  | { ok: false; code: number; error: string };

export type StewContributeResult =
  | {
      ok: true;
      amount: number;
      coins: number;
      justActivated: boolean;
      rewardedMembers: string[];
      stew: SquadCampfireStew;
    }
  | { ok: false; code: number; error: string; coins?: number; required?: number };

export type MindfulBreakResult = {
  ok: true;
  coinsAwarded: number;
  xpAwarded: number;
  coins: number;
  mindfulBreaksCount: number;
  wellRestedCharges: number;
  rest: CampfireRestState;
};

export interface MerchantCampfireStore {
  getDailyState(userId: string, dayKey?: string): MerchantDailyState;
  putDailyState(state: MerchantDailyState): void;
  allDailyStates(): MerchantDailyState[];

  getRestState(userId: string): CampfireRestState;
  putRestState(state: CampfireRestState): void;
  allRestStates(): CampfireRestState[];

  getStew(squadId: string): SquadCampfireStew;
  putStew(stew: SquadCampfireStew): void;
  allStews(): SquadCampfireStew[];

  getMerchant(userId: string, wallet: MerchantHeroWallet, dayKey?: string): MerchantView;
  haggle(userId: string, itemId: unknown, answerIndex: unknown, dayKey?: string): HaggleResult;
  buy(userId: string, itemId: unknown, wallet: MerchantHeroWallet, dayKey?: string): BuyResult;

  getCampfire(userId: string, squadId: string, wallet?: MerchantHeroWallet, dayKey?: string): CampfireView;
  igniteSpark(
    userId: string,
    input: { answerIndex?: unknown; mood?: unknown },
    wallet?: MerchantHeroWallet,
    dayKey?: string,
  ): SparkResult;
  contributeStew(
    userId: string,
    squadId: string,
    amount: unknown,
    wallet: MerchantHeroWallet,
    memberIds?: string[],
  ): StewContributeResult;
  completeMindfulBreak(userId: string, wallet: MerchantHeroWallet): MindfulBreakResult;
}

export const todayKey = (now = Date.now()): string => new Date(now).toISOString().slice(0, 10);

/** Spend one bought Focus Elixir charge for this answer, if any is left.
 *  Returns the XP multiplier (1.5 with a charge, 1 without) and persists the
 *  spend, so a charge is used once and the promise on the tin is the real effect. */
export function consumeXpBoost(store: MerchantCampfireStore, userId: string, now = Date.now()): number {
  const dayKey = todayKey(now);
  const st = store.getDailyState(userId, dayKey);
  if (st.xpBoostCharges <= 0) return 1;
  store.putDailyState({ ...st, xpBoostCharges: st.xpBoostCharges - 1, updatedAt: now });
  return FOCUS_ELIXIR_FACTOR;
}
export const FOCUS_ELIXIR_FACTOR = 1.5;

export function memMerchantCampfireStore(): MerchantCampfireStore {
  const dailyMap = new Map<string, MerchantDailyState>();
  const restMap = new Map<string, CampfireRestState>();
  const stewMap = new Map<string, SquadCampfireStew>();

  const dailyKey = (userId: string, dayKey: string) => `${userId}|${dayKey}`;

  const latestChargesOf = (userId: string): { streakFreezes: number; xpBoostCharges: number } => {
    let best: MerchantDailyState | null = null;
    for (const v of dailyMap.values()) {
      if (v.userId === userId && (!best || v.updatedAt >= best.updatedAt)) {
        best = v;
      }
    }
    return {
      streakFreezes: best?.streakFreezes ?? 0,
      xpBoostCharges: best?.xpBoostCharges ?? 0,
    };
  };

  const store: MerchantCampfireStore = {
    getDailyState(userId, dayKey = todayKey()) {
      const existing = dailyMap.get(dailyKey(userId, dayKey));
      if (existing) {
        return {
          ...existing,
          purchasedIds: [...existing.purchasedIds],
          haggledIds: [...existing.haggledIds],
        };
      }
      const carry = latestChargesOf(userId);
      return {
        userId,
        dayKey,
        purchasedIds: [],
        haggledIds: [],
        streakFreezes: carry.streakFreezes,
        xpBoostCharges: carry.xpBoostCharges,
        updatedAt: Date.now(),
      };
    },
    putDailyState(state) {
      dailyMap.set(dailyKey(state.userId, state.dayKey), {
        ...state,
        purchasedIds: [...new Set(state.purchasedIds)],
        haggledIds: [...new Set(state.haggledIds)],
      });
    },
    allDailyStates() {
      return [...dailyMap.values()];
    },

    getRestState(userId) {
      const existing = restMap.get(userId);
      if (existing) return { ...existing };
      return {
        userId,
        lastRestDay: null,
        wellRestedCharges: 0,
        mindfulBreaksCount: 0,
        sparkStreak: 0,
        lastMood: null,
        updatedAt: Date.now(),
      };
    },
    putRestState(state) {
      restMap.set(state.userId, { ...state });
    },
    allRestStates() {
      return [...restMap.values()];
    },

    getStew(squadId) {
      const key = squadId || "solo";
      const existing = stewMap.get(key);
      if (existing) {
        return { ...existing, contributors: [...existing.contributors] };
      }
      return {
        squadId: key,
        potCoins: 0,
        targetCoins: STEW_DEFAULT_TARGET,
        contributors: [],
        buffActive: false,
        buffKind: "raid_shield_boost",
        updatedAt: Date.now(),
      };
    },
    putStew(stew) {
      const key = stew.squadId || "solo";
      stewMap.set(key, {
        ...stew,
        squadId: key,
        contributors: [...new Set(stew.contributors)],
      });
    },
    allStews() {
      return [...stewMap.values()];
    },

    getMerchant(userId, wallet, dayKey = todayKey()) {
      const st = store.getDailyState(userId, dayKey);
      return {
        userId,
        dayKey,
        coins: wallet.coins(userId),
        streakFreezes: st.streakFreezes,
        xpBoostCharges: st.xpBoostCharges,
        inventory: wallet.items(userId),
        items: MERCHANT_CATALOG.map((item) => {
          const haggled = st.haggledIds.includes(item.id);
          const purchased = st.purchasedIds.includes(item.id);
          return {
            id: item.id,
            category: item.category,
            icon: item.icon,
            basePrice: item.basePrice,
            discountedPrice: item.discountedPrice,
            effectivePrice: haggled ? item.discountedPrice : item.basePrice,
            haggled,
            purchased,
            titleKey: item.titleKey,
            descKey: item.descKey,
            titleEn: item.titleEn,
            descEn: item.descEn,
            riddle: {
              prompt: item.riddle.prompt,
              options: [...item.riddle.options],
              promptKey: item.riddle.promptKey,
              optionKeys: [...item.riddle.optionKeys],
            },
          };
        }),
      };
    },

    haggle(userId, itemId, answerIndex, dayKey = todayKey()) {
      const item = merchantItemById(itemId);
      if (!item) return { ok: false, code: 404, error: "ITEM_NOT_FOUND" };
      const ans = Number(answerIndex);
      if (!Number.isInteger(ans) || ans < 0 || ans >= item.riddle.options.length) {
        return { ok: false, code: 400, error: "BAD_ANSWER" };
      }
      const st = store.getDailyState(userId, dayKey);
      if (st.purchasedIds.includes(item.id)) {
        return { ok: false, code: 409, error: "ALREADY_PURCHASED" };
      }
      if (st.haggledIds.includes(item.id)) {
        return {
          ok: true,
          correct: true,
          alreadyHaggled: true,
          itemId: item.id,
          basePrice: item.basePrice,
          effectivePrice: item.discountedPrice,
          discountPct: 40,
          xpAwarded: 0,
          state: st,
        };
      }
      const correct = ans === item.riddle.correctIndex;
      if (!correct) {
        return {
          ok: true,
          correct: false,
          itemId: item.id,
          basePrice: item.basePrice,
          effectivePrice: item.basePrice,
          discountPct: 0,
          xpAwarded: 0,
          state: st,
        };
      }
      const next: MerchantDailyState = {
        ...st,
        haggledIds: [...new Set([...st.haggledIds, item.id])],
        updatedAt: Date.now(),
      };
      store.putDailyState(next);
      return {
        ok: true,
        correct: true,
        itemId: item.id,
        basePrice: item.basePrice,
        effectivePrice: item.discountedPrice,
        discountPct: 40,
        xpAwarded: HAGGLE_XP,
        state: next,
      };
    },

    buy(userId, itemId, wallet, dayKey = todayKey()) {
      const item = merchantItemById(itemId);
      if (!item) return { ok: false, code: 404, error: "ITEM_NOT_FOUND" };
      const st = store.getDailyState(userId, dayKey);
      if (st.purchasedIds.includes(item.id)) {
        return { ok: false, code: 409, error: "ALREADY_PURCHASED" };
      }
      const haggled = st.haggledIds.includes(item.id);
      const effectivePrice = haggled ? item.discountedPrice : item.basePrice;
      const spent = wallet.spendCoins(userId, effectivePrice);
      if (!spent.ok) {
        return {
          ok: false,
          code: 400,
          error: spent.error,
          coins: spent.coins,
          required: effectivePrice,
        };
      }

      let streakFreezes = st.streakFreezes;
      let xpBoostCharges = st.xpBoostCharges;
      let grantedItem: ItemKind | null = null;
      let xpAwarded = 0;

      if (item.id === "streak_freeze") {
        streakFreezes += 1;
      } else if (item.id === "focus_elixir") {
        xpBoostCharges += 1;
      } else if (item.id === "sage_lantern") {
        grantedItem = "insight";
        wallet.grantItem(userId, "insight", 1);
      } else if (item.id === "aegis_buckler") {
        grantedItem = "shield";
        wallet.grantItem(userId, "shield", 1);
      } else if (item.id === "vitality_tonic") {
        grantedItem = "potion";
        wallet.grantItem(userId, "potion", 1);
      } else if (item.id === "mystery_scroll") {
        const pool: readonly ItemKind[] = ["insight", "shield", "potion"];
        grantedItem = pool[st.purchasedIds.length % pool.length]!;
        wallet.grantItem(userId, grantedItem, 1);
        xpAwarded = MYSTERY_SCROLL_XP;
      }

      const next: MerchantDailyState = {
        ...st,
        purchasedIds: [...new Set([...st.purchasedIds, item.id])],
        streakFreezes,
        xpBoostCharges,
        updatedAt: Date.now(),
      };
      store.putDailyState(next);

      return {
        ok: true,
        itemId: item.id,
        pricePaid: effectivePrice,
        haggled,
        coins: spent.coins,
        streakFreezes: next.streakFreezes,
        xpBoostCharges: next.xpBoostCharges,
        grantedItem,
        xpAwarded,
        state: next,
      };
    },

    getCampfire(userId, squadId, wallet, dayKey = todayKey()) {
      const rest = store.getRestState(userId);
      const stew = store.getStew(squadId);
      return {
        userId,
        dayKey,
        coins: wallet ? wallet.coins(userId) : 0,
        lastRestDay: rest.lastRestDay,
        restedToday: rest.lastRestDay === dayKey,
        wellRestedCharges: rest.wellRestedCharges,
        wellRestedBuffPct: 25,
        mindfulBreaksCount: rest.mindfulBreaksCount,
        sparkStreak: rest.sparkStreak,
        lastMood: rest.lastMood,
        moods: CAMPFIRE_MOODS,
        sparkQuestion: {
          id: CAMPFIRE_SPARK_QUESTION.id,
          prompt: CAMPFIRE_SPARK_QUESTION.prompt,
          options: [...CAMPFIRE_SPARK_QUESTION.options],
          promptKey: CAMPFIRE_SPARK_QUESTION.promptKey,
          optionKeys: [...CAMPFIRE_SPARK_QUESTION.optionKeys],
        },
        stew: {
          squadId: stew.squadId,
          potCoins: stew.potCoins,
          targetCoins: stew.targetCoins,
          contributors: [...stew.contributors],
          buffActive: stew.buffActive,
          buffKind: stew.buffKind,
          progressPct: Math.min(100, Math.round((stew.potCoins / Math.max(1, stew.targetCoins)) * 100)),
        },
      };
    },

    igniteSpark(userId, input, wallet, dayKey = todayKey()) {
      let mood: CampfireMood = "focused";
      if (input.mood !== undefined && input.mood !== null && input.mood !== "") {
        if (!isCampfireMood(input.mood)) {
          return { ok: false, code: 400, error: "BAD_MOOD" };
        }
        mood = input.mood;
      }
      let correct = true;
      if (input.answerIndex !== undefined && input.answerIndex !== null) {
        const ans = Number(input.answerIndex);
        if (!Number.isInteger(ans) || ans < 0 || ans >= CAMPFIRE_SPARK_QUESTION.options.length) {
          return { ok: false, code: 400, error: "BAD_ANSWER" };
        }
        correct = ans === CAMPFIRE_SPARK_QUESTION.correctIndex;
      }

      const rest = store.getRestState(userId);
      if (rest.lastRestDay === dayKey) {
        return { ok: false, code: 409, error: "ALREADY_RESTED_TODAY" };
      }

      const coinsAwarded = correct ? SPARK_COINS_CORRECT : SPARK_COINS_BASE;
      const nextCoins = wallet ? wallet.addCoins(userId, coinsAwarded) : coinsAwarded;
      const next: CampfireRestState = {
        ...rest,
        lastRestDay: dayKey,
        wellRestedCharges: rest.wellRestedCharges + 1,
        sparkStreak: rest.sparkStreak + 1,
        lastMood: mood,
        updatedAt: Date.now(),
      };
      store.putRestState(next);

      return {
        ok: true,
        correct,
        xpAwarded: SPARK_XP,
        coinsAwarded,
        coins: nextCoins,
        rest: next,
      };
    },

    contributeStew(userId, squadId, amount, wallet, memberIds = []) {
      const amt = amount === undefined || amount === null ? STEW_DEFAULT_CONTRIBUTION : Number(amount);
      if (!Number.isInteger(amt) || amt < 5 || amt > 100) {
        return { ok: false, code: 400, error: "BAD_AMOUNT" };
      }
      const spent = wallet.spendCoins(userId, amt);
      if (!spent.ok) {
        return {
          ok: false,
          code: 400,
          error: spent.error,
          coins: spent.coins,
          required: amt,
        };
      }

      const stew = store.getStew(squadId);
      const nextPot = stew.potCoins + amt;
      const nextContributors = [...new Set([...stew.contributors, userId])];
      const justActivated = !stew.buffActive && nextPot >= stew.targetCoins;
      const nextBuffActive = stew.buffActive || nextPot >= stew.targetCoins;

      const recipients = [...new Set([userId, ...memberIds])];
      if (justActivated) {
        for (const memberId of recipients) {
          wallet.grantItem(memberId, "shield", 1);
          wallet.grantItem(memberId, "potion", 1);
        }
      }

      const next: SquadCampfireStew = {
        ...stew,
        potCoins: nextPot,
        contributors: nextContributors,
        buffActive: nextBuffActive,
        updatedAt: Date.now(),
      };
      store.putStew(next);

      return {
        ok: true,
        amount: amt,
        coins: spent.coins,
        justActivated,
        rewardedMembers: justActivated ? recipients : [],
        stew: next,
      };
    },

    completeMindfulBreak(userId, wallet) {
      const rest = store.getRestState(userId);
      const next: CampfireRestState = {
        ...rest,
        mindfulBreaksCount: rest.mindfulBreaksCount + 1,
        wellRestedCharges: rest.wellRestedCharges + 1,
        updatedAt: Date.now(),
      };
      store.putRestState(next);
      const nextCoins = wallet.addCoins(userId, MINDFUL_BREAK_COINS);
      return {
        ok: true,
        coinsAwarded: MINDFUL_BREAK_COINS,
        xpAwarded: MINDFUL_BREAK_XP,
        coins: nextCoins,
        mindfulBreaksCount: next.mindfulBreaksCount,
        wellRestedCharges: next.wellRestedCharges,
        rest: next,
      };
    },
  };

  return store;
}
