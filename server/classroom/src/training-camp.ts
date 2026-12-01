/**
 * Training Camp (#/training), Skill Mastery Constellation (#/constellation) & 1v1 / Squad Knowledge Duels.
 *
 * 1. Target Dummy Drills (matching, order, cloze, explorable, formula_blitz) & Educational DPS:
 *      dps = Math.round((scorePct * (1 + comboMax * 0.15)) / Math.max(1, avgResponseSec) * 10)
 * 2. Combat Stance Buffs (boss_slayer, crit_precision, mana_surge, aegis_focus) & Pet Sparring XP
 * 3. Boss Shadow Sparring (3-phase safe boss rehearsal with weakness mechanics & role skill triggers)
 * 4. 60-Sec Top-100 Sprint Trainer with Sponsor Prize Tier qualification check
 * 5. Skill Mastery Constellation (10-star RPG Knowledge Graph + 3-question Star Alignment FSRS boost)
 * 6. 1v1 Knowledge Duels & Squad-vs-Squad Clashes (5-question rapid blitz + Duelist Tokens + Squad Trophies)
 */

import type { CampContent, DisciplineInfo } from "./disciplines";
import { uuid } from "./auth";
import type { CourseStore } from "./courses";
import type { ProgressStore } from "./progress";
import type { MistakeStore } from "./mistakes";
import type { GamifyStore } from "./gamify";

export type CampDrillMode =
  | "target_dummy"
  | "boss_rehearsal"
  | "top100_blitz"
  | "constellation_boost"
  | "dummy_drill"
  | "boss_shadow"
  | "top100_sprint";
export type TrainingCampMode = CampDrillMode;

export type CampMechanicType = "matching" | "order" | "cloze" | "explorable" | "formula_blitz";
export type DrillMechanicType = CampMechanicType;

export type CombatStanceId =
  | "boss_slayer"
  | "crit_precision"
  | "mana_surge"
  | "aegis_focus"
  | "berserk_strike"
  | "sage_focus"
  | "chrono_sprint"
  | "guardian_aegis";

export type ConstellationStarStatus = "mastered" | "fading_review_due" | "in_progress" | "locked";
export type ConstellationNodeStatus = ConstellationStarStatus;

export type DuelType = "1v1" | "squad_clash";
export type DuelWinnerSide = "challenger" | "opponent" | "draw" | null;
export type DuelStatus = "open" | "completed";

export interface CombatStanceSpec {
  id: CombatStanceId;
  titleRu: string;
  badgeEmoji: string;
  bonusPct: number;
  effectRu: string;
  roleSynergy: string;
  title: string;
  subtitle: string;
  effectText: string;
  icon: string;
}

export const COMBAT_STANCE_SPECS: readonly CombatStanceSpec[] = [
  {
    id: "boss_slayer",
    titleRu: "Стойка Охотника на Боссов",
    badgeEmoji: "⚔️",
    bonusPct: 15,
    effectRu: "+15% к урону по боссу в следующем рейде",
    roleSynergy: "Воин / Штурмовик",
    title: "Стойка Охотника на Боссов",
    subtitle: "Boss Slayer",
    effectText: "+15% к урону в Босс-Рейдах и Арене Класса",
    icon: "⚔️",
  },
  {
    id: "crit_precision",
    titleRu: "Стойка Критической Точности",
    badgeEmoji: "🎯",
    bonusPct: 12,
    effectRu: "+12% шанс крит. удара за серию верных ответов",
    roleSynergy: "Маг / Снайпер формул",
    title: "Стойка Критической Точности",
    subtitle: "Critical Precision",
    effectText: "+12% шанс крит. удара за серию верных ответов",
    icon: "🎯",
  },
  {
    id: "mana_surge",
    titleRu: "Поток Хроно-Маны",
    badgeEmoji: "⚡",
    bonusPct: 15,
    effectRu: "-15% эффективного времени ответа в зачёте Топ-100",
    roleSynergy: "Хроно-Спринтер Топ-100",
    title: "Поток Хроно-Маны",
    subtitle: "Mana Surge",
    effectText: "-15% эффективного времени ответа в зачёте Топ-100",
    icon: "⚡",
  },
  {
    id: "aegis_focus",
    titleRu: "Эгида Несокрушимого Щита",
    badgeEmoji: "🛡️",
    bonusPct: 20,
    effectRu: "-20% потери HP отряда при ошибке в рейде",
    roleSynergy: "Целитель / Хранитель щита",
    title: "Эгида Несокрушимого Щита",
    subtitle: "Aegis Focus",
    effectText: "-20% потери HP отряда при ошибке в рейде",
    icon: "🛡️",
  },
] as const;

const STANCE_ALIASES: Record<string, CombatStanceId> = {
  boss_slayer: "boss_slayer",
  crit_precision: "crit_precision",
  mana_surge: "mana_surge",
  aegis_focus: "aegis_focus",
  berserk_strike: "boss_slayer",
  sage_focus: "crit_precision",
  chrono_sprint: "mana_surge",
  guardian_aegis: "aegis_focus",
};

export interface StudentCombatStance {
  studentId: string;
  activeStance: CombatStanceId;
  bonusPct: number;
  sparringStreak: number;
  petXpEarned: number;
  expiresAt: number;
  updatedAt: number;
}

export interface TrainingCampSession {
  id: string;
  studentId: string;
  courseId: string;
  mode: CampDrillMode;
  mechanicType: CampMechanicType;
  scorePct: number;
  dpsRating: number;
  avgResponseSec: number;
  comboMax: number;
  questionsAnswered: number;
  xpAwarded: number;
  buffGranted: CombatStanceId | null;
  createdAt: number;
}

export interface TargetDummyQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanationRu: string;
  damageValue: number;
  hint: string;
}

/** A star counts as mastered after a boost scored at least this. */
export const BOOST_MASTERY_PCT = 80;

export interface TargetDummyDrill {
  id: string;
  mechanicType: CampMechanicType;
  titleRu: string;
  subtitleRu: string;
  icon: string;
  recommendedStance: CombatStanceId;
  questions: TargetDummyQuestion[];
}

export interface BossShadowPhase {
  phase: 1 | 2 | 3;
  phaseTitleRu: string;
  bossAttackRu: string;
  roleCallout: "warrior" | "mage" | "healer";
  roleCalloutRu: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  counterDamage: number;
}

export interface BossShadowBlueprint {
  id: string;
  courseId: string;
  bossNameRu: string;
  bossTitleRu: string;
  avatarEmoji: string;
  maxShadowHp: number;
  phases: BossShadowPhase[];
}

export interface SponsorTierQualification {
  qualifiedTierRank: "top3" | "top10" | "top30" | "training";
  tierTitleRu: string;
  sponsorName: string;
  prizeTitleRu: string;
  projectedPortalIndex: number;
  requirementsMet: {
    qualityOk: boolean;
    speedOk: boolean;
    volumeOk: boolean;
  };
}

export interface DuelQuestionItem {
  id: string;
  prompt: string;
  options: string[];
  correct: number;
  correctIndex: number;
}

export interface KnowledgeDuel {
  id: string;
  courseId: string;
  topicTitle: string;
  duelType: DuelType;
  challengerId: string;
  challengerName: string;
  challengerSquad: string | null;
  opponentId: string;
  opponentName: string;
  opponentSquad: string | null;
  questions: DuelQuestionItem[];
  challengerScore: number;
  challengerTimeSec: number;
  opponentScore: number;
  opponentTimeSec: number;
  winnerSide: DuelWinnerSide;
  status: DuelStatus;
  rewardTokens: number;
  createdAt: number;
  completedAt: number | null;
}

export interface DuelLeaderboardRow {
  participantId: string;
  participantName: string;
  squadName: string | null;
  wins: number;
  duelsPlayed: number;
  totalTokens: number;
  fastestSec: number;
  bannerTrophyRu: string;
}

export interface TrainingCampOverview {
  studentId: string;
  courseId: string;
  /** set when the course teaches a creative discipline */
  discipline?: DisciplineInfo;
  stance: StudentCombatStance;
  stanceSpecs: CombatStanceSpec[];
  sessions: TrainingCampSession[];
  drills: TargetDummyDrill[];
  bossBlueprints: BossShadowBlueprint[];
  stats: {
    totalDrills: number;
    peakDps: number;
    avgScorePct: number;
    bestCombo: number;
    avgResponseSec: number;
    petXpEarned: number;
    sparringStreak: number;
  };
  top100Readiness: SponsorTierQualification;
}

export interface ConstellationStarNode {
  id: string;
  courseId: string;
  lessonId: string;
  titleRu: string;
  constellationSectorRu: string;
  x: number;
  y: number;
  magnitude: 1 | 2 | 3;
  status: ConstellationStarStatus;
  masteryPct: number;
  fsrsStabilityDays: number;
  lastReviewedDaysAgo: number | null;
  prereqIds: string[];
  unlocksIds: string[];
  summaryRu: string;
  quickDrillQuestions: {
    id: string;
    prompt: string;
    options: string[];
    correctIndex: number;
  }[];
}

export interface ConstellationEdge {
  from: string;
  to: string;
  unlocked: boolean;
}

export interface SkillConstellationGraph {
  studentId: string;
  courseId: string;
  /** set when the course teaches a creative discipline */
  discipline?: DisciplineInfo;
  constellationTitleRu: string;
  nodes: ConstellationStarNode[];
  edges: ConstellationEdge[];
  summary: {
    totalStars: number;
    masteredCount: number;
    fadingCount: number;
    inProgressCount: number;
    lockedCount: number;
    overallHarmonyPct: number;
  };
}

/**
 * Educational DPS formula:
 * round((scorePct * (1 + comboMax * 0.15)) / max(1, avgResponseSec) * 10)
 */
export function calculateEducationalDps(
  scorePct: number,
  comboMax: number,
  avgResponseSec: number,
): number {
  const safeScore = Math.max(0, Math.min(100, Number(scorePct) || 0));
  const safeCombo = Math.max(0, Math.floor(Number(comboMax) || 0));
  const safeTime = Math.max(1, Number(avgResponseSec) || 1);
  return Math.round(((safeScore * (1 + safeCombo * 0.15)) / safeTime) * 10);
}

export function evaluateTop100SponsorTier(
  scorePct: number,
  avgResponseSec: number,
  questionsAnswered: number,
): SponsorTierQualification {
  const qualityOk = scorePct >= 85;
  const speedOk = avgResponseSec <= 4.5;
  const volumeOk = questionsAnswered >= 4;
  const projectedPortalIndex = Math.min(
    100,
    Math.round(scorePct * 0.65 + Math.max(0, 35 - avgResponseSec * 4) + Math.min(10, questionsAnswered)),
  );

  if (scorePct >= 92 && avgResponseSec <= 3.2 && questionsAnswered >= 5) {
    return {
      qualifiedTierRank: "top3",
      tierTitleRu: "Топ-1..3 · Гран-при Яндекс Образование",
      sponsorName: "Яндекс Образование",
      prizeTitleRu: "Ноутбук для учёбы и ИИ-разработки + Яндекс Станция Миди",
      projectedPortalIndex: Math.max(94, projectedPortalIndex),
      requirementsMet: { qualityOk: true, speedOk: true, volumeOk: true },
    };
  }
  if (scorePct >= 85 && avgResponseSec <= 4.8 && questionsAnswered >= 4) {
    return {
      qualifiedTierRank: "top10",
      tierTitleRu: "Топ-4..10 · Лауреат СберОбразование",
      sponsorName: "СберОбразование",
      prizeTitleRu: "Умная колонка SberBoom Mini + Грант на годовой STEM-курс",
      projectedPortalIndex: Math.max(86, projectedPortalIndex),
      requirementsMet: { qualityOk: true, speedOk: true, volumeOk: true },
    };
  }
  if (scorePct >= 75 && avgResponseSec <= 7.5 && questionsAnswered >= 3) {
    return {
      qualifiedTierRank: "top30",
      tierTitleRu: "Топ-11..30 · Стипендиат VK Education & Сферум",
      sponsorName: "VK Education & Сферум",
      prizeTitleRu: "Фирменный мерч-бокс VK + Подписка на образовательные сервисы",
      projectedPortalIndex: Math.max(76, projectedPortalIndex),
      requirementsMet: { qualityOk, speedOk: true, volumeOk: true },
    };
  }
  return {
    qualifiedTierRank: "training",
    tierTitleRu: "Квалификационный резерв Топ-100",
    sponsorName: "Национальный образовательный фонд",
    prizeTitleRu: "Цифровой сертификат претендента Топ-100",
    projectedPortalIndex,
    requirementsMet: { qualityOk, speedOk, volumeOk },
  };
}

export const TARGET_DUMMY_DRILLS: readonly TargetDummyDrill[] = [
  {
    id: "dummy-matching",
    mechanicType: "matching",
    titleRu: "Манекен Сопоставления (Matching)",
    subtitleRu: "Связывание дробей, процентов и эквивалентных формул на скорость",
    icon: "🔗",
    recommendedStance: "crit_precision",
    questions: [
      {
        id: "dm-1",
        prompt: "Сопоставьте дробь 3/4 с её десятичным и процентным эквивалентом:",
        options: ["0.75 и 75%", "0.34 и 34%", "0.80 и 80%", "0.65 и 65%"],
        correctIndex: 0,
        explanationRu: "3 / 4 = 75 / 100 = 0.75 (75%).",
        damageValue: 240,
        hint: "3/4 = 0.75",
      },
      {
        id: "dm-2",
        prompt: "Какая пара величин в физике и информатике образует верное соответствие?",
        options: [
          "Средняя скорость v = s / t · Сложность линейного поиска O(n)",
          "Средняя скорость v = s * t · Сложность O(1)",
          "Плотность ρ = m * V · Сложность O(n²)",
          "Сила тока I = U * R · Сложность O(log n)",
        ],
        correctIndex: 0,
        explanationRu: "Скорость равна пути, делённому на время (v = s/t), а линейный поиск просматривает n элементов за O(n).",
        damageValue: 260,
        hint: "v = s/t",
      },
      {
        id: "dm-3",
        prompt: "Сопоставьте отношение 3 : 1 (рис к далу) с объёмом для 8 чашек смеси:",
        options: [
          "6 чашек риса и 2 чашки дала",
          "5 чашек риса и 3 чашки дала",
          "4 чашки риса и 4 чашки дала",
          "7 чашек риса и 1 чашка дала",
        ],
        correctIndex: 0,
        explanationRu: "Всего 3 + 1 = 4 части. На 8 чашек приходится по 2 чашки на часть: 3×2=6 и 1×2=2.",
        damageValue: 280,
        hint: "6 : 2",
      },
    ],
  },
  {
    id: "dummy-order",
    mechanicType: "order",
    titleRu: "Манекен Алгоритмов и Порядка (Order)",
    subtitleRu: "Выстраивание шагов доказательства и цепочек вычислений без сбоев",
    icon: "📐",
    recommendedStance: "mana_surge",
    questions: [
      {
        id: "do-1",
        prompt: "Укажите правильный порядок шагов при сложении дробей 1/2 + 1/4:",
        options: [
          "1) Найти НОК знаменателей (4) → 2) Привести 1/2 к 2/4 → 3) Сложить 2+1=3 → 4) Записать 3/4",
          "1) Сложить числители 1+1 → 2) Сложить знаменатели 2+4 → 3) Сократить 2/6",
          "1) Перемножить 1/2 и 1/4 → 2) Прибавить 1 → 3) Записать 3/4",
          "1) Разделить 4 на 2 → 2) Вычесть 1/4 → 3) Получить 3/4",
        ],
        correctIndex: 0,
        explanationRu: "Сначала приводим к общему знаменателю, затем складываем числители.",
        damageValue: 250,
        hint: "НОК(2,4)=4",
      },
      {
        id: "do-2",
        prompt: "Расположите числа в порядке строгого возрастания: 0.25, 1/2, 3/4, 0.9",
        options: [
          "0.25 < 1/2 < 3/4 < 0.9",
          "1/2 < 0.25 < 3/4 < 0.9",
          "0.25 < 3/4 < 1/2 < 0.9",
          "0.9 < 3/4 < 1/2 < 0.25",
        ],
        correctIndex: 0,
        explanationRu: "В десятичном виде: 0.25 < 0.50 < 0.75 < 0.90.",
        damageValue: 270,
        hint: "0.25 < 0.5 < 0.75 < 0.9",
      },
      {
        id: "do-3",
        prompt: "Каков верный порядок действий при решении линейного уравнения 3(x - 2) = 15?",
        options: [
          "1) Разделить обе части на 3 (x - 2 = 5) → 2) Прибавить 2 (x = 7) → 3) Проверить 3(7-2)=15",
          "1) Прибавить 2 к 15 → 2) Разделить на 3",
          "1) Умножить 15 на 3 → 2) Вычесть 2",
          "1) Раскрыть скобки 3x - 2 = 15",
        ],
        correctIndex: 0,
        explanationRu: "Разделим обе части на 3, затем перенесём -2 вправо со знаком плюс: x = 7.",
        damageValue: 290,
        hint: "x = 7",
      },
    ],
  },
  {
    id: "dummy-cloze",
    mechanicType: "cloze",
    titleRu: "Манекен Пропусков в Теоремах (Cloze)",
    subtitleRu: "Восстановление ключевых коэффициентов, знаков и терминов в формулах",
    icon: "🧩",
    recommendedStance: "boss_slayer",
    questions: [
      {
        id: "dc-1",
        prompt: "Заполните пропуск в тождестве: (a + b)² = a² + [ ___ ] + b²",
        options: ["2ab", "ab", "4ab", "a²b²"],
        correctIndex: 0,
        explanationRu: "Квадрат суммы равен квадрату первого плюс удвоенное произведение плюс квадрат второго.",
        damageValue: 260,
        hint: "2ab",
      },
      {
        id: "dc-2",
        prompt: "Вставьте пропущенное число: 2/5 + [ ___ ] = 9/10",
        options: ["1/2 (или 5/10)", "3/5", "7/5", "1/10"],
        correctIndex: 0,
        explanationRu: "2/5 = 4/10, значит до 9/10 не хватает 5/10 = 1/2.",
        damageValue: 270,
        hint: "1/2",
      },
      {
        id: "dc-3",
        prompt: "Заполните пропуск в пропорции: если 4 кг яблок стоят 320 ₽, то 7 кг стоят [ ___ ] ₽",
        options: ["560", "480", "520", "640"],
        correctIndex: 0,
        explanationRu: "Цена за 1 кг равна 320 / 4 = 80 ₽. За 7 кг: 80 × 7 = 560 ₽.",
        damageValue: 280,
        hint: "560",
      },
    ],
  },
  {
    id: "dummy-explorable",
    mechanicType: "explorable",
    titleRu: "Манекен Интерактивных Моделей (Explorable)",
    subtitleRu: "Исследование поведения функций, баланса весов и параметров системы",
    icon: "🧭",
    recommendedStance: "aegis_focus",
    questions: [
      {
        id: "de-1",
        prompt: "Если в модели движения v = s / t увеличить путь s в 3 раза, а время t уменьшить в 2 раза, как изменится скорость v?",
        options: ["Увеличится в 6 раз", "Увеличится в 1.5 раза", "Уменьшится в 6 раз", "Не изменится"],
        correctIndex: 0,
        explanationRu: "v_new = (3s) / (t/2) = 6 * (s/t).",
        damageValue: 300,
        hint: "В 6 раз",
      },
      {
        id: "de-2",
        prompt: "На лабораторных весах слева лежит 1/2 кг и 1/4 кг, а справа гиря 1 кг. Какой груз нужно добавить слева для равновесия?",
        options: ["1/4 кг (250 г)", "1/2 кг (500 г)", "1/8 кг (125 г)", "3/4 кг (750 г)"],
        correctIndex: 0,
        explanationRu: "Слева уже 1/2 + 1/4 = 3/4 кг. До 1 кг не хватает 1/4 кг (250 г).",
        damageValue: 310,
        hint: "1/4 кг",
      },
      {
        id: "de-3",
        prompt: "Как изменится площадь квадрата, если его сторону увеличить на 20% (в 1.2 раза)?",
        options: ["Увеличится на 44% (в 1.44 раза)", "Увеличится на 20%", "Увеличится на 40%", "Увеличится в 2.4 раза"],
        correctIndex: 0,
        explanationRu: "S' = (1.2a)² = 1.44a², прирост составляет +44%.",
        damageValue: 330,
        hint: "+44%",
      },
    ],
  },
  {
    id: "dummy-formula-blitz",
    mechanicType: "formula_blitz",
    titleRu: "Манекен Формульного Блица (Formula Blitz)",
    subtitleRu: "Скоростной расчёт устных выражений, степеней и процентов для максимального DPS",
    icon: "⚡",
    recommendedStance: "boss_slayer",
    questions: [
      {
        id: "df-1",
        prompt: "Блиц: чему равно 15% от числа 240?",
        options: ["36", "24", "42", "30"],
        correctIndex: 0,
        explanationRu: "10% от 240 = 24, 5% = 12; 24 + 12 = 36.",
        damageValue: 320,
        hint: "36",
      },
      {
        id: "df-2",
        prompt: "Блиц: вычислите 3/8 + 5/8 + 0.25",
        options: ["1.25", "1.0", "0.875", "1.5"],
        correctIndex: 0,
        explanationRu: "3/8 + 5/8 = 1; 1 + 0.25 = 1.25.",
        damageValue: 340,
        hint: "1.25",
      },
      {
        id: "df-3",
        prompt: "Блиц: чему равен корень уравнения 5x - 12 = 28?",
        options: ["8", "6", "3.2", "9"],
        correctIndex: 0,
        explanationRu: "5x = 40 ⇒ x = 8.",
        damageValue: 360,
        hint: "8",
      },
    ],
  },
] as const;

export const BOSS_SHADOW_BLUEPRINTS: readonly BossShadowBlueprint[] = [
  {
    id: "shadow-archivist-fractions",
    courseId: "course-math-5",
    bossNameRu: "Тень Архивариуса Дробей",
    bossTitleRu: "Хранитель Цитадели Общего Знаменателя (3 фазы)",
    avatarEmoji: "🐉",
    maxShadowHp: 1200,
    phases: [
      {
        phase: 1,
        phaseTitleRu: "Фаза 1 · Щит Разнородных Знаменателей",
        bossAttackRu: "Раскол Долей",
        roleCallout: "warrior",
        roleCalloutRu: "🛡️ Воин: «Удар Общего Знаменателя»",
        prompt: "Тень Босса возводит щит из дробей 2/3 и 1/6. Найдите их точную сумму, чтобы пробить первую фазу:",
        options: ["5/6", "3/9", "1/2", "7/6"],
        correctIndex: 0,
        counterDamage: 400,
      },
      {
        phase: 2,
        phaseTitleRu: "Фаза 2 · Вихрь Пропорциональных Смесей",
        bossAttackRu: "Искажение Коэффициентов (3:2)",
        roleCallout: "mage",
        roleCalloutRu: "🔮 Маг: «Чародейский Залп Пропорции»",
        prompt: "Во 2-й фазе босс смешивает реагенты в отношении 3 : 2. Если первого компонента 15 г, какова масса всей смеси?",
        options: ["25 г", "20 г", "30 г", "10 г"],
        correctIndex: 0,
        counterDamage: 400,
      },
      {
        phase: 3,
        phaseTitleRu: "Фаза 3 · Финальный Натиск Сплавов",
        bossAttackRu: "Хроно-Шторм Процентов",
        roleCallout: "healer",
        roleCalloutRu: "💚 Целитель: «Луч Кристальной Точности»",
        prompt: "Финальная фаза! Сплав весом 3.5 кг содержит 20% меди. Сколько граммов меди в ядре босса?",
        options: ["700 г", "350 г", "500 г", "70 г"],
        correctIndex: 0,
        counterDamage: 400,
      },
    ],
  },
  {
    id: "shadow-chrono-logic",
    courseId: "course-math-5",
    bossNameRu: "Фантом Хроно-Логика",
    bossTitleRu: "Владыка Уравнений и Скоростных Алгоритмов (3 фазы)",
    avatarEmoji: "👾",
    maxShadowHp: 1500,
    phases: [
      {
        phase: 1,
        phaseTitleRu: "Фаза 1 · Барьер Линейных Уравнений",
        bossAttackRu: "Петля Неизвестной Переменной",
        roleCallout: "warrior",
        roleCalloutRu: "🛡️ Воин: «Рассечение Скобок»",
        prompt: "Разрушьте барьер 1-й фазы, решив уравнение 4(x - 3) = 20:",
        options: ["x = 8", "x = 5", "x = 6", "x = 11"],
        correctIndex: 0,
        counterDamage: 500,
      },
      {
        phase: 2,
        phaseTitleRu: "Фаза 2 · Импульс Встречного Движения",
        bossAttackRu: "Сдвиг Векторов Скорости",
        roleCallout: "mage",
        roleCalloutRu: "🔮 Маг: «Сингулярность Кинематики»",
        prompt: "Два курьера выехали навстречу друг другу со скоростями 12 км/ч и 18 км/ч. За сколько часов они преодолеют 90 км?",
        options: ["3 часа", "4 часа", "2.5 часа", "5 часов"],
        correctIndex: 0,
        counterDamage: 500,
      },
      {
        phase: 3,
        phaseTitleRu: "Фаза 3 · Квантовое Ядро Степеней",
        bossAttackRu: "Экспоненциальный Перегрев",
        roleCallout: "healer",
        roleCalloutRu: "💚 Целитель: «Стабилизация Гармонии»",
        prompt: "Финальный удар! Вычислите точное значение 2⁵ - 3²:",
        options: ["23", "25", "19", "27"],
        correctIndex: 0,
        counterDamage: 500,
      },
    ],
  },
] as const;

export const DEFAULT_DUEL_QUESTIONS: readonly DuelQuestionItem[] = [
  {
    id: "dq-1",
    prompt: "1/2 кг томатов + 1/4 кг имбиря — какова общая масса в десятичных дробях?",
    options: ["0.65 кг", "0.75 кг", "0.80 кг", "0.54 кг"],
    correct: 1,
    correctIndex: 1,
  },
  {
    id: "dq-2",
    prompt: "Рецепт смеси 3 : 1 (рис : дал). Сколько чашек риса нужно на 2 чашки дала?",
    options: ["4 чашки", "6 чашек", "8 чашек", "3 чашки"],
    correct: 1,
    correctIndex: 1,
  },
  {
    id: "dq-3",
    prompt: "Какой газ выделяют зелёные листья на свету в процессе фотосинтеза?",
    options: ["Углекислый газ (CO₂)", "Азот (N₂)", "Кислород (O₂)", "Аргон (Ar)"],
    correct: 2,
    correctIndex: 2,
  },
  {
    id: "dq-4",
    prompt: "Автомобиль проехал 150 км за 2 часа. Какова его средняя скорость?",
    options: ["60 км/ч", "75 км/ч", "80 км/ч", "70 км/ч"],
    correct: 1,
    correctIndex: 1,
  },
  {
    id: "dq-5",
    prompt: "Вычислите значение выражения 2³ × 5 - 10:",
    options: ["40", "30", "20", "35"],
    correct: 1,
    correctIndex: 1,
  },
] as const;

interface StarBlueprint {
  id: string;
  lessonId: string;
  titleRu: string;
  constellationSectorRu: string;
  x: number;
  y: number;
  magnitude: 1 | 2 | 3;
  defaultStatus: ConstellationStarStatus;
  defaultMasteryPct: number;
  defaultStabilityDays: number;
  lastReviewedDaysAgo: number | null;
  prereqIds: string[];
  unlocksIds: string[];
  summaryRu: string;
  quickDrillQuestions: {
    id: string;
    prompt: string;
    options: string[];
    correctIndex: number;
  }[];
}

const STAR_BLUEPRINTS: readonly StarBlueprint[] = [
  {
    id: "star-fractions-intro",
    lessonId: "lesson-1",
    titleRu: "Доли и Обыкновенные Дроби",
    constellationSectorRu: "Сектор Альфа · Основы Чисел",
    x: 12,
    y: 52,
    magnitude: 2,
    defaultStatus: "mastered",
    defaultMasteryPct: 96,
    defaultStabilityDays: 24,
    lastReviewedDaysAgo: 1,
    prereqIds: [],
    unlocksIds: ["star-common-denom", "star-decimals-pct"],
    summaryRu: "Фундаментальная звезда созвездия: понимание числителя, знаменателя и сокращения равных долей.",
    quickDrillQuestions: [
      { id: "sq-1", prompt: "Сократите дробь 6/8 до несократимой:", options: ["3/4", "2/4", "3/8", "1/2"], correctIndex: 0 },
      { id: "sq-2", prompt: "Какая часть часа составляет 15 минут?", options: ["1/4", "1/3", "1/5", "1/6"], correctIndex: 0 },
      { id: "sq-3", prompt: "Чему равна дробь 1/2 в десятичном виде?", options: ["0.5", "0.2", "0.25", "0.75"], correctIndex: 0 },
    ],
  },
  {
    id: "star-common-denom",
    lessonId: "lesson-2",
    titleRu: "Общий Знаменатель и НОК",
    constellationSectorRu: "Сектор Альфа · Основы Чисел",
    x: 26,
    y: 26,
    magnitude: 2,
    defaultStatus: "mastered",
    defaultMasteryPct: 91,
    defaultStabilityDays: 19,
    lastReviewedDaysAgo: 2,
    prereqIds: ["star-fractions-intro"],
    unlocksIds: ["star-fractions-add", "star-ratios-scale"],
    summaryRu: "Приведение дробей к наименьшему общему знаменателю для точного сравнения и сложения.",
    quickDrillQuestions: [
      { id: "sq-4", prompt: "НОК чисел 4 и 6 равен:", options: ["12", "24", "8", "18"], correctIndex: 0 },
      { id: "sq-5", prompt: "Приведите 2/3 к знаменателю 12:", options: ["8/12", "6/12", "4/12", "9/12"], correctIndex: 0 },
      { id: "sq-6", prompt: "Какая дробь больше: 3/4 или 2/3?", options: ["3/4 (9/12 > 8/12)", "2/3", "Равны", "Нельзя сравнить"], correctIndex: 0 },
    ],
  },
  {
    id: "star-decimals-pct",
    lessonId: "lesson-3",
    titleRu: "Десятичные Дроби и Проценты",
    constellationSectorRu: "Сектор Бета · Десятичный Счёт",
    x: 26,
    y: 76,
    magnitude: 2,
    defaultStatus: "mastered",
    defaultMasteryPct: 89,
    defaultStabilityDays: 16,
    lastReviewedDaysAgo: 3,
    prereqIds: ["star-fractions-intro"],
    unlocksIds: ["star-market-weights", "star-speed-motion"],
    summaryRu: "Мгновенный переход между обыкновенными дробями, десятичной записью и процентами.",
    quickDrillQuestions: [
      { id: "sq-7", prompt: "Переведите 0.75 в проценты:", options: ["75%", "7.5%", "0.75%", "750%"], correctIndex: 0 },
      { id: "sq-8", prompt: "Чему равны 20% от числа 150?", options: ["30", "25", "20", "35"], correctIndex: 0 },
      { id: "sq-9", prompt: "Сложите 0.4 + 0.35:", options: ["0.75", "0.39", "0.70", "1.15"], correctIndex: 0 },
    ],
  },
  {
    id: "star-fractions-add",
    lessonId: "lesson-4",
    titleRu: "Сложение и Вычитание Дробей",
    constellationSectorRu: "Сектор Гамма · Синтез Долей",
    x: 43,
    y: 18,
    magnitude: 3,
    defaultStatus: "fading_review_due",
    defaultMasteryPct: 71,
    defaultStabilityDays: 3.4,
    lastReviewedDaysAgo: 9,
    prereqIds: ["star-common-denom"],
    unlocksIds: ["star-linear-eq"],
    summaryRu: "Кривая памяти FSRS сигнализирует о затухании: освежите навык сложения разнородных дробей за 3 блиц-вопроса!",
    quickDrillQuestions: [
      { id: "sq-10", prompt: "Вычислите 1/2 + 1/4:", options: ["3/4", "2/6", "1/6", "5/4"], correctIndex: 0 },
      { id: "sq-11", prompt: "Вычислите 5/6 - 1/3:", options: ["1/2", "4/3", "2/3", "1/6"], correctIndex: 0 },
      { id: "sq-12", prompt: "Вычислите 3/8 + 5/8:", options: ["1", "8/16", "6/8", "1 1/8"], correctIndex: 0 },
    ],
  },
  {
    id: "star-ratios-scale",
    lessonId: "lesson-5",
    titleRu: "Пропорции и Масштабирование (3:1)",
    constellationSectorRu: "Сектор Гамма · Синтез Долей",
    x: 44,
    y: 48,
    magnitude: 2,
    defaultStatus: "fading_review_due",
    defaultMasteryPct: 68,
    defaultStabilityDays: 3.8,
    lastReviewedDaysAgo: 8,
    prereqIds: ["star-common-denom"],
    unlocksIds: ["star-linear-eq", "star-speed-motion"],
    summaryRu: "Решение задач на отношение частей, масштабирование рецептов и основное свойство пропорции.",
    quickDrillQuestions: [
      { id: "sq-13", prompt: "В смеси отношение риса к далу 3 : 1. Сколько риса нужно на 2 чашки дала?", options: ["6 чашек", "4 чашки", "8 чашек", "3 чашки"], correctIndex: 0 },
      { id: "sq-14", prompt: "Найдите x из пропорции x / 4 = 9 / 6:", options: ["6", "3", "8", "12"], correctIndex: 0 },
      { id: "sq-15", prompt: "Масштаб карты 1 : 100 000. Чему равны 3 см на карте?", options: ["3 км", "30 км", "300 м", "0.3 км"], correctIndex: 0 },
    ],
  },
  {
    id: "star-market-weights",
    lessonId: "lesson-6",
    titleRu: "Рыночные Весы и Текстовые Модели",
    constellationSectorRu: "Сектор Бета · Десятичный Счёт",
    x: 45,
    y: 80,
    magnitude: 2,
    defaultStatus: "in_progress",
    defaultMasteryPct: 64,
    defaultStabilityDays: 6.5,
    lastReviewedDaysAgo: 4,
    prereqIds: ["star-decimals-pct"],
    unlocksIds: ["star-speed-motion"],
    summaryRu: "Прикладные задачи на взвешивание, перевод килограммов в граммы и баланс стоимости.",
    quickDrillQuestions: [
      { id: "sq-16", prompt: "1/2 кг томатов и 1/4 кг имбиря весят вместе:", options: ["750 г", "500 г", "250 г", "850 г"], correctIndex: 0 },
      { id: "sq-17", prompt: "Сколько граммов не хватает от 750 г до полного 1 кг?", options: ["250 г", "150 г", "350 г", "500 г"], correctIndex: 0 },
      { id: "sq-18", prompt: "Если 1 кг стоит 240 ₽, сколько стоят 3/4 кг?", options: ["180 ₽", "160 ₽", "200 ₽", "150 ₽"], correctIndex: 0 },
    ],
  },
  {
    id: "star-linear-eq",
    lessonId: "lesson-7",
    titleRu: "Линейные Уравнения и Скобки",
    constellationSectorRu: "Сектор Дельта · Алгебраический Штурм",
    x: 64,
    y: 28,
    magnitude: 3,
    defaultStatus: "in_progress",
    defaultMasteryPct: 58,
    defaultStabilityDays: 7.0,
    lastReviewedDaysAgo: 3,
    prereqIds: ["star-fractions-add", "star-ratios-scale"],
    unlocksIds: ["star-powers-identities", "star-photosynthesis-balance"],
    summaryRu: "Тождественные преобразования, раскрытие скобок и нахождение корня линейного уравнения.",
    quickDrillQuestions: [
      { id: "sq-19", prompt: "Решите уравнение 3(x - 2) = 15:", options: ["x = 7", "x = 5", "x = 3", "x = 9"], correctIndex: 0 },
      { id: "sq-20", prompt: "Корень уравнения 5x - 12 = 28 равен:", options: ["8", "6", "4", "10"], correctIndex: 0 },
      { id: "sq-21", prompt: "Раскройте скобки 2(3a + 4b):", options: ["6a + 8b", "5a + 6b", "6a + 4b", "3a + 8b"], correctIndex: 0 },
    ],
  },
  {
    id: "star-speed-motion",
    lessonId: "lesson-8",
    titleRu: "Формула Скорости и Поиск O(n)",
    constellationSectorRu: "Сектор Дельта · Алгебраический Штурм",
    x: 65,
    y: 68,
    magnitude: 2,
    defaultStatus: "in_progress",
    defaultMasteryPct: 62,
    defaultStabilityDays: 7.5,
    lastReviewedDaysAgo: 2,
    prereqIds: ["star-ratios-scale", "star-market-weights"],
    unlocksIds: ["star-photosynthesis-balance"],
    summaryRu: "Связь физической скорости v = s / t с оценкой алгоритмической сложности линейного и бинарного поиска.",
    quickDrillQuestions: [
      { id: "sq-22", prompt: "Поезд проехал 180 км за 2.5 часа. Средняя скорость равна:", options: ["72 км/ч", "65 км/ч", "75 км/ч", "90 км/ч"], correctIndex: 0 },
      { id: "sq-23", prompt: "Сколько проверок в худшем случае делает линейный поиск в списке из n элементов?", options: ["n", "1", "log₂(n)", "n²"], correctIndex: 0 },
      { id: "sq-24", prompt: "За какое время велосипедист со скоростью 15 км/ч проедет 45 км?", options: ["3 часа", "2 часа", "4 часа", "2.5 часа"], correctIndex: 0 },
    ],
  },
  {
    id: "star-powers-identities",
    lessonId: "lesson-9",
    titleRu: "Степени и Квадрат Суммы",
    constellationSectorRu: "Сектор Омега · Вершина Рейда",
    x: 80,
    y: 22,
    magnitude: 2,
    defaultStatus: "locked",
    defaultMasteryPct: 32,
    defaultStabilityDays: 2.0,
    lastReviewedDaysAgo: null,
    prereqIds: ["star-linear-eq"],
    unlocksIds: ["star-olympiad-apex"],
    summaryRu: "Формулы сокращённого умножения и быстрый счёт степеней двойки и тройки.",
    quickDrillQuestions: [
      { id: "sq-25", prompt: "Вычислите 2³ × 5:", options: ["40", "30", "25", "80"], correctIndex: 0 },
      { id: "sq-26", prompt: "Раскройте (a + b)²:", options: ["a² + 2ab + b²", "a² + b²", "a² - 2ab + b²", "2a + 2b"], correctIndex: 0 },
      { id: "sq-27", prompt: "Вычислите 2⁴ + 3²:", options: ["25", "17", "23", "32"], correctIndex: 0 },
    ],
  },
  {
    id: "star-olympiad-apex",
    lessonId: "lesson-10",
    titleRu: "Олимпиадный Синтез · Звезда Гран-При Топ-100",
    constellationSectorRu: "Сектор Омега · Вершина Рейда",
    x: 88,
    y: 52,
    magnitude: 3,
    defaultStatus: "locked",
    defaultMasteryPct: 24,
    defaultStabilityDays: 1.5,
    lastReviewedDaysAgo: null,
    prereqIds: ["star-powers-identities", "star-speed-motion"],
    unlocksIds: [],
    summaryRu: "Вершина созвездия: комбинированные задачи Босс-Рейда и национального зачёта Топ-100.",
    quickDrillQuestions: [
      { id: "sq-28", prompt: "Если сторону квадрата увеличить на 20%, на сколько процентов вырастет его площадь?", options: ["На 44%", "На 20%", "На 40%", "На 24%"], correctIndex: 0 },
      { id: "sq-29", prompt: "В сплаве 3.5 кг содержится 20% меди. Масса меди в граммах равна:", options: ["700 г", "350 г", "500 г", "70 г"], correctIndex: 0 },
      { id: "sq-30", prompt: "Чему равна сумма 1/2 + 1/4 + 1/8?", options: ["7/8", "3/8", "5/8", "1"], correctIndex: 0 },
    ],
  },
] as const;

/** What a learner has earned on one star. `at` is when it was last mastered: the forgetting clock. */
export interface StarBoost {
  key: string; // studentId|courseId|starId
  masteryPct: number;
  fsrsStabilityDays: number;
  status: ConstellationStarStatus;
  at?: number;
}
const DAY_MS = 86_400_000;
/**
 * FSRS forgetting curve: the chance of recall after `days`, for a memory whose
 * stability is `stabilityDays` (recall is 90% when days == stability).
 */
export const recallAfter = (days: number, stabilityDays: number): number =>
  stabilityDays > 0 ? 1 / (1 + days / (9 * stabilityDays)) : 0;

export interface TrainingCampStore {
  /** star progress, one row per learner and star; pg wraps putStarBoost to persist it */
  putStarBoost(b: StarBoost): void;
  starBoosts(): StarBoost[];
  /**
   * Content of a course's creative discipline (drills, rehearsal boss, duel questions,
   * skill stars). Set by the API; a course without a discipline keeps the legacy content.
   */
  contentFor?: ((courseId: string) => CampContent | null) | undefined;
  putSession(session: TrainingCampSession): void;
  listSessions(studentId?: string, courseId?: string): TrainingCampSession[];
  putStance(stance: StudentCombatStance): void;
  getStance(studentId: string): StudentCombatStance;
  putDuel(duel: KnowledgeDuel): void;
  getDuel(id: string): KnowledgeDuel | undefined;
  listDuels(courseId?: string): KnowledgeDuel[];
  duelLeaderboard(): DuelLeaderboardRow[];
  getOverview(studentId?: string, courseId?: string): TrainingCampOverview;
  completeDrill(input: {
    studentId?: string | undefined;
    courseId?: string | undefined;
    mode?: CampDrillMode | undefined;
    mechanicType?: CampMechanicType | undefined;
    scorePct: number;
    avgResponseSec: number;
    comboMax?: number | undefined;
    questionsAnswered?: number | undefined;
    stance?: CombatStanceId | undefined;
    stanceId?: CombatStanceId | undefined;
    gamify?: GamifyStore | undefined;
  }): {
    session: TrainingCampSession;
    stance: StudentCombatStance;
    dpsRating: number;
    xpAwarded: number;
    petXpAwarded: number;
    petXpAdded: number;
    sponsorQualification: SponsorTierQualification;
    top100Qualification: SponsorTierQualification;
  };
  buildConstellation(
    studentIdOrInput:
      | string
      | {
          studentId: string;
          courseId?: string | undefined;
          courses?: CourseStore | undefined;
          progress?: ProgressStore | undefined;
          gamify?: GamifyStore | undefined;
          mistakes?: MistakeStore | undefined;
        },
    courseId?: string | undefined,
    courses?: CourseStore | undefined,
    progress?: ProgressStore | undefined,
    gamify?: GamifyStore | undefined,
    mistakes?: MistakeStore | undefined,
  ): SkillConstellationGraph;
  boostConstellationNode(
    input: {
      studentId?: string | undefined;
      courseId?: string | undefined;
      nodeId: string;
      scorePct?: number | undefined;
      avgResponseSec?: number | undefined;
      correctCount?: number | undefined;
      totalQuestions?: number | undefined;
      gamify?: GamifyStore | undefined;
      courses?: CourseStore | undefined;
      progress?: ProgressStore | undefined;
      mistakes?: MistakeStore | undefined;
    },
    courses?: CourseStore | undefined,
    progress?: ProgressStore | undefined,
    gamify?: GamifyStore | undefined,
  ): {
    boostedNode: ConstellationStarNode;
    node: ConstellationStarNode;
    graph: SkillConstellationGraph;
    session: TrainingCampSession;
    xpAwarded: number;
    previousMasteryPct: number;
    newMasteryPct: number;
    goldenAligned: boolean;
  };
  testOutConstellationNode(
    input: {
      studentId?: string | undefined;
      courseId?: string | undefined;
      nodeId: string;
      answers?: number[] | undefined;
      scorePct?: number | undefined;
      courses?: CourseStore | undefined;
      progress?: ProgressStore | undefined;
    },
  ): {
    passed: boolean;
    scorePct: number;
    requiredScorePct: number;
    targetNode: ConstellationStarNode;
    masteredPrereqIds: string[];
    unlockedNodeIds: string[];
    quizQuestions: ConstellationStarNode["quickDrillQuestions"];
    xpAwarded: number;
    graph: SkillConstellationGraph;
    messageRu: string;
  };
  createDuel(input: {
    courseId?: string | undefined;
    topicTitle: string;
    duelType?: DuelType | undefined;
    challengerId?: string | undefined;
    challengerName: string;
    challengerSquad?: string | null | undefined;
    opponentId?: string | undefined;
    opponentName?: string | undefined;
    opponentSquad?: string | null | undefined;
    rewardTokens?: number | undefined;
  }): KnowledgeDuel;
  playDuel(input: {
    duelId: string;
    playerId?: string | undefined;
    playerName?: string | undefined;
    playerSquad?: string | null | undefined;
    answers?: number[] | undefined;
    correctCount?: number | undefined;
    elapsedSec?: number | undefined;
    timeTakenSec?: number | undefined;
    gamify?: GamifyStore | undefined;
  }): {
    duel: KnowledgeDuel;
    playerScore: number;
    playerTimeSec: number;
    opponentScore: number;
    opponentTimeSec: number;
    winnerSide: DuelWinnerSide;
    tokensEarned: number;
    tokensAwarded: number;
    totalDuelTokens: number;
    xpAwarded: number;
  };
}

export function memTrainingCampStore(opts?: { seedDefaults?: boolean }): TrainingCampStore {
  const sessions = new Map<string, TrainingCampSession>();
  // per-learner index: an overview reads one learner's sessions, not a sort of everyone's
  const sessionsByStudent = new Map<string, TrainingCampSession[]>();
  const indexSession = (x: TrainingCampSession) => {
    const list = sessionsByStudent.get(x.studentId) ?? [];
    const i = list.findIndex((y) => y.id === x.id);
    if (i >= 0) list[i] = x; else list.push(x);
    sessionsByStudent.set(x.studentId, list);
  };
  const stances = new Map<string, StudentCombatStance>();
  const duels = new Map<string, KnowledgeDuel>();
  const nodeBoosts = new Map<string, StarBoost>();
  const duelTokens = new Map<string, number>();

  const seed = opts?.seedDefaults ?? true;
  if (seed) {
    const now = 1775000000000;
    stances.set("default-student", {
      studentId: "default-student",
      activeStance: "boss_slayer",
      bonusPct: 15,
      sparringStreak: 4,
      petXpEarned: 140,
      expiresAt: now + 24 * 3600 * 1000,
      updatedAt: now,
    });

    const seedSessions: TrainingCampSession[] = [
      {
        id: "tc-seed-1",
        studentId: "default-student",
        courseId: "course-math-5",
        mode: "target_dummy",
        mechanicType: "formula_blitz",
        scorePct: 94,
        dpsRating: calculateEducationalDps(94, 6, 2.5),
        avgResponseSec: 2.5,
        comboMax: 6,
        questionsAnswered: 6,
        xpAwarded: 55,
        buffGranted: "boss_slayer",
        createdAt: now - 3600_000,
      },
      {
        id: "tc-seed-2",
        studentId: "default-student",
        courseId: "course-math-5",
        mode: "boss_rehearsal",
        mechanicType: "explorable",
        scorePct: 92,
        dpsRating: calculateEducationalDps(92, 5, 2.8),
        avgResponseSec: 2.8,
        comboMax: 5,
        questionsAnswered: 5,
        xpAwarded: 65,
        buffGranted: "aegis_focus",
        createdAt: now - 1800_000,
      },
    ];
    for (const s of seedSessions) { sessions.set(s.id, s); indexSession(s); }

    const qList = [...DEFAULT_DUEL_QUESTIONS];
    const seedDuels: KnowledgeDuel[] = [
      {
        id: "duel-seed-1",
        courseId: "course-math-5",
        topicTitle: "Алиса vs Тимур · Блиц по дробям и пропорциям",
        duelType: "1v1",
        challengerId: "st-alisa",
        challengerName: "Алиса Морозова",
        challengerSquad: "Орден Мудрой Совы",
        opponentId: "st-timur",
        opponentName: "Тимур Громов",
        opponentSquad: "Легион Кибер-Барса",
        questions: qList,
        challengerScore: 5,
        challengerTimeSec: 14.2,
        opponentScore: 4,
        opponentTimeSec: 17.8,
        winnerSide: "challenger",
        status: "completed",
        rewardTokens: 35,
        createdAt: now - 9000_000,
        completedAt: now - 8400_000,
      },
      {
        id: "duel-seed-2",
        courseId: "course-math-5",
        topicTitle: "Орден Мудрой Совы vs Легион Кибер-Барса · Штурм Уравнений",
        duelType: "squad_clash",
        challengerId: "st-owl-cap",
        challengerName: "Орден Мудрой Совы",
        challengerSquad: "Орден Мудрой Совы",
        opponentId: "st-bars-cap",
        opponentName: "Легион Кибер-Барса",
        opponentSquad: "Легион Кибер-Барса",
        questions: qList,
        challengerScore: 4,
        challengerTimeSec: 16.5,
        opponentScore: 5,
        opponentTimeSec: 13.9,
        winnerSide: "opponent",
        status: "completed",
        rewardTokens: 50,
        createdAt: now - 7000_000,
        completedAt: now - 6200_000,
      },
      {
        id: "duel-seed-3",
        courseId: "course-math-5",
        topicTitle: "Открытый вызов · Скоростной счёт процентов и НОК",
        duelType: "1v1",
        challengerId: "st-daria",
        challengerName: "Дарья Соколова",
        challengerSquad: "Стражи Кристалла",
        opponentId: "open-challenger",
        opponentName: "Ожидает соперника",
        opponentSquad: null,
        questions: qList,
        challengerScore: 4,
        challengerTimeSec: 16.8,
        opponentScore: 0,
        opponentTimeSec: 0,
        winnerSide: null,
        status: "open",
        rewardTokens: 40,
        createdAt: now - 1200_000,
        completedAt: null,
      },
    ];
    for (const d of seedDuels) duels.set(d.id, d);
  }

  const normalizeStance = (raw: string | undefined, fallback: CombatStanceId = "boss_slayer"): CombatStanceId => {
    if (!raw) return fallback;
    return STANCE_ALIASES[raw] ?? (raw as CombatStanceId);
  };

  const store: TrainingCampStore = {
    putStarBoost(b) { nodeBoosts.set(b.key, b); },
    starBoosts: () => [...nodeBoosts.values()],
    putSession(session) {
      sessions.set(session.id, session);
      indexSession(session);
    },
    listSessions(studentId, courseId) {
      // only this learner's sessions (it used to fall back to other learners' when empty)
      const own = studentId ? sessionsByStudent.get(studentId) ?? [] : [...sessions.values()];
      return own
        .filter((s) => !courseId || s.courseId === courseId || s.courseId === "course-math-5")
        .sort((a, b) => b.createdAt - a.createdAt);
    },
    putStance(stance) {
      stances.set(stance.studentId, stance);
    },
    getStance(studentId) {
      const existing = stances.get(studentId);
      if (existing) return existing;
      const fallback = stances.get("default-student");
      const now = Date.now();
      return {
        studentId,
        activeStance: fallback?.activeStance ?? "boss_slayer",
        bonusPct: fallback?.bonusPct ?? 15,
        sparringStreak: fallback?.sparringStreak ?? 4,
        petXpEarned: fallback?.petXpEarned ?? 140,
        expiresAt: now + 24 * 3600 * 1000,
        updatedAt: now,
      };
    },
    putDuel(duel) {
      duels.set(duel.id, duel);
    },
    getDuel(id) {
      return duels.get(id);
    },
    listDuels(courseId) {
      const all = [...duels.values()].sort((a, b) => b.createdAt - a.createdAt);
      if (!courseId) return all;
      // a course with its own discipline shows only its own duels, never the legacy seed
      if (store.contentFor?.(courseId)) return all.filter((d) => d.courseId === courseId);
      const byCourse = all.filter((d) => d.courseId === courseId || d.courseId === "course-math-5");
      return byCourse.length > 0 ? byCourse : all;
    },
    duelLeaderboard() {
      const stats = new Map<
        string,
        {
          participantId: string;
          participantName: string;
          squadName: string | null;
          wins: number;
          duelsPlayed: number;
          totalTokens: number;
          fastestSec: number;
        }
      >();
      const touch = (id: string, name: string, squad: string | null) => {
        let row = stats.get(id);
        if (!row) {
          row = {
            participantId: id,
            participantName: name,
            squadName: squad,
            wins: 0,
            duelsPlayed: 0,
            totalTokens: duelTokens.get(id) ?? 0,
            fastestSec: 99.9,
          };
          stats.set(id, row);
        }
        return row;
      };

      for (const d of duels.values()) {
        if (d.status !== "completed") continue;
        const cRow = touch(d.challengerId, d.challengerName, d.challengerSquad);
        cRow.duelsPlayed += 1;
        if (d.challengerTimeSec > 0) cRow.fastestSec = Math.min(cRow.fastestSec, d.challengerTimeSec);
        if (d.winnerSide === "challenger") {
          cRow.wins += 1;
          cRow.totalTokens += d.rewardTokens;
        } else if (d.winnerSide === "draw") {
          cRow.totalTokens += Math.round(d.rewardTokens * 0.5);
        }

        const oRow = touch(d.opponentId, d.opponentName, d.opponentSquad);
        oRow.duelsPlayed += 1;
        if (d.opponentTimeSec > 0) oRow.fastestSec = Math.min(oRow.fastestSec, d.opponentTimeSec);
        if (d.winnerSide === "opponent") {
          oRow.wins += 1;
          oRow.totalTokens += d.rewardTokens;
        } else if (d.winnerSide === "draw") {
          oRow.totalTokens += Math.round(d.rewardTokens * 0.5);
        }
      }

      return [...stats.values()]
        .sort((a, b) => b.totalTokens - a.totalTokens || b.wins - a.wins || a.fastestSec - b.fastestSec)
        .map((r, i) => ({
          ...r,
          fastestSec: r.fastestSec > 90 ? 15.0 : +r.fastestSec.toFixed(1),
          bannerTrophyRu:
            i === 0
              ? "🏆 Золотое Знамя Арены Вызовов"
              : i === 1
                ? "🥈 Серебряный Штандарт Спринта"
                : "🥉 Бронзовый Вымпел Тактики",
        }));
    },
    getOverview(studentId = "default-student", courseId = "course-math-5") {
      const pack = store.contentFor?.(courseId) ?? null;
      const stance = store.getStance(studentId);
      const sess = store.listSessions(studentId, courseId);
      const peakDps = sess.reduce((m, s) => Math.max(m, s.dpsRating), 420);
      const avgScorePct =
        sess.length > 0 ? Math.round(sess.reduce((a, s) => a + s.scorePct, 0) / sess.length) : 92;
      const bestCombo = sess.reduce((m, s) => Math.max(m, s.comboMax), 6);
      const avgResponseSec =
        sess.length > 0
          ? +(sess.reduce((a, s) => a + s.avgResponseSec, 0) / sess.length).toFixed(1)
          : 2.6;
      const totalQuestions = sess.reduce((a, s) => a + s.questionsAnswered, 0) || 8;
      const top100Readiness = evaluateTop100SponsorTier(avgScorePct, avgResponseSec, totalQuestions);

      return {
        studentId,
        courseId,
        stance,
        stanceSpecs: [...COMBAT_STANCE_SPECS],
        sessions: sess.slice(0, 20), // recent ones; stats below cover all
        drills: pack ? pack.drills : [...TARGET_DUMMY_DRILLS],
        bossBlueprints: pack ? pack.bossBlueprints.map((b) => ({ ...b, courseId })) : [...BOSS_SHADOW_BLUEPRINTS],
        ...(pack ? { discipline: pack.discipline } : {}),
        stats: {
          totalDrills: sess.length,
          peakDps,
          avgScorePct,
          bestCombo,
          avgResponseSec,
          petXpEarned: stance.petXpEarned,
          sparringStreak: stance.sparringStreak,
        },
        top100Readiness,
      };
    },
    completeDrill(input) {
      const now = Date.now();
      const studentId = input.studentId || "default-student";
      const courseId = input.courseId || "course-math-5";
      const mode: CampDrillMode = input.mode ?? "target_dummy";
      const mechanicType: CampMechanicType = input.mechanicType ?? "matching";
      const scorePct = Math.max(0, Math.min(100, Math.round((Number(input.scorePct) || 0) * 10) / 10));
      const avgResponseSec = Math.max(0.5, Math.round((Number(input.avgResponseSec) || 3.5) * 10) / 10);
      const comboMax = Math.max(0, Math.floor(Number(input.comboMax) || 0));
      const questionsAnswered = Math.max(1, Math.floor(Number(input.questionsAnswered) || 5));

      const dpsRating = calculateEducationalDps(scorePct, comboMax, avgResponseSec);
      const baseXp =
        mode === "boss_rehearsal" || mode === "boss_shadow"
          ? 45
          : mode === "top100_blitz" || mode === "top100_sprint"
            ? 50
            : 35;
      const xpAwarded = Math.round(baseXp * (0.5 + scorePct / 200)) + Math.min(25, comboMax * 2);
      const petXpAdded = Math.max(12, Math.round(xpAwarded * 0.6));

      const prevStance = store.getStance(studentId);
      const chosenStance = normalizeStance(input.stance ?? input.stanceId, prevStance.activeStance);
      const spec =
        COMBAT_STANCE_SPECS.find((s) => s.id === chosenStance) ??
        COMBAT_STANCE_SPECS[0]!;

      const updatedStance: StudentCombatStance = {
        studentId,
        activeStance: chosenStance,
        bonusPct: spec.bonusPct,
        sparringStreak: prevStance.sparringStreak + 1,
        petXpEarned: prevStance.petXpEarned + petXpAdded,
        expiresAt: now + 24 * 3600 * 1000,
        updatedAt: now,
      };
      store.putStance(updatedStance);

      const session: TrainingCampSession = {
        id: `tc-${uuid()}`,
        studentId,
        courseId,
        mode,
        mechanicType,
        scorePct,
        dpsRating,
        avgResponseSec,
        comboMax,
        questionsAnswered,
        xpAwarded,
        buffGranted: chosenStance,
        createdAt: now,
      };
      store.putSession(session);

      const top100Qualification = evaluateTop100SponsorTier(scorePct, avgResponseSec, questionsAnswered);
      return {
        session,
        stance: updatedStance,
        dpsRating,
        xpAwarded,
        petXpAwarded: petXpAdded,
        petXpAdded,
        sponsorQualification: top100Qualification,
        top100Qualification,
      };
    },
    buildConstellation(studentIdOrInput, courseIdArg, coursesArg, progressArg) {
      const studentId =
        typeof studentIdOrInput === "string"
          ? studentIdOrInput || "default-student"
          : studentIdOrInput.studentId || "default-student";
      const courseId =
        typeof studentIdOrInput === "string"
          ? courseIdArg || "course-math-5"
          : studentIdOrInput.courseId || "course-math-5";
      const courses =
        typeof studentIdOrInput === "string" ? coursesArg : studentIdOrInput.courses;
      const progress =
        typeof studentIdOrInput === "string" ? progressArg : studentIdOrInput.progress;

      const pack = store.contentFor?.(courseId) ?? null;
      const courseObj = courses?.courseById(courseId);
      // discipline stars are skills, not lessons: they are earned by answering, never by position in the course
      const courseLessons = pack ? [] : courseObj?.lessons ?? [];
      const blueprints: readonly StarBlueprint[] = pack ? pack.stars : STAR_BLUEPRINTS;

      const nodes: ConstellationStarNode[] = blueprints.map((bp, idx) => {
        const linkedLesson = courseLessons[idx] ?? null;
        const lessonProg =
          linkedLesson && progress ? progress.get(studentId, linkedLesson.id) : undefined;
        // per learner only: one learner's test-out must not mark the star for the class
        const boost = nodeBoosts.get(`${studentId}|${courseId}|${bp.id}`);

        let masteryPct = bp.defaultMasteryPct;
        let fsrsStabilityDays = bp.defaultStabilityDays;
        let status: ConstellationStarStatus = bp.defaultStatus;

        if (lessonProg?.state === "passed") {
          masteryPct = Math.max(masteryPct, 92);
          fsrsStabilityDays = Math.max(fsrsStabilityDays, 21);
          status = "mastered";
        }
        let reviewedDaysAgo: number | null = boost ? 0 : bp.lastReviewedDaysAgo;
        if (boost) {
          masteryPct = boost.masteryPct;
          fsrsStabilityDays = boost.fsrsStabilityDays;
          status = boost.status;
          // A discipline star dims with time. Past its stability the recall chance is
          // under 90%: the star turns amber and asks for a short review.
          if (pack && boost.at && boost.status === "mastered") {
            const days = Math.max(0, (Date.now() - boost.at) / DAY_MS);
            reviewedDaysAgo = Math.floor(days);
            if (days > boost.fsrsStabilityDays) {
              status = "fading_review_due";
              masteryPct = Math.round(boost.masteryPct * (recallAfter(days, boost.fsrsStabilityDays) / 0.9));
            }
          }
        }

        return {
          id: bp.id,
          courseId,
          lessonId: linkedLesson?.id ?? bp.lessonId,
          titleRu: bp.titleRu,
          constellationSectorRu: bp.constellationSectorRu,
          x: bp.x,
          y: bp.y,
          magnitude: bp.magnitude,
          status,
          masteryPct,
          fsrsStabilityDays,
          lastReviewedDaysAgo: reviewedDaysAgo,
          prereqIds: [...bp.prereqIds],
          unlocksIds: [...bp.unlocksIds],
          summaryRu: bp.summaryRu,
          quickDrillQuestions: bp.quickDrillQuestions.map((q) => ({ ...q })),
        };
      });

      const byId = new Map(nodes.map((n) => [n.id, n]));
      for (const n of nodes) {
        if (n.status !== "locked") continue;
        const prereqsMastered =
          n.prereqIds.length > 0 &&
          n.prereqIds.every((pid) => {
            const st = byId.get(pid)?.status;
            // a star that is due for review was still earned: it does not lock what it opened
            return st === "mastered" || (!!pack && st === "fading_review_due");
          });
        if (prereqsMastered) {
          n.status = "in_progress";
          if (!pack) n.masteryPct = Math.max(n.masteryPct, 48);
        }
      }

      const edges: ConstellationEdge[] = [];
      for (const n of nodes) {
        for (const pid of n.prereqIds) {
          const fromNode = byId.get(pid);
          edges.push({
            from: pid,
            to: n.id,
            unlocked: fromNode?.status === "mastered" || n.status !== "locked",
          });
        }
      }

      const masteredCount = nodes.filter((n) => n.status === "mastered").length;
      const fadingCount = nodes.filter((n) => n.status === "fading_review_due").length;
      const inProgressCount = nodes.filter((n) => n.status === "in_progress").length;
      const lockedCount = nodes.filter((n) => n.status === "locked").length;
      const overallHarmonyPct = Math.round(
        nodes.reduce((acc, n) => acc + n.masteryPct, 0) / Math.max(1, nodes.length),
      );

      return {
        studentId,
        courseId,
        constellationTitleRu: pack ? pack.mapTitle : "Созвездие Великого Навигатора Чисел",
        ...(pack ? { discipline: pack.discipline } : {}),
        nodes,
        edges,
        summary: {
          totalStars: nodes.length,
          masteredCount,
          fadingCount,
          inProgressCount,
          lockedCount,
          overallHarmonyPct,
        },
      };
    },
    boostConstellationNode(input, courses, progress) {
      const studentId = input.studentId || "default-student";
      const courseId = input.courseId || "course-math-5";
      const before = store.buildConstellation(
        studentId,
        courseId,
        courses ?? input.courses,
        progress ?? input.progress,
      );
      const target = before.nodes.find((n) => n.id === input.nodeId) ?? before.nodes[0]!;
      const previousMasteryPct = target.masteryPct;

      // no score → nothing was answered; a star is mastered only by answering well
      const scorePct = Math.max(0, Math.min(100, Number(input.scorePct ?? 0) || 0));
      const mastered = scorePct >= BOOST_MASTERY_PCT;
      const newMasteryPct = mastered
        ? Math.max(92, Math.min(100, Math.max(scorePct, previousMasteryPct + 24)))
        : Math.max(previousMasteryPct, Math.min(91, previousMasteryPct + Math.round(scorePct / 10)));
      const newStability = mastered ? +(target.fsrsStabilityDays + 14).toFixed(1) : target.fsrsStabilityDays;

      const boostKey = `${studentId}|${courseId}|${target.id}`;
      const earlier = nodeBoosts.get(boostKey);
      store.putStarBoost({
        key: boostKey,
        masteryPct: newMasteryPct,
        fsrsStabilityDays: newStability,
        // a failed review of an earned star leaves it earned and still due
        status: mastered ? "mastered" : earlier?.status ?? target.status,
        ...(mastered ? { at: Date.now() } : earlier?.at ? { at: earlier.at } : {}),
      });

      const drillOut = store.completeDrill({
        studentId,
        courseId,
        mode: "constellation_boost",
        mechanicType: "formula_blitz",
        scorePct,
        avgResponseSec: input.avgResponseSec ?? 2.4,
        comboMax: 3,
        questionsAnswered: 3,
        stance: "crit_precision",
      });

      const graph = store.buildConstellation(
        studentId,
        courseId,
        courses ?? input.courses,
        progress ?? input.progress,
      );
      const boostedNode = graph.nodes.find((n) => n.id === target.id) ?? target;

      return {
        boostedNode,
        node: boostedNode,
        graph,
        session: drillOut.session,
        xpAwarded: drillOut.session.xpAwarded,
        previousMasteryPct,
        newMasteryPct: boostedNode.masteryPct,
        goldenAligned: boostedNode.status === "mastered",
      };
    },
    testOutConstellationNode(input) {
      const studentId = input.studentId || "default-student";
      const courseId = input.courseId || "course-math-5";
      const before = store.buildConstellation(
        studentId,
        courseId,
        input.courses,
        input.progress,
      );
      const byId = new Map(before.nodes.map((n) => [n.id, n]));
      const target = byId.get(input.nodeId) ?? before.nodes[before.nodes.length - 1]!;

      // Collect transitive prerequisites via BFS/DFS
      const prereqOrder: string[] = [];
      const visited = new Set<string>();
      const visit = (id: string) => {
        if (visited.has(id)) return;
        visited.add(id);
        const node = byId.get(id);
        if (!node) return;
        for (const pid of node.prereqIds) {
          visit(pid);
        }
        if (id !== target.id) prereqOrder.push(id);
      };
      visit(target.id);

      // Build verification quiz from prerequisite nodes + target node
      const quizQuestions: ConstellationStarNode["quickDrillQuestions"] = [];
      for (const pid of prereqOrder) {
        const pNode = byId.get(pid);
        if (pNode && pNode.quickDrillQuestions.length > 0) {
          quizQuestions.push({ ...pNode.quickDrillQuestions[0]! });
        }
      }
      for (const q of target.quickDrillQuestions) {
        if (quizQuestions.length < 5) {
          quizQuestions.push({ ...q });
        }
      }
      if (quizQuestions.length === 0 && target.quickDrillQuestions.length > 0) {
        quizQuestions.push(...target.quickDrillQuestions.map((q) => ({ ...q })));
      }

      const requiredScorePct = 75;
      // Nothing answered = 0%. Every question counts: skipping one is a wrong answer.
      let scorePct = 0;
      if (typeof input.scorePct === "number") {
        scorePct = Math.max(0, Math.min(100, Math.round(input.scorePct)));
      } else if (Array.isArray(input.answers) && quizQuestions.length > 0) {
        let correct = 0;
        for (let i = 0; i < quizQuestions.length; i++) {
          if (Number(input.answers[i]) === quizQuestions[i]!.correctIndex) correct += 1;
        }
        scorePct = Math.round((correct / quizQuestions.length) * 100);
      }

      const passed = scorePct >= requiredScorePct;
      const unlockedNodeIds: string[] = [];

      if (passed) {
        for (const pid of [...prereqOrder, target.id]) {
          store.putStarBoost({
            key: `${studentId}|${courseId}|${pid}`,
            masteryPct: Math.max(92, scorePct),
            fsrsStabilityDays: 21,
            status: "mastered",
            at: Date.now(),
          });
          unlockedNodeIds.push(pid);
        }
      }

      const graph = store.buildConstellation(
        studentId,
        courseId,
        input.courses,
        input.progress,
      );
      const updatedTarget = graph.nodes.find((n) => n.id === target.id) ?? target;
      const xpAwarded = passed ? 45 + prereqOrder.length * 15 : 0;

      return {
        passed,
        scorePct,
        requiredScorePct,
        targetNode: updatedTarget,
        masteredPrereqIds: prereqOrder,
        unlockedNodeIds,
        quizQuestions,
        xpAwarded,
        graph,
        messageRu: passed
          ? `Экстернат пройден (${scorePct}%): узел «${updatedTarget.titleRu}» и ${prereqOrder.length} пререквизитов разблокированы!`
          : `Экстернат не сдан (${scorePct}% < ${requiredScorePct}%): повторите базовые узлы перед прыжком.`,
      };
    },
    createDuel(input) {
      const now = Date.now();
      const duelType: DuelType = input.duelType === "squad_clash" ? "squad_clash" : "1v1";
      const duelPack = store.contentFor?.(input.courseId || "") ?? null;
      const duel: KnowledgeDuel = {
        id: `duel-${uuid()}`,
        courseId: input.courseId || "course-math-5",
        topicTitle: input.topicTitle.trim() || (duelPack ? `${duelPack.discipline.title} duel` : "Блиц-вызов: Дроби, пропорции и формулы"),
        duelType,
        challengerId: input.challengerId || "default-student",
        challengerName: input.challengerName.trim() || "Герой Класса",
        challengerSquad:
          input.challengerSquad ?? (duelType === "squad_clash" ? "Орден Мудрой Совы" : null),
        opponentId: input.opponentId || (duelType === "squad_clash" ? "squad-rival" : "st-rival"),
        opponentName:
          input.opponentName?.trim() ||
          (duelType === "squad_clash" ? "Легион Кибер-Барса" : "Максим Орлов"),
        opponentSquad:
          input.opponentSquad ?? (duelType === "squad_clash" ? "Легион Кибер-Барса" : null),
        questions: (duelPack ? duelPack.duelQuestions : DEFAULT_DUEL_QUESTIONS).map((q) => ({ ...q })),
        challengerScore: 4,
        challengerTimeSec: 17.4,
        opponentScore: 0,
        opponentTimeSec: 0,
        winnerSide: null,
        status: "open",
        rewardTokens: input.rewardTokens ?? (duelType === "squad_clash" ? 50 : 30),
        createdAt: now,
        completedAt: null,
      };
      store.putDuel(duel);
      return duel;
    },
    playDuel(input) {
      const existing = store.getDuel(input.duelId);
      if (!existing) throw new Error("DUEL_NOT_FOUND");
      const qList =
        existing.questions.length > 0
          ? existing.questions
          : DEFAULT_DUEL_QUESTIONS.map((q) => ({ ...q }));

      let playerScore = 0;
      if (typeof input.correctCount === "number") {
        playerScore = Math.max(0, Math.min(qList.length, Math.floor(input.correctCount)));
      } else if (Array.isArray(input.answers) && input.answers.length > 0) {
        for (let i = 0; i < qList.length; i++) {
          const expected = qList[i]!.correctIndex ?? qList[i]!.correct;
          if (Number(input.answers[i]) === expected) {
            playerScore += 1;
          }
        }
      }

      const playerTimeSec = Math.max(
        4.0,
        +(Number(input.elapsedSec ?? input.timeTakenSec ?? 14.5) || 14.5).toFixed(1),
      );

      const opponentScore = Math.min(qList.length, Math.max(3, qList.length - 1));
      const opponentTimeSec = 17.8;

      let winnerSide: DuelWinnerSide = "draw";
      if (
        playerScore > opponentScore ||
        (playerScore === opponentScore && playerTimeSec <= opponentTimeSec)
      ) {
        winnerSide = "challenger";
      } else {
        winnerSide = "opponent";
      }

      const updated: KnowledgeDuel = {
        ...existing,
        challengerScore: playerScore,
        challengerTimeSec: playerTimeSec,
        opponentScore,
        opponentTimeSec,
        winnerSide,
        status: "completed",
        completedAt: Date.now(),
      };
      store.putDuel(updated);

      const tokensEarned =
        winnerSide === "challenger"
          ? updated.rewardTokens
          : Math.max(15, Math.round(updated.rewardTokens * 0.5));
      const pid = input.playerId || "default-student";
      const totalDuelTokens = (duelTokens.get(pid) ?? 80) + tokensEarned;
      duelTokens.set(pid, totalDuelTokens);

      return {
        duel: updated,
        playerScore,
        playerTimeSec,
        opponentScore,
        opponentTimeSec,
        winnerSide,
        tokensEarned,
        tokensAwarded: tokensEarned,
        totalDuelTokens,
        xpAwarded: tokensEarned,
      };
    },
  };

  return store;
}
