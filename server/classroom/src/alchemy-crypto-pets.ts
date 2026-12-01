/**
 * A4. Dual Pets (`Mistake Pet` vs `Mastery Pet`) + Seasons, Tiered Leagues & Kind Streaks.
 *
 * Implements:
 * 1. Dual Pets:
 *    - Mastery Pet («Питомец Правильных Ответов — Хранитель Знаний»):
 *      Grows on streaks & card upgrades (`egg → baby → adult → legendary`), grants `+10% XP` and `+1` card draw / combat buff,
 *      and weakens (`weakened: true`) when unresolved mistakes accumulate.
 *    - Mistake Pet («Питомец Ошибок — Пожиратель Пробелов»):
 *      Feeds on unresolved mistakes from `MistakeStore`. At 1–4 mistakes it grows (`spark → imp → gremlin`);
 *      at `>= 5` unresolved mistakes it mutates into an Expedition-Blocking Gatekeeper Boss
 *      («Босс-Перехватчик: Тень Невыученного», `blockingExpeditions: true`).
 *    - Defeating the Mistake Pet Boss (`fightMistakeBoss`):
 *      Student answers their own unresolved mistakes to shrink the Mistake Pet back to harmless `dormant`,
 *      lifting `blockingExpeditions`, restoring the Mastery Pet, and earning a tempered trophy card & bonus XP.
 * 2. Seasons (6–10 weeks):
 *    - Narrative theme, 8-week schedule, 4 narrative chapters, and collective community finale goal.
 * 3. Tiered Leagues by Skill Level:
 *    - `novice` (Лига Новичков, L1–3), `apprentice` (Лига Подмастерьев, L4–6),
 *      `adept` (Лига Адептов, L7–9), `master` (Лига Мастеров, L10+).
 *    - Beginners only compete with peers of the same level tier.
 * 4. Kind Streaks («Добрые стрики»):
 *    - Weekly goal (`4 active days/week`) instead of punishing daily streaks.
 *    - Connectivity Shield («Щит слабого интернета») that auto-protects streaks on offline/low-bandwidth days.
 *    - 5–15 min Commute Micro-Quests («Мини-задачи в дороге»).
 */

import type { MistakeEntry, MistakeStore } from "./mistakes";

export type MasteryPetStage = "egg" | "baby" | "adult" | "legendary";
export type MistakePetStage = "dormant" | "spark" | "imp" | "gremlin" | "gatekeeper_boss";

export interface MasteryPetState {
  nameRu: string;
  stage: MasteryPetStage;
  xp: number;
  nextStageXp: number;
  xpMultiplierPct: number;       // +10% XP when healthy, +5% when weakened
  bonusCardDraw: number;         // +1 card draw when baby+ and not weakened
  combatBuffRu: string;
  weakened: boolean;
  weakenedReasonRu: string | null;
  svg: string;
}

export interface MistakeBossQuestion {
  id: string;
  mistakeId: string;
  unitId: string;
  lessonId: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  hint: string;
}

export interface MistakePetState {
  nameRu: string;
  stage: MistakePetStage;
  unresolvedCount: number;
  bossThreshold: number;         // 5 unresolved mistakes -> mutates into Gatekeeper Boss
  blockingExpeditions: boolean;  // true when stage === "gatekeeper_boss"
  bossTitleRu: string | null;
  bossHp: number;
  bossMaxHp: number;
  statusBannerRu: string;
  bossQuestions: MistakeBossQuestion[];
  svg: string;
}

export interface DualPetsSnapshot {
  userId: string;
  masteryPet: MasteryPetState;
  mistakePet: MistakePetState;
  defeatedBossCount: number;
  temperedTrophies: {
    id: string;
    titleRu: string;
    earnedAt: number;
    resolvedCount: number;
  }[];
  expeditionGuard: {
    canStartExpedition: boolean;
    blockedByMistakeBoss: boolean;
    reasonRu: string;
  };
}

export const MISTAKE_BOSS_THRESHOLD = 5;

export function masteryStageForXp(xp: number): MasteryPetStage {
  if (xp >= 450) return "legendary";
  if (xp >= 180) return "adult";
  if (xp >= 50) return "baby";
  return "egg";
}

export function mistakeStageForCount(count: number): MistakePetStage {
  if (count >= MISTAKE_BOSS_THRESHOLD) return "gatekeeper_boss";
  if (count >= 4) return "gremlin";
  if (count >= 2) return "imp";
  if (count >= 1) return "spark";
  return "dormant";
}

function masteryPetSvg(stage: MasteryPetStage, weakened: boolean): string {
  const glow = weakened ? "#64748b" : stage === "legendary" ? "#f59e0b" : "#38bdf8";
  const body = weakened ? "#475569" : stage === "legendary" ? "#fbbf24" : "#0ea5e9";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="${glow}" opacity="0.18"/><circle cx="60" cy="62" r="32" fill="${body}"/><circle cx="49" cy="56" r="4" fill="#fff"/><circle cx="71" cy="56" r="4" fill="#fff"/><path d="M48 72 Q60 ${weakened ? 66 : 80} 72 72" stroke="#fff" stroke-width="3" fill="none"/></svg>`;
}

function mistakePetSvg(stage: MistakePetStage): string {
  const color =
    stage === "gatekeeper_boss"
      ? "#ef4444"
      : stage === "gremlin"
        ? "#f97316"
        : stage === "imp"
          ? "#eab308"
          : "#94a3b8";
  const r = stage === "gatekeeper_boss" ? 42 : stage === "gremlin" ? 32 : stage === "imp" ? 24 : 16;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="${r + 8}" fill="${color}" opacity="0.22"/><polygon points="60,${60 - r} ${60 + r},${60 + r} ${60 - r},${60 + r}" fill="${color}"/><circle cx="52" cy="62" r="4" fill="#111"/><circle cx="68" cy="62" r="4" fill="#111"/></svg>`;
}

// ---- Seasons, Tiered Leagues & Kind Streaks ----------------------------------

export type LeagueTierId = "novice" | "apprentice" | "adept" | "master";

export interface LeaguePeerEntry {
  userId: string;
  displayName: string;
  skillLevel: number;
  seasonXp: number;
  isCurrentUser?: boolean;
  rank: number;
}

export interface TieredLeagueState {
  tierId: LeagueTierId;
  tierNameRu: string;
  tierRangeLabelRu: string;
  fairnessRuleRu: string;
  userSkillLevel: number;
  userRank: number;
  peers: LeaguePeerEntry[];
}

export interface SeasonChapter {
  chapterNumber: number;
  titleRu: string;
  subtitleRu: string;
  targetXp: number;
  completed: boolean;
}

export interface SeasonState {
  seasonId: string;
  titleRu: string;
  themeRu: string;
  durationWeeks: number;         // 8 weeks (within 6–10 weeks spec)
  currentWeek: number;
  startsAt: number;
  endsAt: number;
  communityGoalTitleRu: string;
  communityTargetPoints: number;
  communityCurrentPoints: number;
  communityProgressPct: number;
  userSeasonXp: number;
  chapters: SeasonChapter[];
}

export interface CommuteMicroQuest {
  id: string;
  titleRu: string;
  durationMinutes: number;       // 5–15 min
  modeLabelRu: string;
  xpReward: number;
  coinsReward: number;
  completedToday: boolean;
  offlineCapable: boolean;
}

export interface KindStreakState {
  userId: string;
  weeklyTargetDays: number;      // 4 active days/week
  activeDaysThisWeek: string[];  // e.g. ["Пн", "Вт", "Чт"]
  activeDaysCount: number;
  weeklyGoalMet: boolean;
  weeksCompletedStreak: number;
  connectivityShieldAvailable: number;
  connectivityShieldMax: number;
  connectivityShieldActiveToday: boolean;
  lastShieldReasonRu: string | null;
  kindMottoRu: string;
  commuteQuests: CommuteMicroQuest[];
}

export function resolveLeagueTier(skillLevel: number): {
  tierId: LeagueTierId;
  tierNameRu: string;
  tierRangeLabelRu: string;
} {
  const lvl = Math.max(1, Math.floor(skillLevel));
  if (lvl <= 3) {
    return {
      tierId: "novice",
      tierNameRu: "Лига Новичков (Novice League)",
      tierRangeLabelRu: "Уровни мастерства 1–3",
    };
  }
  if (lvl <= 6) {
    return {
      tierId: "apprentice",
      tierNameRu: "Лига Подмастерьев (Apprentice League)",
      tierRangeLabelRu: "Уровни мастерства 4–6",
    };
  }
  if (lvl <= 9) {
    return {
      tierId: "adept",
      tierNameRu: "Лига Адептов (Adept League)",
      tierRangeLabelRu: "Уровни мастерства 7–9",
    };
  }
  return {
    tierId: "master",
    tierNameRu: "Лига Мастеров (Master League)",
    tierRangeLabelRu: "Уровни мастерства 10+",
  };
}

const DEFAULT_BOSS_FALLBACK_QUESTIONS: Omit<MistakeBossQuestion, "mistakeId">[] = [
  {
    id: "mbq-1",
    unitId: "les-1",
    lessonId: "les-1",
    prompt: "Чему равна сумма дробей 1/2 + 1/3 после приведения к общему знаменателю 6?",
    options: ["5/6", "2/5", "1/6", "3/5"],
    correctIndex: 0,
    hint: "3/6 + 2/6 = 5/6",
  },
  {
    id: "mbq-2",
    unitId: "les-2",
    lessonId: "les-2",
    prompt: "Решите уравнение 3x - 6 = 12:",
    options: ["x = 6", "x = 2", "x = 4", "x = 18"],
    correctIndex: 0,
    hint: "3x = 18 -> x = 6",
  },
  {
    id: "mbq-3",
    unitId: "les-3",
    lessonId: "les-3",
    prompt: "Переведите 0.25 в несократимую обыкновенную дробь:",
    options: ["1/4", "2/5", "1/25", "3/4"],
    correctIndex: 0,
    hint: "25/100 = 1/4",
  },
];

function buildBossQuestionsFromMistakes(items: MistakeEntry[]): MistakeBossQuestion[] {
  if (items.length === 0) {
    return DEFAULT_BOSS_FALLBACK_QUESTIONS.map((q, idx) => ({
      ...q,
      mistakeId: `virtual-m-${idx + 1}`,
    }));
  }
  return items.slice(0, 5).map((m, idx) => {
    const fallback = DEFAULT_BOSS_FALLBACK_QUESTIONS[idx % DEFAULT_BOSS_FALLBACK_QUESTIONS.length]!;
    const hasOptions = Array.isArray(m.options) && m.options.length >= 2;
    const correctAns = m.hint?.trim() || fallback.options[0]!;
    const opts = hasOptions
      ? m.options
      : [
          correctAns,
          "Ошибочный шаг: сложить знаменатели напрямую",
          "Пропустить приведение к НОК",
          "Разделить на ноль",
        ];
    const lessonOrUnit = m.lessonId ?? fallback.unitId;
    return {
      id: `mbq-${m.id}`,
      mistakeId: m.id,
      unitId: lessonOrUnit,
      lessonId: lessonOrUnit,
      prompt: m.prompt || fallback.prompt,
      options: opts,
      correctIndex: hasOptions ? m.correctIndex : 0,
      hint: m.hint || fallback.hint,
    };
  });
}

export interface DualPetsAndSeasonStore {
  getDualPets(userId: string, mistakesStore?: MistakeStore): DualPetsSnapshot;
  recordMasteryGain(userId: string, xpAdded: number, mistakesStore?: MistakeStore): DualPetsSnapshot;
  seedMistakeBoss(
    userId: string,
    mistakesStore: MistakeStore,
    count?: number,
    courseId?: string,
  ): DualPetsSnapshot;
  fightMistakeBoss(
    userId: string,
    mistakesStore: MistakeStore,
    input?: { answers?: number[] | undefined; resolveCount?: number | undefined; answersByMistakeId?: Record<string, number> | undefined },
    now?: number,
  ): {
    victory: boolean;
    resolvedMistakesCount: number;
    xpAwarded: number;
    trophyEarned: { id: string; titleRu: string; earnedAt: number; resolvedCount: number } | null;
    dualPets: DualPetsSnapshot;
    messageRu: string;
  };
  getSeasonHub(userId: string, userSkillLevel?: number, now?: number): {
    season: SeasonState;
    league: TieredLeagueState;
    kindStreak: KindStreakState;
  };
  contributeToSeason(
    userId: string,
    xpDelta: number,
    userSkillLevel?: number,
  ): {
    season: SeasonState;
    league: TieredLeagueState;
    communityPointsAdded: number;
  };
  checkInKindStreak(
    userId: string,
    dayLabel?: string,
  ): {
    kindStreak: KindStreakState;
    xpAwarded: number;
    messageRu: string;
  };
  activateConnectivityShield(
    userId: string,
    reasonRu?: string,
  ): {
    kindStreak: KindStreakState;
    shieldUsed: boolean;
    messageRu: string;
  };
  completeCommuteQuest(
    userId: string,
    questId: string,
  ): {
    quest: CommuteMicroQuest;
    kindStreak: KindStreakState;
    xpAwarded: number;
    coinsAwarded: number;
  } | { error: string };
}

export function memDualPetsAndSeasonStore(): DualPetsAndSeasonStore {
  const masteryXpByUser = new Map<string, number>();
  const defeatedBossByUser = new Map<string, number>();
  const trophiesByUser = new Map<
    string,
    { id: string; titleRu: string; earnedAt: number; resolvedCount: number }[]
  >();
  const seasonXpByUser = new Map<string, number>();
  const skillLevelByUser = new Map<string, number>();
  const kindStreaksByUser = new Map<string, KindStreakState>();

  let communityCurrentPoints = 14_250;
  const communityTargetPoints = 20_000;
  const seasonStartedAt = Date.now() - 21 * 86_400_000; // Week 4 of 8
  const seasonEndsAt = seasonStartedAt + 56 * 86_400_000; // 8 weeks total

  function ensureKindStreak(userId: string): KindStreakState {
    const uid = userId || "student";
    let ks = kindStreaksByUser.get(uid);
    if (!ks) {
      ks = {
        userId: uid,
        weeklyTargetDays: 4,
        activeDaysThisWeek: ["Пн", "Вт", "Чт"],
        activeDaysCount: 3,
        weeklyGoalMet: false,
        weeksCompletedStreak: 5,
        connectivityShieldAvailable: 2,
        connectivityShieldMax: 2,
        connectivityShieldActiveToday: false,
        lastShieldReasonRu: null,
        kindMottoRu:
          "Добрая серия: достаточно 4 активных дней в неделю без штрафов за выходные или перебои со связью.",
        commuteQuests: [
          {
            id: "cq-flash-5m",
            titleRu: "5 минут в автобусе: 3 быстрые карточки памяти",
            durationMinutes: 5,
            modeLabelRu: "Офлайн-кэш • 1 рука",
            xpReward: 20,
            coinsReward: 10,
            completedToday: false,
            offlineCapable: true,
          },
          {
            id: "cq-audio-10m",
            titleRu: "10 минут пешком: мысленный чертог (Method of Loci)",
            durationMinutes: 10,
            modeLabelRu: "Мало трафика • Без ввода текста",
            xpReward: 30,
            coinsReward: 15,
            completedToday: false,
            offlineCapable: true,
          },
          {
            id: "cq-mistake-15m",
            titleRu: "15 минут в дороге: укрощение 2 пробелов Питомца Ошибок",
            durationMinutes: 15,
            modeLabelRu: "Автосохранение при обрыве",
            xpReward: 40,
            coinsReward: 20,
            completedToday: false,
            offlineCapable: true,
          },
        ],
      };
      kindStreaksByUser.set(uid, ks);
    }
    return ks;
  }

  const store: DualPetsAndSeasonStore = {
    getDualPets(userId, mistakesStore) {
      const uid = userId || "student";
      const masteryXp = masteryXpByUser.get(uid) ?? 120;
      const unresolved = mistakesStore ? mistakesStore.listForUser(uid).open : [];
      const unresolvedCount = unresolved.length;

      const mStage = masteryStageForXp(masteryXp);
      const nextStageXp =
        mStage === "egg" ? 50 : mStage === "baby" ? 180 : mStage === "adult" ? 450 : 1000;
      const weakened = unresolvedCount >= 3;

      const masteryPet: MasteryPetState = {
        nameRu: "Хранитель Знаний (Люми-Филин)",
        stage: mStage,
        xp: masteryXp,
        nextStageXp,
        xpMultiplierPct: weakened ? 5 : 10,
        bonusCardDraw: weakened ? 0 : 1,
        combatBuffRu: weakened
          ? "Ослаблен тенью невыученных ошибок (+5% XP, без доп. добора карт)"
          : "Благословение Ясности: +10% XP за уроки и +1 карта в стартовую руку",
        weakened,
        weakenedReasonRu: weakened
          ? `Накоплено ${unresolvedCount} неразобранных ошибок — Питомец Ошибок перетягивает силу!`
          : null,
        svg: masteryPetSvg(mStage, weakened),
      };

      const errStage = mistakeStageForCount(unresolvedCount);
      const blocking = errStage === "gatekeeper_boss";
      const bossMaxHp = Math.max(100, unresolvedCount * 100);
      const bossQuestions = buildBossQuestionsFromMistakes(unresolved);

      const mistakePet: MistakePetState = {
        nameRu: blocking
          ? "Босс-Перехватчик: Тень Невыученного"
          : "Пожиратель Пробелов (Тень Ошибок)",
        stage: errStage,
        unresolvedCount,
        bossThreshold: MISTAKE_BOSS_THRESHOLD,
        blockingExpeditions: blocking,
        bossTitleRu: blocking
          ? "БОСС-ПЕРЕХВАТЧИК: Тень Невыученного блокирует новые экспедиции!"
          : null,
        bossHp: blocking ? bossMaxHp : unresolvedCount * 20,
        bossMaxHp,
        statusBannerRu: blocking
          ? `Накоплено ${unresolvedCount} ошибок (порог ${MISTAKE_BOSS_THRESHOLD}). Питомец Ошибок мутировал в Босса-Перехватчика и перекрыл вход в новые экспедиции!`
          : unresolvedCount === 0
            ? "Все ошибки разобраны! Тень спит и не мешает походам."
            : `Тень питается ${unresolvedCount} неразобранными ошибками (до мутации в Босса: ${Math.max(0, MISTAKE_BOSS_THRESHOLD - unresolvedCount)}).`,
        bossQuestions,
        svg: mistakePetSvg(errStage),
      };

      return {
        userId: uid,
        masteryPet,
        mistakePet,
        defeatedBossCount: defeatedBossByUser.get(uid) ?? 0,
        temperedTrophies: [...(trophiesByUser.get(uid) ?? [])],
        expeditionGuard: {
          canStartExpedition: !blocking,
          blockedByMistakeBoss: blocking,
          reasonRu: blocking
            ? "Путь в экспедицию преграждён Боссом-Перехватчиком! Победите своего Питомца Ошибок, разобрав накопленные ошибки."
            : "Путь свободен: Хранитель Знаний сопровождает вас в походе.",
        },
      };
    },

    recordMasteryGain(userId, xpAdded, mistakesStore) {
      const uid = userId || "student";
      const cur = masteryXpByUser.get(uid) ?? 120;
      masteryXpByUser.set(uid, cur + Math.max(1, xpAdded));
      return store.getDualPets(uid, mistakesStore);
    },

    seedMistakeBoss(userId, mistakesStore, count = 5, courseId = "course-math-5") {
      const uid = userId || "student";
      const existing = mistakesStore.listForUser(uid).open;
      const needed = Math.max(0, count - existing.length);
      const sampleMistakes = [
        {
          lessonId: "les-1",
          prompt: "Сложите дроби 1/2 + 1/3 (приведите к НОК знаменателей):",
          options: ["5/6", "2/5", "1/6", "3/5"],
          chosenIndex: 1,
          correctIndex: 0,
          hint: "5/6",
        },
        {
          lessonId: "les-2",
          prompt: "Найдите x в уравнении 3x - 6 = 12:",
          options: ["x = 6", "x = 2", "x = 4", "x = 18"],
          chosenIndex: 1,
          correctIndex: 0,
          hint: "x = 6",
        },
        {
          lessonId: "les-3",
          prompt: "Запишите 0.25 в виде несократимой дроби:",
          options: ["1/4", "2/5", "1/25", "3/4"],
          chosenIndex: 2,
          correctIndex: 0,
          hint: "1/4",
        },
        {
          lessonId: "les-4",
          prompt: "Чему равен периметр квадрата со стороной 7 см?",
          options: ["28 см", "49 см", "14 см", "21 см"],
          chosenIndex: 1,
          correctIndex: 0,
          hint: "28 см",
        },
        {
          lessonId: "les-5",
          prompt: "Вычислите 15% от числа 200:",
          options: ["30", "15", "45", "20"],
          chosenIndex: 1,
          correctIndex: 0,
          hint: "30",
        },
      ];
      for (let i = 0; i < needed; i++) {
        const tmpl = sampleMistakes[i % sampleMistakes.length]!;
        mistakesStore.recordMistake({
          userId: uid,
          courseId,
          lessonId: tmpl.lessonId,
          source: "raid",
          prompt: `${tmpl.prompt} (#${existing.length + i + 1})`,
          options: tmpl.options,
          chosenIndex: tmpl.chosenIndex,
          correctIndex: tmpl.correctIndex,
          hint: tmpl.hint,
          createdAt: Date.now() + i,
          dedupeWindowMs: 0,
        });
      }
      return store.getDualPets(uid, mistakesStore);
    },

    fightMistakeBoss(userId, mistakesStore, input, now = Date.now()) {
      const uid = userId || "student";
      const currentMistakes = mistakesStore.listForUser(uid).open;
      const questions = buildBossQuestionsFromMistakes(currentMistakes);

      // Only the answers decide. A mistake is repaired by getting its question
      // right; wrong answers repair nothing, and there is no shortcut count.
      const answers = Array.isArray(input?.answers) ? input.answers : [];
      const byId = input?.answersByMistakeId;
      // No open mistakes = nothing to repair: no fight, no reward (the fallback questions are only for display).
      if (currentMistakes.length === 0 || (answers.length === 0 && !byId)) {
        return {
          victory: false, resolvedMistakesCount: 0, xpAwarded: 0, trophyEarned: null,
          dualPets: store.getDualPets(uid, mistakesStore),
          messageRu: currentMistakes.length === 0 ? "Открытых ошибок нет — босс не появился." : "Ответь на вопросы, чтобы укрепить ошибки.",
        };
      }
      const correctIds = new Set<string>();
      if (byId) {
        // answers keyed by mistake: robust if the list of open mistakes changed during the fight
        for (const q of questions) if (byId[q.mistakeId] !== undefined && Number(byId[q.mistakeId]) === q.correctIndex) correctIds.add(q.mistakeId);
      } else {
        const answered = Math.min(questions.length, answers.length);
        for (let i = 0; i < answered; i++) {
          if (Number(answers[i]) === questions[i]!.correctIndex) correctIds.add(questions[i]!.mistakeId);
        }
      }
      const toResolveCount = correctIds.size;

      let resolved = 0;
      for (const m of currentMistakes) {
        if (!correctIds.has(m.id)) continue;
        mistakesStore.resolveMistake(m.id, uid, m.correctIndex);
        resolved += 1;
      }

      const remaining = mistakesStore.listForUser(uid).open.length;
      const victory = remaining < MISTAKE_BOSS_THRESHOLD;
      const xpAwarded = victory ? 60 + resolved * 10 : resolved * 15;

      // Boost Mastery Pet on victory
      const prevMastery = masteryXpByUser.get(uid) ?? 120;
      masteryXpByUser.set(uid, prevMastery + xpAwarded);

      let trophyEarned: { id: string; titleRu: string; earnedAt: number; resolvedCount: number } | null =
        null;
      if (victory) {
        const nextDefeated = (defeatedBossByUser.get(uid) ?? 0) + 1;
        defeatedBossByUser.set(uid, nextDefeated);
        trophyEarned = {
          id: `trophy-${uid}-${now}`,
          titleRu: `Закалённый Кристалл Побеждённой Тени #${nextDefeated}`,
          earnedAt: now,
          resolvedCount: Math.max(1, resolved),
        };
        const list = trophiesByUser.get(uid) ?? [];
        list.push(trophyEarned);
        trophiesByUser.set(uid, list);
      }

      const dualPets = store.getDualPets(uid, mistakesStore);
      return {
        victory,
        resolvedMistakesCount: resolved,
        xpAwarded,
        trophyEarned,
        dualPets,
        messageRu: victory
          ? `Победа! Босс-Перехватчик повержен, разобрано ошибок: ${resolved}. Блокада экспедиций снята, Хранитель Знаний восстановил полную силу!`
          : `Нанесён урон Тени (разобрано ошибок: ${resolved}), но осталось ещё ${remaining}. Доведите разбор до конца!`,
      };
    },

    getSeasonHub(userId, userSkillLevel) {
      const uid = userId || "student";
      if (typeof userSkillLevel === "number" && userSkillLevel >= 1) {
        skillLevelByUser.set(uid, Math.floor(userSkillLevel));
      }
      const skillLevel = skillLevelByUser.get(uid) ?? 2;
      const userSeasonXp = seasonXpByUser.get(uid) ?? 340;
      const progressPct = Math.min(
        100,
        Math.round((communityCurrentPoints / communityTargetPoints) * 100),
      );

      const chapters: SeasonChapter[] = [
        {
          chapterNumber: 1,
          titleRu: "Глава I: Пробуждение Чертогов Памяти",
          subtitleRu: "Освоение базовых школ мнемоники и первых карточек",
          targetXp: 100,
          completed: userSeasonXp >= 100,
        },
        {
          chapterNumber: 2,
          titleRu: "Глава II: Укрощение Тени Пробелов",
          subtitleRu: "Очистка журнала ошибок и рост Хранителя Знаний",
          targetXp: 250,
          completed: userSeasonXp >= 250,
        },
        {
          chapterNumber: 3,
          titleRu: "Глава III: Ярмарка Учеников-Лавочников",
          subtitleRu: "Обмен локальными мнемониками и сбор Репутации Наставника",
          targetXp: 500,
          completed: userSeasonXp >= 500,
        },
        {
          chapterNumber: 4,
          titleRu: "Финал Сезона: Великий Маяк Созвездия",
          subtitleRu: "Общешкольный штурм 20 000 очков света знаний",
          targetXp: 800,
          completed: userSeasonXp >= 800,
        },
      ];

      const season: SeasonState = {
        seasonId: "season-2025-alchemy-1",
        titleRu: "Сезон I: Алхимия Памяти и Кузница Истины",
        themeRu: "8-недельный поход гильдий памяти и крипто-карточек знаний",
        durationWeeks: 8,
        currentWeek: 4,
        startsAt: seasonStartedAt,
        endsAt: seasonEndsAt,
        communityGoalTitleRu: "Общая цель сезона: зажечь Великий Маяк Знаний (20 000 Искр)",
        communityTargetPoints,
        communityCurrentPoints,
        communityProgressPct: progressPct,
        userSeasonXp,
        chapters,
      };

      const tierInfo = resolveLeagueTier(skillLevel);
      const basePeers: Omit<LeaguePeerEntry, "rank">[] = [
        {
          userId: "peer-1",
          displayName: "Тимур К.",
          skillLevel,
          seasonXp: 420,
        },
        {
          userId: "peer-2",
          displayName: "Алия М.",
          skillLevel,
          seasonXp: 365,
        },
        {
          userId: uid,
          displayName: "Вы (Ученик)",
          skillLevel,
          seasonXp: userSeasonXp,
          isCurrentUser: true,
        },
        {
          userId: "peer-3",
          displayName: "Даниил С.",
          skillLevel,
          seasonXp: 290,
        },
        {
          userId: "peer-4",
          displayName: "София В.",
          skillLevel,
          seasonXp: 245,
        },
      ];
      const sorted = basePeers
        .sort((a, b) => b.seasonXp - a.seasonXp)
        .map((p, i) => ({ ...p, rank: i + 1 }));
      const userRank = sorted.find((p) => p.isCurrentUser)?.rank ?? 3;

      const league: TieredLeagueState = {
        tierId: tierInfo.tierId,
        tierNameRu: tierInfo.tierNameRu,
        tierRangeLabelRu: tierInfo.tierRangeLabelRu,
        fairnessRuleRu:
          "Честная Лига: вы соревнуетесь только с ровесниками своего уровня мастерства — новички никогда не попадают в одну таблицу с ветеранами.",
        userSkillLevel: skillLevel,
        userRank,
        peers: sorted,
      };

      const kindStreak = ensureKindStreak(uid);
      return {
        season,
        league,
        kindStreak: {
          ...kindStreak,
          activeDaysThisWeek: [...kindStreak.activeDaysThisWeek],
          commuteQuests: kindStreak.commuteQuests.map((q) => ({ ...q })),
        },
      };
    },

    contributeToSeason(userId, xpDelta, userSkillLevel) {
      const uid = userId || "student";
      const added = Math.max(5, Math.round(xpDelta || 50));
      const prev = seasonXpByUser.get(uid) ?? 340;
      seasonXpByUser.set(uid, prev + added);
      communityCurrentPoints = Math.min(communityTargetPoints, communityCurrentPoints + added);
      const hub = store.getSeasonHub(uid, userSkillLevel);
      return {
        season: hub.season,
        league: hub.league,
        communityPointsAdded: added,
      };
    },

    checkInKindStreak(userId, dayLabel = "Пт") {
      const uid = userId || "student";
      const ks = ensureKindStreak(uid);
      if (!ks.activeDaysThisWeek.includes(dayLabel)) {
        ks.activeDaysThisWeek.push(dayLabel);
      }
      ks.activeDaysCount = ks.activeDaysThisWeek.length;
      const wasMet = ks.weeklyGoalMet;
      ks.weeklyGoalMet = ks.activeDaysCount >= ks.weeklyTargetDays;
      if (!wasMet && ks.weeklyGoalMet) {
        ks.weeksCompletedStreak += 1;
      }
      const xpAwarded = ks.weeklyGoalMet ? 40 : 20;
      seasonXpByUser.set(uid, (seasonXpByUser.get(uid) ?? 340) + xpAwarded);
      return {
        kindStreak: {
          ...ks,
          activeDaysThisWeek: [...ks.activeDaysThisWeek],
          commuteQuests: ks.commuteQuests.map((q) => ({ ...q })),
        },
        xpAwarded,
        messageRu: ks.weeklyGoalMet
          ? `Добрая недельная цель выполнена (${ks.activeDaysCount}/${ks.weeklyTargetDays} дн.)! Серия недель: ${ks.weeksCompletedStreak}.`
          : `Отмечен активный день (${dayLabel}): ${ks.activeDaysCount}/${ks.weeklyTargetDays} до недельной цели.`,
      };
    },

    activateConnectivityShield(userId, reasonRu) {
      const uid = userId || "student";
      const ks = ensureKindStreak(uid);
      if (ks.connectivityShieldAvailable <= 0) {
        return {
          kindStreak: { ...ks },
          shieldUsed: false,
          messageRu: "Щиты слабого интернета на эту неделю уже использованы.",
        };
      }
      ks.connectivityShieldAvailable -= 1;
      ks.connectivityShieldActiveToday = true;
      ks.lastShieldReasonRu =
        (reasonRu || "Автозащита при слабом сигнале / офлайн-режиме в дороге").trim();
      if (!ks.activeDaysThisWeek.includes("Щит-Связи")) {
        ks.activeDaysThisWeek.push("Щит-Связи");
        ks.activeDaysCount = ks.activeDaysThisWeek.length;
      }
      if (ks.activeDaysCount >= ks.weeklyTargetDays) {
        ks.weeklyGoalMet = true;
      }
      return {
        kindStreak: {
          ...ks,
          activeDaysThisWeek: [...ks.activeDaysThisWeek],
          commuteQuests: ks.commuteQuests.map((q) => ({ ...q })),
        },
        shieldUsed: true,
        messageRu:
          "Щит слабого интернета активирован: ваша серия защищена от обрыва связи, прогресс синхронизируется автоматически.",
      };
    },

    completeCommuteQuest(userId, questId) {
      const uid = userId || "student";
      const ks = ensureKindStreak(uid);
      const q = ks.commuteQuests.find((item) => item.id === questId);
      if (!q) return { error: "QUEST_NOT_FOUND" };
      q.completedToday = true;
      if (!ks.activeDaysThisWeek.includes("В-дороге")) {
        ks.activeDaysThisWeek.push("В-дороге");
        ks.activeDaysCount = ks.activeDaysThisWeek.length;
        if (ks.activeDaysCount >= ks.weeklyTargetDays) {
          ks.weeklyGoalMet = true;
        }
      }
      seasonXpByUser.set(uid, (seasonXpByUser.get(uid) ?? 340) + q.xpReward);
      return {
        quest: { ...q },
        kindStreak: {
          ...ks,
          activeDaysThisWeek: [...ks.activeDaysThisWeek],
          commuteQuests: ks.commuteQuests.map((item) => ({ ...item })),
        },
        xpAwarded: q.xpReward,
        coinsAwarded: q.coinsReward,
      };
    },
  };

  return store;
}
