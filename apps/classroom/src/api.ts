/** Tiny API client for the Classroom server. Token lives in localStorage. */
import { IS_DEMO, apiUrl } from "./apiContext";

const KEY = IS_DEMO ? "molva_demo_token" : "saitory_token";
export const getToken = () => localStorage.getItem(KEY) ?? "";
export const setToken = (t: string) => (t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY));

export interface ApiError { error: string; message?: string }

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(apiUrl(path), {
    method,
    headers: {
      "content-type": "application/json",
      ...(getToken() ? { authorization: `Bearer ${getToken()}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const raw = (await r.json().catch(() => ({}))) as T & ApiError;
  // The MOLVA build is Russian-only. Keep API-provided course and demo content
  // in its authored language instead of applying the old English-site rewrite.
  const data = raw;
  if (!r.ok) throw new Error(data.message || data.error || `HTTP ${r.status}`);
  return data;
}
const ERROR_TEXT: Record<string, string> = {
  UNAUTHORIZED: "Войдите, чтобы открыть этот раздел.",
  FORBIDDEN: "Нет доступа.",
  NOT_FOUND: "Не найдено.",
  RATE_LIMITED: "Слишком много запросов. Попробуйте чуть позже.",
};
/** An API error in words for the screen. Code that branches on the error keeps using e.message. */
export function errorText(e: unknown): string {
  const m = (e as Error)?.message ?? "";
  if (ERROR_TEXT[m]) return ERROR_TEXT[m]!;
  if (/^HTTP \d+$/.test(m) || /^[A-Z_]+$/.test(m)) return "Не получилось. Попробуйте ещё раз.";
  return m;
}
/** Identical GETs in flight at the same time (the app shell and the page often ask for the
 *  same thing on mount) share one request; each caller gets its own copy of the data. */
const inflight = new Map<string, Promise<unknown>>();
export const get = <T>(path: string): Promise<T> => {
  const key = `${getToken()}|${path}`;
  let p = inflight.get(key) as Promise<T> | undefined;
  if (!p) {
    p = call<T>("GET", path).finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  }
  return p.then((v) => structuredClone(v));
};
export const post = <T>(path: string, body?: unknown) => call<T>("POST", path, body);
export const put = <T>(path: string, body?: unknown) => call<T>("PUT", path, body);
export const patch = <T>(path: string, body?: unknown) => call<T>("PATCH", path, body);
export const del = <T>(path: string) => call<T>("DELETE", path);

// ---- Training Camp (#/training), Skill Mastery Constellation (#/constellation) & Duels ----
export type CampDrillMode = "target_dummy" | "boss_rehearsal" | "top100_blitz" | "constellation_boost";
export type CampMechanicType = "matching" | "order" | "cloze" | "explorable" | "formula_blitz";
export type CombatStanceId = "boss_slayer" | "crit_precision" | "mana_surge" | "aegis_focus";
export type DuelType = "1v1" | "squad_clash";
export type ConstellationStarStatus = "mastered" | "fading_review_due" | "in_progress" | "locked";

export interface CombatStanceSpec {
  id: CombatStanceId;
  titleRu: string;
  badgeEmoji: string;
  bonusPct: number;
  effectRu: string;
  roleSynergy: string;
}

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
  damageValue: number;
}

// Answer keys are not part of these types: the server never sends them before an answer.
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
  winnerSide: "challenger" | "opponent" | "draw" | null;
  status: "open" | "completed";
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
  discipline?: { id: string; title: string };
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
  discipline?: { id: string; title: string };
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

export const getTrainingCampOverview = (studentId?: string, courseId = "course-math-5") =>
  get<TrainingCampOverview>(
    `/training-camp/overview?courseId=${encodeURIComponent(courseId)}${studentId ? `&studentId=${encodeURIComponent(studentId)}` : ""}`,
  );

export const getSkillConstellation = (studentId?: string, courseId = "course-math-5") =>
  get<SkillConstellationGraph>(
    `/training-camp/constellation?courseId=${encodeURIComponent(courseId)}${studentId ? `&studentId=${encodeURIComponent(studentId)}` : ""}`,
  );

export const getKnowledgeDuels = (studentId?: string, courseId?: string) =>
  get<{
    duels: KnowledgeDuel[];
    leaderboard: DuelLeaderboardRow[];
    studentId: string;
  }>(
    `/training-camp/duels?${courseId ? `courseId=${encodeURIComponent(courseId)}&` : ""}${studentId ? `studentId=${encodeURIComponent(studentId)}` : ""}`,
  );

export const createKnowledgeDuel = (payload: {
  courseId?: string;
  topicTitle: string;
  duelType: DuelType;
  challengerId?: string;
  challengerName?: string;
  challengerSquad?: string | null;
  opponentId?: string;
  opponentName?: string;
  opponentSquad?: string | null;
}) =>
  post<{
    duel: KnowledgeDuel;
    leaderboard: DuelLeaderboardRow[];
  }>("/training-camp/duels/create", payload);

// ---- Server-graded quiz sessions ----
// The browser never gets answer keys: it shows a question, sends the chosen option,
// and only then learns whether it was right. Scores are computed on the server.
export type QuizKind = "drill" | "boss_shadow" | "sprint" | "constellation_boost" | "constellation_test_out" | "duel" | "guardian" | "mistake_boss" | "internship_defense";
export type QuizQuestion = { id: string; prompt: string; options: string[] };
export type QuizRun = { sessionId: string; kind: QuizKind; ref: string; questions: QuizQuestion[]; total: number };
export type QuizOutcome = { correct: boolean; correctIndex: number; explanation: string | null; answered: number; total: number };
export type QuizStats = { total: number; answered: number; correct: number; scorePct: number; avgResponseSec: number; comboMax: number; tooFast: number; elapsedSec: number };
export const startQuiz = (kind: QuizKind, ref: string, courseId?: string) => post<QuizRun>("/quiz/start", { kind, ref, ...(courseId ? { courseId } : {}) });
export const answerQuiz = (run: { sessionId: string }, questionId: string, index: number) =>
  post<QuizOutcome>(`/quiz/${run.sessionId}/answer`, { questionId, index });
export const finishQuiz = <T>(run: { sessionId: string }, extra?: Record<string, unknown>) =>
  post<T & { stats: QuizStats }>(`/quiz/${run.sessionId}/finish`, extra ?? {});
export type DrillResult = { session: TrainingCampSession; stance: StudentCombatStance; top100Qualification: SponsorTierQualification; petXpAdded: number };
export type StarBoostResult = { boostedNode: ConstellationStarNode; graph: SkillConstellationGraph; session: TrainingCampSession };
export type DuelResult = { duel: KnowledgeDuel; playerScore: number; playerTimeSec: number; tokensEarned: number; leaderboard: DuelLeaderboardRow[] };
export type GuardianResult = { attempt: any; defeated: boolean; passedGate: boolean; gateError?: string; score: number; requiredScore: number; hintsDisabledEnforced: true; feedback: string; overview: PartnerMissionsOverview };
export type TestOutResult = {
  passed: boolean; scorePct: number; requiredScorePct: number;
  targetNode: { id: string; titleRu: string; status: string; masteryPct: number };
  masteredPrereqIds: string[]; unlockedNodeIds: string[]; xpAwarded: number; graph: SkillConstellationGraph; messageRu: string;
};
export const previewTestOut = (courseId: string, nodeId: string) =>
  get<TestOutResult & { quizQuestions: QuizQuestion[] }>(`/me/constellation/${encodeURIComponent(courseId)}/test-out?nodeId=${encodeURIComponent(nodeId)}`);

// ---- World Forge: Monster, Boss & Loot Editor + Platform Narrative Theme Engine (#/world-forge) ----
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

export type EntityRank = "minion_swarm" | "elite_guardian" | "chapter_boss" | "world_megaboss";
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
export type WeaknessQuestionKind = "quiz" | "matching" | "order" | "cloze" | "explorable";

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

export interface WorldForgeOverview {
  activeTheme: PlatformNarrativeTheme;
  themes: PlatformNarrativeTheme[];
  monsters: CustomMonsterBoss[];
  lootCatalog: CustomLootItem[];
  stats: {
    totalThemes: number;
    activeThemeId: NarrativeThemeId;
    totalMonsters: number;
    totalBosses: number;
    totalSwarmUnits: number;
    totalLootItems: number;
    mythicAndLegendaryCount: number;
  };
}

export interface DropSimulationResult {
  monsterId: string;
  monsterName: string;
  entityRank: EntityRank;
  spawnCount: number;
  swarmChanceBonusPct: number;
  killsSimulated: number;
  dropsByItem: {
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
  }[];
  rarityBreakdown: Record<LootRarity, number>;
  killLog: {
    killNumber: number;
    itemsDropped: {
      lootId: string;
      name: string;
      iconEmoji: string;
      rarity: LootRarity;
      qty: number;
    }[];
  }[];
  expectedValuePerEncounter: {
    avgItemsPerKill: number;
    avgStatPowerPerKill: number;
    firstKillGuaranteedCount: number;
  };
}

/** Just the active theme for the app shell (small, cached by the browser for 5 min). */
export const getWorldTheme = () => get<{ activeTheme: PlatformNarrativeTheme }>("/world-forge/theme");
export const getWorldForgeOverview = (courseId?: string) =>
  get<WorldForgeOverview>(
    `/world-forge/overview${courseId ? `?courseId=${encodeURIComponent(courseId)}` : ""}`,
  );

export const activateWorldForgeTheme = (payload: {
  themeId: NarrativeThemeId;
  title?: string;
  subtitle?: string;
  narratorTone?: string;
  palette?: Partial<ThemePalette>;
  lexicon?: Partial<ThemeLexicon>;
}) =>
  post<{
    ok: true;
    activeTheme: PlatformNarrativeTheme;
    themes: PlatformNarrativeTheme[];
    overview: WorldForgeOverview;
  }>("/world-forge/theme/activate", payload);

export const saveWorldForgeMonster = (payload: Partial<CustomMonsterBoss> & { name: string }) =>
  post<{
    ok: true;
    monster: CustomMonsterBoss;
    overview: WorldForgeOverview;
  }>("/world-forge/monsters/save", payload);

export const saveWorldForgeLoot = (payload: Partial<CustomLootItem> & { name: string }) =>
  post<{
    ok: true;
    lootItem: CustomLootItem;
    overview: WorldForgeOverview;
  }>("/world-forge/loot/save", payload);

export const simulateWorldForgeMonsterDrops = (
  monsterId: string,
  payload?: { kills?: number; seed?: string },
) =>
  post<DropSimulationResult>(
    `/world-forge/monsters/${encodeURIComponent(monsterId)}/simulate-drops`,
    payload ?? { kills: 10 },
  );

export const spawnWorldForgeMonsterRaid = (monsterId: string) =>
  post<{
    ok: true;
    raid: { id: string; title: string; bossName: string };
    raidUrl: string;
    monster: CustomMonsterBoss;
  }>(`/world-forge/monsters/${encodeURIComponent(monsterId)}/spawn-raid`, {});

// ---- Package B: Partner Missions, Multiclass Studio Room, Knowledge Relay, Guilds/Squads & Micro-Freelance Economy (#/partner-missions) ----
export type HeroMulticlassId =
  | "code_mage"
  | "visual_architect"
  | "sound_alchemist"
  | "narrator"
  | "producer"
  | "mentor";

export interface PartnerMissionsOverview {
  missions: any[];
  attempts: any[];
  scholarshipPools: any[];
  profile: any;
  relays: any[];
  peerReviews: any[];
  guilds: any[];
  squads: any[];
  jams: any[];
  freelanceOrders: any[];
  hireRequests: any[];
  impactMetrics: any;
  multiclassCatalog: any[];
  visualEvolutionTiers: any[];
}

export const getPartnerMissionsOverview = () =>
  get<PartnerMissionsOverview>("/partner-missions/overview");

export const submitPartnerMission = (
  missionId: string,
  payload: {
    artifactUri: string;
    processNotes: string;
    oralDefenseText: string;
    applyWorkToPay?: boolean;
  },
) =>
  post<{
    attempt: any;
    profile: any;
    ed25519Badge: any;
    badgeVerified: boolean;
    scholarshipBonusUsd: number;
    overview: PartnerMissionsOverview;
  }>(`/me/partner-missions/${encodeURIComponent(missionId)}/submit`, payload);

export const claimSponsorScholarship = (poolId: string) =>
  post<{
    pool: any;
    grantUsd: number;
    subscriptionMonthsUnlocked: number;
    overview: PartnerMissionsOverview;
  }>(`/me/scholarships/${encodeURIComponent(poolId)}/claim`, {});

export const updateHeroMulticlass = (payload: {
  primaryClass: HeroMulticlassId;
  secondaryClass?: HeroMulticlassId | null;
  studioRoomTheme?: "cyber_loft" | "afrofuturist_atelier" | "emerald_conservatory" | "synthwave_soundlab";
  displayName?: string;
}) =>
  post<{ profile: any; overview: PartnerMissionsOverview }>("/me/multiclass/update", payload);

export const placeStudioRoomExhibit = (payload: {
  slot: "wall_frame" | "hologram_desk" | "audio_pedestal" | "trophy_shelf";
  title: string;
  kind: "code_app" | "visual_design" | "audio_soundtrack" | "narrative_world" | "product_case";
  artifactUri: string;
  previewSubtitle: string;
  verifiedByPartner?: string | null;
  ed25519BadgeHash?: string | null;
}) =>
  post<{ exhibit: any; profile: any; overview: PartnerMissionsOverview }>("/me/studio-room/place", payload);

export const exportStudioRoomPortfolio = () =>
  get<{
    exportedAt: string;
    shareCardUrl: string;
    githubReadmeMarkdown: string;
    behanceCaseStudyJson: Record<string, unknown>;
    standalonePortfolioBundle: Record<string, unknown>;
  }>("/me/studio-room/export");

export const advanceKnowledgeRelay = (payload: {
  relayId?: string;
  topicId?: string;
  topicTitle?: string;
  targetStage?: "received" | "mastered" | "reviewed" | "passed_on" | "verified_junior";
  explanationTip?: string;
  miniTaskPrompt?: string;
  juniorName?: string;
  juniorSolution?: string;
}) =>
  post<{ relay: any; overview: PartnerMissionsOverview }>("/me/knowledge-relay/advance", payload);

export const verifyKnowledgeRelayJunior = (
  relayId: string,
  payload: { juniorSolution?: string; seniorReviewNote: string },
) =>
  post<{
    relay: any;
    dualBonus: any;
    seniorProfile: any;
    overview: PartnerMissionsOverview;
  }>(`/me/knowledge-relay/${encodeURIComponent(relayId)}/verify`, payload);

export const submitStructuredPeerReview = (payload: {
  authorName: string;
  artifactTitle: string;
  rubricClarity: number;
  rubricCorrectness: number;
  rubricCreativity: number;
  strengthsNote: string;
  improvementSuggestion: string;
}) =>
  post<{ review: any; reviewerProfile: any; overview: PartnerMissionsOverview }>("/me/peer-reviews", payload);

export const joinRegionalGuild = (guildId: string) =>
  post<{ guild: any; overview: PartnerMissionsOverview }>(`/me/guilds/${encodeURIComponent(guildId)}/join`, {});

export const matchmakeCrossDisciplinarySquad = (payload: {
  preferredClass?: HeroMulticlassId;
  timezoneCity?: string;
  guildId?: string | null;
  missionId?: string | null;
  squadName?: string;
}) =>
  post<{ squad: any; overview: PartnerMissionsOverview }>("/me/squads/matchmake", payload);

export const logSquadContribution = (
  squadId: string,
  payload: {
    roleClass?: HeroMulticlassId;
    timezoneCity?: string;
    utcOffset?: string;
    actionSummary: string;
    artifactDeltaUri: string;
    impactWeight?: number;
  },
) =>
  post<{ squad: any; entry: any; overview: PartnerMissionsOverview }>(
    `/me/squads/${encodeURIComponent(squadId)}/contributions`,
    payload,
  );

export const getSquadOvernightDigest = (squadId: string) =>
  get<{
    squadId: string;
    squadName: string;
    generatedAt: string;
    headline: string;
    timezoneHandOffs: { fromCity: string; toCity: string; summary: string }[];
    memberShares: { userName: string; roleClass: HeroMulticlassId; sharePct: number; proofHash: string }[];
    nextRecommendedActions: string[];
  }>(`/me/squads/${encodeURIComponent(squadId)}/overnight-digest`);

export const submitSeasonalJamEntry = (
  jamId: string,
  payload: {
    squadId: string;
    squadName: string;
    projectTitle: string;
    artifactUri: string;
    classesUsed: HeroMulticlassId[];
  },
) =>
  post<{ jam: any; submission: any; overview: PartnerMissionsOverview }>(
    `/me/jams/${encodeURIComponent(jamId)}/submit`,
    payload,
  );

export const createFreelanceEscrowOrder = (payload: {
  title: string;
  clientName: string;
  clientOrg: string;
  budgetUsd: number;
  platformFeePct?: number;
  workToPayApplied?: boolean;
}) =>
  post<{ order: any; overview: PartnerMissionsOverview }>("/me/freelance/orders", payload);

export const fundFreelanceEscrowOrder = (orderId: string) =>
  post<{ order: any; overview: PartnerMissionsOverview }>(
    `/me/freelance/orders/${encodeURIComponent(orderId)}/fund-escrow`,
    {},
  );

export const deliverFreelanceEscrowOrder = (
  orderId: string,
  payload: { deliverableUri: string; deliveryNotes: string },
) =>
  post<{ order: any; overview: PartnerMissionsOverview }>(
    `/me/freelance/orders/${encodeURIComponent(orderId)}/deliver`,
    payload,
  );

export const releaseFreelanceEscrowOrder = (orderId: string) =>
  post<{ order: any; profile: any; overview: PartnerMissionsOverview }>(
    `/me/freelance/orders/${encodeURIComponent(orderId)}/release-escrow`,
    {},
  );

export const createEmployerHireRequest = (payload: {
  employerName: string;
  employerOrg: string;
  candidateUserId?: string;
  roleOffered: string;
  offerType: "paid_internship" | "junior_contract" | "bounty_fellowship";
  stipendUsdMonthly: number;
  recruiterFeeUsd?: number;
  message: string;
}) =>
  post<{ hireRequest: any; overview: PartnerMissionsOverview }>("/employer/hire-request", payload);

// ---- Package A: Ed25519 Verifiable Cards, Mnemonic Alchemy & Dual Pets / Seasons (#/alchemy-pets) ----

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

export interface AlchemyWallet {
  userId: string;
  coins: number;
  reputation: number;
  maxActiveSlots: number;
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
  expiresAt: number;
  decayed: boolean;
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
  avgRetentionLiftPct: number;
  royaltiesPaidReputation: number;
  createdAt: number;
}

export interface AlchemyStateResponse {
  wallet: AlchemyWallet;
  schools: CognitiveMagicSchoolInfo[];
  economySpec: {
    coins: { nameRu: string; earnedFromRu: string[]; spentOnRu: string[]; forbiddenSpendRu: string[] };
    reputation: { nameRu: string; earnedFromRu: string[]; spentOnRu: string[]; forbiddenSpendRu: string[] };
    ethicalPledgeRu: string;
  };
  spells: MnemonicSpell[];
  equippedSpells: MnemonicSpell[];
  marketListings: MarketMnemonicListing[];
  bossMottoRu: string;
}

export interface DualPetsSnapshot {
  userId: string;
  masteryPet: {
    nameRu: string;
    stage: "egg" | "baby" | "adult" | "legendary";
    xp: number;
    nextStageXp: number;
    xpMultiplierPct: number;
    bonusCardDraw: number;
    combatBuffRu: string;
    weakened: boolean;
    weakenedReasonRu: string | null;
    svg: string;
  };
  mistakePet: {
    nameRu: string;
    stage: "dormant" | "spark" | "imp" | "gremlin" | "gatekeeper_boss";
    unresolvedCount: number;
    bossThreshold: number;
    blockingExpeditions: boolean;
    bossTitleRu: string | null;
    bossHp: number;
    bossMaxHp: number;
    statusBannerRu: string;
    bossQuestions: {
      id: string;
      mistakeId: string;
      unitId: string;
      lessonId: string;
      prompt: string;
      options: string[];
    }[];
    svg: string;
  };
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

export interface SeasonHubResponse {
  season: {
    seasonId: string;
    titleRu: string;
    themeRu: string;
    durationWeeks: number;
    currentWeek: number;
    startsAt: number;
    endsAt: number;
    communityGoalTitleRu: string;
    communityTargetPoints: number;
    communityCurrentPoints: number;
    communityProgressPct: number;
    userSeasonXp: number;
    chapters: {
      chapterNumber: number;
      titleRu: string;
      subtitleRu: string;
      targetXp: number;
      completed: boolean;
    }[];
  };
  league: {
    tierId: "novice" | "apprentice" | "adept" | "master";
    tierNameRu: string;
    tierRangeLabelRu: string;
    fairnessRuleRu: string;
    userSkillLevel: number;
    userRank: number;
    peers: {
      userId: string;
      displayName: string;
      skillLevel: number;
      seasonXp: number;
      isCurrentUser?: boolean;
      rank: number;
    }[];
  };
  kindStreak: {
    userId: string;
    weeklyTargetDays: number;
    activeDaysThisWeek: string[];
    activeDaysCount: number;
    weeklyGoalMet: boolean;
    weeksCompletedStreak: number;
    connectivityShieldAvailable: number;
    connectivityShieldMax: number;
    connectivityShieldActiveToday: boolean;
    lastShieldReasonRu: string | null;
    kindMottoRu: string;
    commuteQuests: {
      id: string;
      titleRu: string;
      durationMinutes: number;
      modeLabelRu: string;
      xpReward: number;
      coinsReward: number;
      completedToday: boolean;
      offlineCapable: boolean;
    }[];
  };
}

export interface VerifiableCardResponse {
  valid: boolean;
  status: "VERIFIED_AUTHENTIC" | "TAMPERED_OR_INVALID";
  keyId: string;
  publicKeyFingerprint: string;
  publicKey: string;
  payload: {
    cardId: string;
    userId: string;
    courseId: string;
    unitId: string;
    title: string;
    rarity: string;
    activationLevel: number;
    mastery: number;
    evidenceHash: string;
    issuedAt: number;
  };
  antiForgeryProof: {
    algorithm: string;
    canonicalDigestSha256: string;
    evidenceHash: string;
    signatureHex: string;
    tamperDetected: boolean;
    noteRu: string;
  };
  verifiableCredential: Record<string, unknown>;
  card?: Record<string, unknown>;
}

export const getAlchemyState = () => get<AlchemyStateResponse>("/me/alchemy");
export const craftAlchemySpell = (payload: {
  unitId: string;
  unitTitle?: string;
  courseId?: string;
  school: MnemonicSchoolId;
  language?: MnemonicLanguage;
  title: string;
  mnemonicText: string;
  visualAnchor?: string;
  equipImmediately?: boolean;
}) => post<{ spell: MnemonicSpell; wallet: AlchemyWallet; state: AlchemyStateResponse }>("/me/alchemy/craft", payload);

export const equipAlchemySpell = (spellId: string, equip: boolean) =>
  post<{ spell: MnemonicSpell; state: AlchemyStateResponse }>(`/me/alchemy/spells/${encodeURIComponent(spellId)}/equip`, { equip });

export const rechargeAlchemySpell = (spellId: string, recallAnswerText?: string) =>
  post<{ spell: MnemonicSpell; stabilityDays: number; state: AlchemyStateResponse }>(
    `/me/alchemy/spells/${encodeURIComponent(spellId)}/recharge`,
    { recallAnswerText },
  );

export const campfireSleepAlchemy = () =>
  post<{ wallet: AlchemyWallet; refreshedSpellsCount: number; messageRu: string; state: AlchemyStateResponse }>(
    "/me/alchemy/campfire-sleep",
    {},
  );

export const upgradeAlchemySlots = () =>
  post<{ wallet: AlchemyWallet; previousSlots: number; newSlots: number; state: AlchemyStateResponse }>(
    "/me/alchemy/slots/upgrade",
    {},
  );

export const checkMnemonicContext = (contextKind: string) =>
  post<{ allowed: boolean; contextKind: string; mottoRu: string; reasonRu: string }>(
    "/me/alchemy/check-context",
    { contextKind },
  );

export const earnAlchemyReputation = (source: "peer_review" | "knowledge_relay" | "squad_help" | "mnemonic_royalty") =>
  post<{ wallet: AlchemyWallet; addedReputation: number; state: AlchemyStateResponse }>(
    "/me/alchemy/reputation/earn",
    { source },
  );

export const publishMarketMnemonic = (payload: {
  spellId: string;
  authorName?: string;
  priceReputation?: number;
  regionTag?: string;
}) =>
  post<{ listing: MarketMnemonicListing; wallet: AlchemyWallet; state: AlchemyStateResponse }>(
    "/me/alchemy/market/publish",
    payload,
  );

export const buyMarketMnemonic = (listingId: string) =>
  post<{
    listing: MarketMnemonicListing;
    acquiredSpell: MnemonicSpell;
    buyerWallet: AlchemyWallet;
    royaltyPaidToAuthor: number;
    state: AlchemyStateResponse;
  }>(`/me/alchemy/market/${encodeURIComponent(listingId)}/buy`, {});

export const recordMarketMnemonicOutcome = (
  listingId: string,
  payload: { baselineRecallPct?: number; postMnemonicRecallPct?: number; recalledCorrectly?: boolean },
) =>
  post<{
    listing: MarketMnemonicListing;
    measuredLiftPct: number;
    royaltyAwarded: number;
    state: AlchemyStateResponse;
  }>(`/me/alchemy/market/${encodeURIComponent(listingId)}/outcome`, payload);

export const getDualPets = () => get<DualPetsSnapshot>("/me/pets/dual");
export const seedMistakeBoss = (count = 5, courseId = "course-math-5") =>
  post<DualPetsSnapshot>("/me/pets/mistake-boss/seed", { count, courseId });
export const getSeasonHub = (skillLevel?: number) =>
  get<SeasonHubResponse>(`/me/season${skillLevel !== undefined ? `?skillLevel=${skillLevel}` : ""}`);
export const contributeSeason = (xpDelta = 50, skillLevel?: number) =>
  post<{ season: SeasonHubResponse["season"]; league: SeasonHubResponse["league"]; communityPointsAdded: number }>(
    "/me/season/contribute",
    { xpDelta, skillLevel },
  );
export const checkInKindStreak = (dayLabel = "Fri") =>
  post<{ kindStreak: SeasonHubResponse["kindStreak"]; xpAwarded: number; messageRu: string }>(
    "/me/season/kind-streak/checkin",
    { dayLabel },
  );
export const activateConnectivityShield = (reasonRu?: string) =>
  post<{ kindStreak: SeasonHubResponse["kindStreak"]; shieldUsed: boolean; messageRu: string }>(
    "/me/season/kind-streak/shield",
    { reasonRu },
  );
export const completeCommuteQuest = (questId: string) =>
  post<{
    quest: SeasonHubResponse["kindStreak"]["commuteQuests"][number];
    kindStreak: SeasonHubResponse["kindStreak"];
    xpAwarded: number;
    coinsAwarded: number;
  }>(`/me/season/commute-quest/${encodeURIComponent(questId)}/complete`, {});

export const verifyCardById = (cardId: string) =>
  get<VerifiableCardResponse>(`/verify/card/${encodeURIComponent(cardId)}`);
export const verifyCardPayload = (card: Record<string, unknown>) =>
  post<VerifiableCardResponse>("/verify/card", { card });
export const myCollection = () => get<{ cards: Array<{ id: string; title: string; rarity: string; activationLevel?: number; mastery: number }> }>("/me/collection");
export const mintDemoVerifiedCard = (payload?: { title?: string; unitId?: string; courseId?: string }) =>
  post<VerifiableCardResponse>("/verify/card/mint-demo", payload ?? {});
// ---- Launch Package 1: Unified Student HUD, Progressive Onboarding & Cross-Loop Sync ----
export type OnboardingStepId =
  | "first_lesson_card"
  | "alchemy_or_pet"
  | "creative_sandbox"
  | "partner_mission_guardian";

export type CrossLoopEventKind =
  | "lesson_completed"
  | "mistake_recorded"
  | "sandbox_artifact_saved"
  | "peer_review_completed";

export interface UnifiedHudStepView {
  id: OnboardingStepId;
  order: 1 | 2 | 3 | 4;
  titleRu: string;
  descriptionRu: string;
  targetHref: string;
  pillarId: "path" | "deck_pets" | "studio" | "guild_missions";
  rewardCoins: number;
  rewardReputation: number;
  completed: boolean;
  unlocked: boolean;
}

export interface UnifiedHudResponse {
  userId: string;
  wallet: {
    coins: number;
    reputation: number;
    maxActiveSlots: number;
    manaCurrent: number;
    manaMax: number;
    shopkeeperTitleRu: string;
    reputationBreakdown: {
      alchemy: number;
      peerReview: number;
      knowledgeRelay: number;
      squadHelp: number;
    };
  };
  petGate: {
    unresolvedMistakes: number;
    bossThreshold: number;
    mistakePetStage: "dormant" | "shadow_imp" | "gatekeeper_boss";
    blockingExpeditions: boolean;
    masteryPetStage: "egg" | "baby" | "adult" | "legendary";
    masteryBuffActive: boolean;
    masteryBuffRu: string;
    gateAlertRu: string;
  };
  onboarding: {
    completedSteps: OnboardingStepId[];
    unlockedTier: 1 | 2 | 3 | 4;
    allCompleted: boolean;
    progressPct: number;
    steps: UnifiedHudStepView[];
  };
  recentEvents: {
    id: string;
    userId: string;
    eventKind: CrossLoopEventKind;
    coinsDelta: number;
    reputationDelta: number;
    summaryRu: string;
    artifactId: string | null;
    createdAt: number;
  }[];
}

export const getUnifiedHud = () => get<UnifiedHudResponse>("/me/unified-hud");

export const completeOnboardingStep = (stepId: OnboardingStepId) =>
  post<{
    stepCompleted: OnboardingStepId;
    alreadyCompleted: boolean;
    onboarding: UnifiedHudResponse["onboarding"];
    wallet: UnifiedHudResponse["wallet"];
    hud: UnifiedHudResponse;
  }>("/me/onboarding/complete-step", { stepId });

export const syncUnifiedHudEvent = (payload: {
  eventKind: CrossLoopEventKind;
  courseId?: string;
  unitId?: string;
  title?: string;
  artifactUri?: string;
  slot?: "main_desk" | "wall_frame" | "holo_pedestal" | "sound_corner";
  projectType?: "code_app" | "visual_design" | "audio_track" | "interactive_story";
  prompt?: string;
  options?: string[];
  chosenIndex?: number;
  correctIndex?: number;
  feedbackText?: string;
  coinsDelta?: number;
  reputationDelta?: number;
}) =>
  post<{
    event: UnifiedHudResponse["recentEvents"][number];
    hud: UnifiedHudResponse;
  }>("/me/unified-hud/sync-event", payload);

/** Upload one file as the result of an internship task (raw body; progress via XHR). */
export function uploadInternshipFile<T>(enrollmentId: string, taskId: string, file: File, note: string, onProgress: (pct: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", apiUrl(`/me/internships/${encodeURIComponent(enrollmentId)}/tasks/${encodeURIComponent(taskId)}/upload`));
    if (getToken()) x.setRequestHeader("authorization", `Bearer ${getToken()}`);
    x.setRequestHeader("content-type", "application/octet-stream");
    x.setRequestHeader("x-filename", encodeURIComponent(file.name));
    if (note) x.setRequestHeader("x-note", encodeURIComponent(note));
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((100 * e.loaded) / e.total)); };
    x.onerror = () => reject(new Error("NETWORK"));
    x.onload = () => {
      let data: any = {}; try { data = JSON.parse(x.responseText); } catch { /* not json */ }
      if (x.status >= 200 && x.status < 300) resolve(data as T); else reject(new Error(data.error ?? `HTTP ${x.status}`));
    };
    x.send(file);
  });
}
/** Ask the server for a short-lived download link, then open it (the file is always an attachment). */
export async function openInternshipFile(submissionId: string): Promise<void> {
  const r = await call<{ url: string }>("GET", `/internship-files/${encodeURIComponent(submissionId)}/link`);
  const a = document.createElement("a");
  a.href = apiUrl(r.url); a.rel = "noopener noreferrer"; a.download = ""; document.body.appendChild(a); a.click(); a.remove();
}

// ---- Studio (#/studio) & Workbench (#/workbench): creative practice of the course's discipline ----
// These calls pass the payload through as is: it is the learners' own writing, which must
// come back exactly as written (line breaks and any script included).
export async function rawCall<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(apiUrl(path), {
    method,
    headers: { "content-type": "application/json", ...(getToken() ? { authorization: `Bearer ${getToken()}` } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = (await r.json().catch(() => ({}))) as T & { error?: string; hint?: string; flags?: string[]; lens?: string };
  if (!r.ok) throw Object.assign(new Error(data.error || `HTTP ${r.status}`), { code: data.error ?? "", hint: data.hint ?? "", flags: data.flags ?? [], lens: data.lens ?? "" });
  return data;
}
export interface StudioError extends Error { code: string; hint: string; flags: string[]; lens: string }

export interface DisciplineInfo { id: string; title: string; icon: string; tagline: string; skills: { id: string; title: string; summary: string }[]; lenses: CritiqueLens[] }
export interface CritiqueLens { id: string; label: string; ask: string }
export interface StudioBriefRef { id: string; kind: "warmup" | "jam" | "free" | "class"; title: string; prompt: string; constraint: string | null; twist: string | null }
export interface StudioWork {
  id: string; rootId: string; version: number; isLatest: boolean; title: string;
  author: { id: string; name: string }; mine: boolean; discipline: string; brief: StudioBriefRef;
  link: string | null; text: string | null; processNote: string; changeNote: string;
  askLens: string | null; askText: string;
  createdAt: number; spotlight: boolean; critiqueCount: number; critiquedByMe: boolean; canRevise: boolean; freeText: boolean;
  held?: boolean; hidden?: boolean; flags?: string[]; self?: Record<string, number> | null;
}
export interface StudioBrief extends StudioBriefRef { discipline: string; deliverable: string; minutes: number; period: string; lenses: CritiqueLens[]; mine: StudioWork | null; /** a teacher's brief: when it closes */ closesAt?: number }
export interface StudioMilestone { id: string; title: string; how: string; have: number; need: number; done: boolean }
export interface StudioHome {
  courseId: string | null; courseTitle: string | null; discipline: DisciplineInfo | null; role: "student" | "teacher";
  peerText: boolean; briefs: StudioBrief[]; sketchbookLeftToday: number;
  myWorks: StudioWork[]; critQueue: StudioWork[]; showcase: StudioWork[]; held: StudioWork[];
  stats: { works: number; revisions: number; critiquesGiven: number; critiquesReceived: number; helpfulMarks: number; makingDays: number };
  milestones: StudioMilestone[];
  xp: { work_shared: number; work_revised: number; critique_given: number; critique_helpful: number };
  levels: { level: number; label: string }[]; critiqueXpLeftToday: number;
}
export interface StudioCritique {
  id: string; kind: "peer" | "teacher"; reviewer: { id: string; name: string }; mine: boolean;
  lenses: Record<string, number>; strongest: string; focus: string; like: string; wish: string; whatIf: string;
  helpful: boolean; canMarkHelpful: boolean; createdAt: number;
}
export interface StudioWorkDetail {
  work: StudioWork; lenses: CritiqueLens[]; levels: { level: number; label: string }[]; critiques: StudioCritique[];
  summary?: { count: number; strongest: string | null; focus: string | null; lenses: { id: string; label: string; avg: number; self: number | null }[] };
  versions: { id: string; version: number; createdAt: number; changeNote: string }[];
}
export const getStudio = (courseId?: string) => rawCall<StudioHome>("GET", `/studio${courseId ? `?courseId=${encodeURIComponent(courseId)}` : ""}`);
export const getStudioWork = (id: string) => rawCall<StudioWorkDetail>("GET", `/studio/works/${id}`);
export const shareStudioWork = (body: Record<string, unknown>) => rawCall<{ work: StudioWork; xp: number; held: boolean }>("POST", "/studio/works", body);
export const critiqueStudioWork = (id: string, body: Record<string, unknown>) => rawCall<{ critique: StudioCritique; xp: number }>("POST", `/studio/works/${id}/critiques`, body);
export const markCritiqueHelpful = (id: string) => rawCall<{ critique: StudioCritique }>("POST", `/studio/critiques/${id}/helpful`, {});
export const moderateStudioWork = (id: string, action: "hide" | "spotlight" | "approve", body: Record<string, unknown> = {}) =>
  rawCall<{ work: StudioWork }>("POST", `/studio/works/${id}/${action}`, body);

export type InstrumentId = "colour-match" | "easing-match" | "light-match" | "pitch-ear";
export interface BenchControl { id: string; label: string; min: number; max: number; step: number; start: number; unit?: string; scale?: "log" }
export interface BenchInstrument {
  id: InstrumentId; title: string; trains: string; how: string; controls: BenchControl[]; forYourCourse: boolean;
  best: number | null; rounds: number; passes: number; history: number[];
}
export interface BenchHome { discipline: string | null; instruments: BenchInstrument[]; passScore: number; xpPerRound: number; paidRoundsLeftToday: number }
export interface BenchRound { roundId: string; instrument: InstrumentId; target: Record<string, number>; controls: BenchControl[] }
export interface BenchResult {
  score: number; passed: boolean; target: Record<string, number>; yours: Record<string, number>; personalBest: boolean; xp: number;
  best: number | null; rounds: number; passes: number; history: number[]; paidRoundsLeftToday: number;
}
export const getWorkbench = () => rawCall<BenchHome>("GET", "/workbench");
export const startBenchRound = (instrument: InstrumentId) => rawCall<BenchRound>("POST", "/workbench/rounds", { instrument });
export const attemptBenchRound = (roundId: string, values: Record<string, number>) => rawCall<BenchResult>("POST", `/workbench/rounds/${roundId}/attempt`, { values });

// ---- the teacher's side of the Studio ----
export interface OverviewWork { id: string; title: string; author: { id: string; name: string }; version: number; createdAt: number; critiques: number; briefKind: string; flags: string[] }
export interface StudioOverview {
  courseId: string; courseTitle: string; discipline: { id: string; title: string } | null;
  totals: { learners: number; works: number; critiques: number; revisions: number; sharedThisWeek: number };
  attention: { waiting: OverviewWork[]; held: OverviewWork[]; hidden: OverviewWork[]; quiet: { id: string; name: string; lastActiveAt: number | null }[] };
  learners: { id: string; name: string; works: number; revisions: number; critiquesGiven: number; critiquesReceived: number; waiting: number; skillsMastered: number; skillsDue: number; workbenchRounds: number; lastActiveAt: number | null; quiet: boolean }[];
  skills: { id: string; title: string; summary: string; mastered: number; due: number; started: number; notStarted: number; avgMastery: number }[];
  reteach: string | null;
  workbench: { id: string; title: string; trains: string; tried: number; medianBest: number | null }[];
  briefs: { id: string; title: string; prompt: string; constraint: string | null; twist: string | null; deliverable: string; createdAt: number; closesAt: number; open: boolean; shared: number; notYet: string[] }[];
}
export const createClassBrief = (body: { courseId: string; title: string; prompt: string; constraint?: string; twist?: string; deliverable?: string; days: number }) =>
  rawCall<{ brief: { id: string } }>("POST", "/studio/briefs", body);
export const closeClassBrief = (id: string) => rawCall<{ brief: { id: string } }>("POST", `/studio/briefs/${id}/close`, {});
export const getStudioOverview = (courseId: string) => rawCall<StudioOverview>("GET", `/courses/${courseId}/studio-overview`);
export const getDisciplines = () => rawCall<{ disciplines: DisciplineInfo[] }>("GET", "/disciplines");
export const setCourseDiscipline = (courseId: string, discipline: string | null) =>
  rawCall<{ discipline: string | null }>("PUT", `/courses/${courseId}/discipline`, { discipline });
