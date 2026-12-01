/**
 * Proposal #5: Co-op Social RPG — JRPG Role Skill Trees, Squad SOS Beacon ("Маяк отряда")
 * & Class Community Goals ("Общая цель класса").
 *
 * Compliant with PLAN-C8 child safety:
 * - No free-text student-to-student DM in Squad SOS Beacons.
 * - Students select from 4 structured SOS signals and assist with 4 structured study cards.
 * - No negative leaderboards or individual shaming; Class Community Goals aggregate by squad.
 */

import { uuid } from "./auth";

// ---- 1. JRPG Role Skill Tree ----

export type CoopRoleId = "healer" | "guardian" | "scout" | "sage";
export const COOP_ROLES: readonly CoopRoleId[] = ["healer", "guardian", "scout", "sage"] as const;

export const isCoopRole = (v: unknown): v is CoopRoleId =>
  typeof v === "string" && (COOP_ROLES as readonly string[]).includes(v);

export type SkillNodeId =
  | "sage_1" | "sage_2" | "sage_3"
  | "healer_1" | "healer_2" | "healer_3"
  | "guardian_1" | "guardian_2" | "guardian_3"
  | "scout_1" | "scout_2" | "scout_3";

export interface SkillNodeDef {
  id: SkillNodeId;
  roleId: CoopRoleId;
  tier: 1 | 2 | 3;
  prerequisite: SkillNodeId | null;
  titleKey: string;
  descKey: string;
  titleEn: string;
  titleRu: string;
  perkKind: string;
  icon: "compass" | "scroll" | "star" | "heart" | "flame" | "shield" | "bolt" | "eye" | "swords";
}

export const SKILL_NODES: readonly SkillNodeDef[] = [
  // Sage (Мудрец)
  {
    id: "sage_1",
    roleId: "sage",
    tier: 1,
    prerequisite: null,
    titleKey: "classroom.skills.node.sage_1.title",
    descKey: "classroom.skills.node.sage_1.desc",
    titleEn: "Wise Gaze: +1 hint in lesson",
    titleRu: "Мудрый взор: +1 подсказка в уроке",
    perkKind: "lesson_hint_plus_1",
    icon: "eye",
  },
  {
    id: "sage_2",
    roleId: "sage",
    tier: 2,
    prerequisite: "sage_1",
    titleKey: "classroom.skills.node.sage_2.title",
    descKey: "classroom.skills.node.sage_2.desc",
    titleEn: "Archivist: +10% XP for FSRS cards",
    titleRu: "Архивариус: +10% XP за FSRS-карточки",
    perkKind: "fsrs_xp_boost_10",
    icon: "scroll",
  },
  {
    id: "sage_3",
    roleId: "sage",
    tier: 3,
    prerequisite: "sage_2",
    titleKey: "classroom.skills.node.sage_3.title",
    descKey: "classroom.skills.node.sage_3.desc",
    titleEn: "Foresight: start raid with 1 Insight scroll",
    titleRu: "Прозрение: старт рейда с 1 свитком Insight",
    perkKind: "raid_start_insight",
    icon: "star",
  },
  // Healer (Целитель)
  {
    id: "healer_1",
    roleId: "healer",
    tier: 1,
    prerequisite: null,
    titleKey: "classroom.skills.node.healer_1.title",
    descKey: "classroom.skills.node.healer_1.desc",
    titleEn: "Herbal Brew: +1 potion per week",
    titleRu: "Травяной отвар: +1 зелье в неделю",
    perkKind: "weekly_potion_1",
    icon: "heart",
  },
  {
    id: "healer_2",
    roleId: "healer",
    tier: 2,
    prerequisite: "healer_1",
    titleKey: "classroom.skills.node.healer_2.title",
    descKey: "classroom.skills.node.healer_2.desc",
    titleEn: "Support Aura: +15 XP for Squad SOS assist",
    titleRu: "Аура поддержки: +15 XP за помощь по Маяку отряда",
    perkKind: "sos_assist_xp_15",
    icon: "star",
  },
  {
    id: "healer_3",
    roleId: "healer",
    tier: 3,
    prerequisite: "healer_2",
    titleKey: "classroom.skills.node.healer_3.title",
    descKey: "classroom.skills.node.healer_3.desc",
    titleEn: "Flame Ward: squad streak protection",
    titleRu: "Оберег пламени: защита серии отряда",
    perkKind: "squad_streak_ward",
    icon: "flame",
  },
  // Guardian (Страж)
  {
    id: "guardian_1",
    roleId: "guardian",
    tier: 1,
    prerequisite: null,
    titleKey: "classroom.skills.node.guardian_1.title",
    descKey: "classroom.skills.node.guardian_1.desc",
    titleEn: "Sturdy Shield: +1 shield per raid",
    titleRu: "Крепкий щит: +1 щит на рейд",
    perkKind: "raid_shield_1",
    icon: "shield",
  },
  {
    id: "guardian_2",
    roleId: "guardian",
    tier: 2,
    prerequisite: "guardian_1",
    titleKey: "classroom.skills.node.guardian_2.title",
    descKey: "classroom.skills.node.guardian_2.desc",
    titleEn: "Fortitude: +1 max stamina in raid",
    titleRu: "Стойкость: +1 макс. выносливость в рейде",
    perkKind: "raid_stamina_plus_1",
    icon: "bolt",
  },
  {
    id: "guardian_3",
    roleId: "guardian",
    tier: 3,
    prerequisite: "guardian_2",
    titleKey: "classroom.skills.node.guardian_3.title",
    descKey: "classroom.skills.node.guardian_3.desc",
    titleEn: "Bastion: boss damage to squad -15%",
    titleRu: "Бастион: урон босса по отряду -15%",
    perkKind: "boss_dmg_reduce_15",
    icon: "shield",
  },
  // Scout (Разведчик)
  {
    id: "scout_1",
    roleId: "scout",
    tier: 1,
    prerequisite: null,
    titleKey: "classroom.skills.node.scout_1.title",
    descKey: "classroom.skills.node.scout_1.desc",
    titleEn: "Keen Eye: 50/50 reveal once per lesson",
    titleRu: "Острый глаз: показ 50/50 раз в урок",
    perkKind: "lesson_5050_1",
    icon: "compass",
  },
  {
    id: "scout_2",
    roleId: "scout",
    tier: 2,
    prerequisite: "scout_1",
    titleKey: "classroom.skills.node.scout_2.title",
    descKey: "classroom.skills.node.scout_2.desc",
    titleEn: "Pathfinder: +10% XP for lesson moments",
    titleRu: "Следопыт: +10% XP за моменты урока",
    perkKind: "moment_xp_boost_10",
    icon: "bolt",
  },
  {
    id: "scout_3",
    roleId: "scout",
    tier: 3,
    prerequisite: "scout_2",
    titleKey: "classroom.skills.node.scout_3.title",
    descKey: "classroom.skills.node.scout_3.desc",
    titleEn: "Critical Lunge: +20% combo damage",
    titleRu: "Критический выпад: +20% урона в комбо",
    perkKind: "combo_dmg_20",
    icon: "swords",
  },
] as const;

export const skillNodeById = (id: unknown): SkillNodeDef | undefined =>
  typeof id === "string" ? SKILL_NODES.find((n) => n.id === id) : undefined;

/** What a student's unlocked skill nodes actually do in a raid. Pure: the caller
 *  derives this from the tree on every request, so a perk takes effect the moment
 *  it is unlocked and disappears if it is ever revoked. */
export interface RaidPerks {
  /** extra stamina on top of the raid cap (guardian_2) */
  maxStaminaBonus: number;
  /** boss damage the squad takes is multiplied by this (guardian_3) */
  bossDamageFactor: number;
  /** extra combo damage (scout_3) */
  comboDamageBonus: number;
  /** start the raid with a shield (guardian_1) */
  startShield: boolean;
  /** start the raid with an insight (sage_3) */
  startInsight: boolean;
  /** a hint available on the first boss question (sage_1) */
  firstHint: boolean;
  /** multiplier on review (FSRS) XP (sage_2) */
  reviewXpFactor: number;
  /** multiplier on lesson-moment XP (scout_2) */
  momentXpFactor: number;
  /** bonus XP when helping a teammate through the SOS beacon (healer_2) */
  sosXpBonus: number;
  /** the squad's streak survives one missed day (healer_3) */
  squadStreakWard: boolean;
  /** a 50/50 reveal once per lesson (scout_1) */
  lessonHalfHalf: boolean;
  /** +1 hint in a lesson (sage_1) */
  lessonHintBonus: number;
  /** one free potion per ISO week (healer_1) */
  weeklyPotion: boolean;
}

export const NO_RAID_PERKS: RaidPerks = {
  maxStaminaBonus: 0, bossDamageFactor: 1, comboDamageBonus: 0, startShield: false, startInsight: false,
  firstHint: false, reviewXpFactor: 1, momentXpFactor: 1, sosXpBonus: 0, squadStreakWard: false,
  lessonHalfHalf: false, lessonHintBonus: 0, weeklyPotion: false,
};

/** Derive the live effects of a skill tree. Every node in SKILL_NODES maps to a
 *  real consequence here — nothing in the tree is decorative. */
export function raidPerks(unlockedNodes: readonly string[]): RaidPerks {
  const has = (id: string) => unlockedNodes.includes(id);
  return {
    maxStaminaBonus: has("guardian_2") ? 1 : 0,
    // -15% damage, never below half: a perk softens the boss, it does not erase it
    bossDamageFactor: has("guardian_3") ? 0.85 : 1,
    comboDamageBonus: has("scout_3") ? 1 : 0,
    startShield: has("guardian_1"),
    startInsight: has("sage_3"),
    firstHint: has("sage_1"),
    reviewXpFactor: has("sage_2") ? 1.1 : 1,
    momentXpFactor: has("scout_2") ? 1.1 : 1,
    sosXpBonus: has("healer_2") ? SOS_HEALER_BONUS_XP : 0,
    squadStreakWard: has("healer_3"),
    lessonHalfHalf: has("scout_1"),
    lessonHintBonus: has("sage_1") ? 1 : 0,
    weeklyPotion: has("healer_1"),
  };
}

export interface HeroSkillTree {
  userId: string;
  region: string;
  roleId: CoopRoleId;
  unlockedNodes: SkillNodeId[];
  updatedAt: number;
}

/** 1 skill point at start + 1 per 100 XP earned. */
export const totalSkillPoints = (totalXp: number): number =>
  Math.max(1, Math.floor(Math.max(0, totalXp) / 100) + 1);

export const availableSkillPoints = (totalXp: number, unlockedNodes: readonly string[]): number =>
  Math.max(0, totalSkillPoints(totalXp) - unlockedNodes.length);

// ---- 2. Squad SOS Beacon ("Маяк отряда" — Structured Peer Assist, PLAN-C8 safe) ----

export type SosTopicCode = "stuck_concept" | "stuck_formula" | "stuck_gate" | "need_raid_buff";
export const SOS_TOPICS: readonly { code: SosTopicCode; labelKey: string; labelEn: string; labelRu: string }[] = [
  { code: "stuck_concept", labelKey: "classroom.sos.topic.stuck_concept", labelEn: "Stuck on core concept", labelRu: "Сложная концепция в уроке" },
  { code: "stuck_formula", labelKey: "classroom.sos.topic.stuck_formula", labelEn: "Tricky formula or rule", labelRu: "Непонятная формула или правило" },
  { code: "stuck_gate", labelKey: "classroom.sos.topic.stuck_gate", labelEn: "Need checkpoint strategy", labelRu: "Нужна подсказка к рубежу" },
  { code: "need_raid_buff", labelKey: "classroom.sos.topic.need_raid_buff", labelEn: "Need raid shield / buff", labelRu: "Нужен щит для рейда" },
] as const;

export const isSosTopic = (v: unknown): v is SosTopicCode =>
  typeof v === "string" && SOS_TOPICS.some((t) => t.code === v);

export type AssistCardCode = "card_step_by_step" | "card_key_formula" | "card_example_analogy" | "card_raid_shield";
export interface AssistCardDef {
  code: AssistCardCode;
  labelKey: string;
  noteKey: string;
  labelEn: string;
  labelRu: string;
  noteEn: string;
  itemKind: "insight" | "shield";
}

export const ASSIST_CARDS: readonly AssistCardDef[] = [
  {
    code: "card_step_by_step",
    labelKey: "classroom.sos.card.card_step_by_step",
    noteKey: "classroom.sos.card.card_step_by_step.note",
    labelEn: "Step-by-Step Breakdown",
    labelRu: "Разбор по шагам",
    noteEn: "Break the problem into two smaller steps and check the worked example.",
    itemKind: "insight",
  },
  {
    code: "card_key_formula",
    labelKey: "classroom.sos.card.card_key_formula",
    noteKey: "classroom.sos.card.card_key_formula.note",
    labelEn: "Key Rule & Formula Card",
    labelRu: "Карточка с ключевым правилом",
    noteEn: "Review the core rule in the lesson summary before picking your answer.",
    itemKind: "insight",
  },
  {
    code: "card_example_analogy",
    labelKey: "classroom.sos.card.card_example_analogy",
    noteKey: "classroom.sos.card.card_example_analogy.note",
    labelEn: "Visual Analogy Hint",
    labelRu: "Подсказка-аналогия на примере",
    noteEn: "Picture equal parts on a number line or shared slices to compare.",
    itemKind: "insight",
  },
  {
    code: "card_raid_shield",
    labelKey: "classroom.sos.card.card_raid_shield",
    noteKey: "classroom.sos.card.card_raid_shield.note",
    labelEn: "Guardian's Raid Shield",
    labelRu: "Щит Стража для рейда",
    noteEn: "A protective shield has been added to your raid pouch for the next boss turn!",
    itemKind: "shield",
  },
] as const;

export const assistCardByCode = (v: unknown): AssistCardDef | undefined =>
  typeof v === "string" ? ASSIST_CARDS.find((c) => c.code === v) : undefined;

export const SOS_ASSIST_XP = 20;
export const SOS_HEALER_BONUS_XP = 15;

export interface SquadSosBeacon {
  id: string;
  region: string;
  schoolId: string;
  classId: string;
  teamId: string | null;
  requesterId: string;
  courseId: string;
  lessonId: string | null;
  topic: SosTopicCode;
  status: "open" | "assisted";
  helperId: string | null;
  assistCardCode: AssistCardCode | null;
  assistNote: string | null;
  createdAt: number;
  assistedAt: number | null;
}

// ---- 3. Class Community Goals ("Общая цель класса") ----

export interface ClassCommunityGoal {
  id: string;
  region: string;
  schoolId: string;
  classId: string;
  title: string;
  targetXp: number;
  currentXp: number;
  rewardTitle: string;
  contributions: Record<string, number>;
  status: "active" | "completed";
  createdAt: number;
}

// ---- 4. Store & Domain Operations ----

export interface CoopSocialStore {
  getSkillTree(userId: string, defaultRegion?: string): HeroSkillTree;
  putSkillTree(tree: HeroSkillTree): void;
  putBeacon(beacon: SquadSosBeacon): void;
  beaconById(id: string): SquadSosBeacon | undefined;
  beaconsOfClass(classId: string): SquadSosBeacon[];
  putGoal(goal: ClassCommunityGoal): void;
  goalById(id: string): ClassCommunityGoal | undefined;
  goalsOfClass(classId: string): ClassCommunityGoal[];
  activeGoalOfClass(classId: string): ClassCommunityGoal | undefined;
}

export const memCoopSocialStore = (): CoopSocialStore => {
  const trees = new Map<string, HeroSkillTree>();
  const beacons = new Map<string, SquadSosBeacon>();
  const goals = new Map<string, ClassCommunityGoal>();

  return {
    getSkillTree(userId: string, defaultRegion = "in"): HeroSkillTree {
      const existing = trees.get(userId);
      if (existing) return existing;
      return {
        userId,
        region: defaultRegion,
        roleId: "sage",
        unlockedNodes: [],
        updatedAt: Date.now(),
      };
    },
    putSkillTree(tree: HeroSkillTree): void {
      trees.set(tree.userId, {
        ...tree,
        unlockedNodes: [...tree.unlockedNodes],
        updatedAt: tree.updatedAt || Date.now(),
      });
    },
    putBeacon(beacon: SquadSosBeacon): void {
      beacons.set(beacon.id, { ...beacon });
    },
    beaconById(id: string): SquadSosBeacon | undefined {
      return beacons.get(id);
    },
    beaconsOfClass(classId: string): SquadSosBeacon[] {
      return [...beacons.values()]
        .filter((b) => b.classId === classId)
        .sort((a, b) => b.createdAt - a.createdAt);
    },
    putGoal(goal: ClassCommunityGoal): void {
      goals.set(goal.id, {
        ...goal,
        contributions: { ...goal.contributions },
      });
    },
    goalById(id: string): ClassCommunityGoal | undefined {
      return goals.get(id);
    },
    goalsOfClass(classId: string): ClassCommunityGoal[] {
      return [...goals.values()]
        .filter((g) => g.classId === classId)
        .sort((a, b) => b.createdAt - a.createdAt);
    },
    activeGoalOfClass(classId: string): ClassCommunityGoal | undefined {
      const list = [...goals.values()]
        .filter((g) => g.classId === classId)
        .sort((a, b) => b.createdAt - a.createdAt);
      return list.find((g) => g.status === "active") ?? list[0];
    },
  };
};

export function switchHeroRole(
  coop: CoopSocialStore,
  userId: string,
  region: string,
  roleId: unknown,
): { tree: HeroSkillTree } | { error: string; code: number } {
  if (!isCoopRole(roleId)) return { error: "BAD_ROLE", code: 400 };
  const cur = coop.getSkillTree(userId, region);
  const next: HeroSkillTree = {
    ...cur,
    region: cur.region || region,
    roleId,
    updatedAt: Date.now(),
  };
  coop.putSkillTree(next);
  return { tree: next };
}

export function unlockSkillNode(
  coop: CoopSocialStore,
  userId: string,
  region: string,
  nodeId: unknown,
  totalXp: number,
): { tree: HeroSkillTree; node: SkillNodeDef } | { error: string; code: number } {
  const node = skillNodeById(nodeId);
  if (!node) return { error: "BAD_NODE", code: 400 };
  const cur = coop.getSkillTree(userId, region);
  if (cur.unlockedNodes.includes(node.id)) return { error: "ALREADY_UNLOCKED", code: 409 };
  if (node.prerequisite && !cur.unlockedNodes.includes(node.prerequisite)) {
    return { error: "PREREQUISITE_LOCKED", code: 400 };
  }
  const avail = availableSkillPoints(totalXp, cur.unlockedNodes);
  if (avail < 1) return { error: "NO_SKILL_POINTS", code: 400 };
  const next: HeroSkillTree = {
    ...cur,
    region: cur.region || region,
    unlockedNodes: [...cur.unlockedNodes, node.id],
    updatedAt: Date.now(),
  };
  coop.putSkillTree(next);
  return { tree: next, node };
}

export function ensureClassCommunityGoal(
  coop: CoopSocialStore,
  meta: { region: string; schoolId: string; classId: string; title?: string; targetXp?: number; rewardTitle?: string },
): ClassCommunityGoal {
  const existing = coop.activeGoalOfClass(meta.classId);
  if (existing) return existing;
  const created: ClassCommunityGoal = {
    id: uuid(),
    region: meta.region,
    schoolId: meta.schoolId,
    classId: meta.classId,
    title: meta.title ?? "Экспедиция в Цитадель знаний",
    targetXp: meta.targetXp ?? 2500,
    currentXp: 0,
    rewardTitle: meta.rewardTitle ?? "Знамя класса и +1 свиток озарения в рейд",
    contributions: {},
    status: "active",
    createdAt: Date.now(),
  };
  coop.putGoal(created);
  return created;
}

export function contributeClassGoal(
  coop: CoopSocialStore,
  meta: { region: string; schoolId: string; classId: string },
  squadKey: string,
  deltaXp: number,
): ClassCommunityGoal {
  const goal = ensureClassCommunityGoal(coop, meta);
  const add = Math.max(0, Math.floor(deltaXp));
  if (add === 0) return goal;
  const key = squadKey.trim() || "Отряд класса";
  const nextXp = goal.currentXp + add;
  const updated: ClassCommunityGoal = {
    ...goal,
    currentXp: nextXp,
    contributions: {
      ...goal.contributions,
      [key]: (goal.contributions[key] ?? 0) + add,
    },
    status: nextXp >= goal.targetXp ? "completed" : goal.status,
  };
  coop.putGoal(updated);
  return updated;
}
