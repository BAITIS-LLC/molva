/**
 * Launch Package 1: Smart 5-Pillar Navigation, Progressive Onboarding & Unified Cross-Module Wallet/Loop.
 *
 * Bridges:
 * - Alchemy Mnemonics two-currency wallet (`coins` + `reputation`)
 * - Partner Missions & Peer Review / Knowledge Relay / Squad Help reputation
 * - Dual Pets & Mistake Store (`petGate.blockingExpeditions` when unresolved mistakes >= 5)
 * - Ed25519 cryptographic knowledge cards (`rpg.ts`) & Personal Studio Room exhibits
 * - 4-step progressive onboarding checklist (`unlockedTier` 1..4)
 */

import { uuid } from "./auth";
import type { AlchemyMnemonicsStore } from "./alchemy-mnemonics";
import type { DualPetsAndSeasonStore, MasteryPetStage, MistakePetStage } from "./alchemy-crypto-pets";
import type { MistakeStore, MistakeEntry } from "./mistakes";
import type { PartnerMissionsEconomyStore, StudioExhibitItem, PeerReviewEntry } from "./partner-missions";
import {
  activateCard,
  buildVerifiableCardCredential,
  unitCardDrop,
  type CollectionStore,
  type UnitCard,
} from "./rpg";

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

export interface OnboardingStepSpec {
  id: OnboardingStepId;
  order: 1 | 2 | 3 | 4;
  titleRu: string;
  descriptionRu: string;
  targetHref: string;
  pillarId: "path" | "deck_pets" | "studio" | "guild_missions";
  rewardCoins: number;
  rewardReputation: number;
}

export const ONBOARDING_STEPS_CATALOG: OnboardingStepSpec[] = [
  {
    id: "first_lesson_card",
    order: 1,
    titleRu: "Шаг 1: первый урок и подписанная карточка",
    descriptionRu: "Пройдите первый урок и добавьте в колоду подписанную карточку знаний.",
    targetHref: "#/dashboard",
    pillarId: "path",
    rewardCoins: 25,
    rewardReputation: 5,
  },
  {
    id: "alchemy_or_pet",
    order: 2,
    titleRu: "Шаг 2: алхимия памяти и питомцы",
    descriptionRu: "Создайте заклинание памяти или проверьте бонус питомца.",
    targetHref: "#/alchemy-pets",
    pillarId: "deck_pets",
    rewardCoins: 25,
    rewardReputation: 10,
  },
  {
    id: "creative_sandbox",
    order: 3,
    titleRu: "Шаг 3: работа в Цехе",
    descriptionRu: "Сделайте работу по брифу в Цехе и покажите её классу.",
    targetHref: "#/studio",
    pillarId: "studio",
    rewardCoins: 30,
    rewardReputation: 15,
  },
  {
    id: "partner_mission_guardian",
    order: 4,
    titleRu: "Шаг 4: гильдия, разбор работ и страж",
    descriptionRu: "Помогите однокурснику с разбором работы или сразитесь со стражем командной миссии.",
    targetHref: "#/partner-missions",
    pillarId: "guild_missions",
    rewardCoins: 40,
    rewardReputation: 20,
  },
];

export interface UnifiedWalletView {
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
}

export interface UnifiedPetGateView {
  unresolvedMistakes: number;
  bossThreshold: number;
  mistakePetStage: MistakePetStage;
  blockingExpeditions: boolean;
  masteryPetStage: MasteryPetStage;
  masteryBuffActive: boolean;
  masteryBuffRu: string;
  gateAlertRu: string;
}

export interface OnboardingStepView extends OnboardingStepSpec {
  completed: boolean;
  unlocked: boolean;
}

export interface UnifiedOnboardingView {
  completedSteps: OnboardingStepId[];
  unlockedTier: 1 | 2 | 3 | 4;
  allCompleted: boolean;
  progressPct: number;
  steps: OnboardingStepView[];
}

export interface CrossLoopSyncEventRecord {
  id: string;
  userId: string;
  eventKind: CrossLoopEventKind;
  coinsDelta: number;
  reputationDelta: number;
  summaryRu: string;
  artifactId: string | null;
  createdAt: number;
}

export interface UnifiedHudResponse {
  userId: string;
  wallet: UnifiedWalletView;
  petGate: UnifiedPetGateView;
  onboarding: UnifiedOnboardingView;
  recentEvents: CrossLoopSyncEventRecord[];
}

export interface UnifiedLoopDeps {
  alchemyMnemonics: AlchemyMnemonicsStore;
  dualPetsAndSeason: DualPetsAndSeasonStore;
  mistakes: MistakeStore;
  partnerMissions: PartnerMissionsEconomyStore;
  collection: CollectionStore;
}

export interface SyncCrossLoopEventInput {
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
}

export interface SyncCrossLoopEventResult {
  event: CrossLoopSyncEventRecord;
  droppedCard?: UnitCard;
  cardVerification?: ReturnType<typeof buildVerifiableCardCredential> & { verified: boolean };
  recordedMistake?: MistakeEntry;
  studioExhibit?: StudioExhibitItem;
  peerReview?: PeerReviewEntry;
  hud: UnifiedHudResponse;
}

export interface UnifiedLoopStore {
  getUnifiedHud(userId: string, deps: UnifiedLoopDeps): UnifiedHudResponse;
  completeOnboardingStep(
    userId: string,
    stepId: OnboardingStepId,
    deps: UnifiedLoopDeps,
  ): {
    stepCompleted: OnboardingStepId;
    alreadyCompleted: boolean;
    onboarding: UnifiedOnboardingView;
    wallet: UnifiedWalletView;
    hud: UnifiedHudResponse;
  };
  syncCrossLoopEvent(
    userId: string,
    input: SyncCrossLoopEventInput,
    deps: UnifiedLoopDeps,
  ): SyncCrossLoopEventResult;
}

const STATIC_SEED_CONTRIB_IDS = new Set(["contrib-1", "contrib-2", "contrib-3"]);

export function memUnifiedLoopStore(): UnifiedLoopStore {
  const completedStepsByUser = new Map<string, Set<OnboardingStepId>>();
  const syncedLedgerIdsByUser = new Map<string, Set<string>>();
  const breakdownByUser = new Map<
    string,
    { peerReview: number; knowledgeRelay: number; squadHelp: number }
  >();
  const eventsByUser = new Map<string, CrossLoopSyncEventRecord[]>();

  function ensureUserSets(userId: string) {
    const uid = userId || "demo-student";
    let steps = completedStepsByUser.get(uid);
    if (!steps) {
      steps = new Set<OnboardingStepId>();
      completedStepsByUser.set(uid, steps);
    }
    let ledger = syncedLedgerIdsByUser.get(uid);
    if (!ledger) {
      ledger = new Set<string>();
      syncedLedgerIdsByUser.set(uid, ledger);
    }
    let breakdown = breakdownByUser.get(uid);
    if (!breakdown) {
      breakdown = { peerReview: 0, knowledgeRelay: 0, squadHelp: 0 };
      breakdownByUser.set(uid, breakdown);
    }
    let events = eventsByUser.get(uid);
    if (!events) {
      events = [];
      eventsByUser.set(uid, events);
    }
    return { uid, steps, ledger, breakdown, events };
  }

  function reconcileCrossModuleWallet(userId: string, deps: UnifiedLoopDeps): UnifiedWalletView {
    const { uid, ledger, breakdown } = ensureUserSets(userId);

    // 1. Reconcile Peer Reviews authored by this student
    for (const pr of deps.partnerMissions.listPeerReviews()) {
      const key = `pr:${pr.id}`;
      if (pr.reviewerUserId === uid && !ledger.has(key)) {
        ledger.add(key);
        const delta = Math.max(1, pr.reputationAwarded || 15);
        breakdown.peerReview += delta;
        deps.alchemyMnemonics.earnReputation(uid, "peer_review", delta);
      }
    }

    // 2. Reconcile verified Knowledge Relays (Senior +45, Junior +30)
    for (const relay of deps.partnerMissions.listRelays()) {
      if (!relay.dualBonusAwarded || !relay.bonusSummary) continue;
      if (relay.seniorUserId === uid) {
        const key = `relay:senior:${relay.id}`;
        if (!ledger.has(key)) {
          ledger.add(key);
          const delta = Math.max(1, relay.bonusSummary.seniorReputationDelta || 45);
          breakdown.knowledgeRelay += delta;
          deps.alchemyMnemonics.earnReputation(uid, "knowledge_relay", delta);
        }
      }
      if (relay.juniorUserId === uid) {
        const key = `relay:junior:${relay.id}`;
        if (!ledger.has(key)) {
          ledger.add(key);
          const delta = Math.max(1, relay.bonusSummary.juniorReputationDelta || 30);
          breakdown.knowledgeRelay += delta;
          deps.alchemyMnemonics.earnReputation(uid, "knowledge_relay", delta);
        }
      }
    }

    // 3. Reconcile Squad Contributions
    for (const sq of deps.partnerMissions.listSquads()) {
      for (const c of sq.contributions) {
        if (STATIC_SEED_CONTRIB_IDS.has(c.id)) continue;
        const key = `squad:${c.id}`;
        if (c.memberUserId === uid && !ledger.has(key)) {
          ledger.add(key);
          const delta = 12;
          breakdown.squadHelp += delta;
          deps.alchemyMnemonics.earnReputation(uid, "squad_help", delta);
        }
      }
    }

    const w = deps.alchemyMnemonics.getWallet(uid);
    const nonAlchemyTotal = breakdown.peerReview + breakdown.knowledgeRelay + breakdown.squadHelp;
    const alchemyPortion = Math.max(0, w.reputation - nonAlchemyTotal);

    return {
      coins: w.coins,
      reputation: w.reputation,
      maxActiveSlots: w.maxActiveSlots,
      manaCurrent: w.manaCurrent,
      manaMax: w.manaMax,
      shopkeeperTitleRu: w.shopkeeperTitleRu,
      reputationBreakdown: {
        alchemy: alchemyPortion,
        peerReview: breakdown.peerReview,
        knowledgeRelay: breakdown.knowledgeRelay,
        squadHelp: breakdown.squadHelp,
      },
    };
  }

  function buildOnboardingView(steps: Set<OnboardingStepId>): UnifiedOnboardingView {
    const completedSteps = ONBOARDING_STEPS_CATALOG.filter((s) => steps.has(s.id)).map((s) => s.id);
    const unlockedTier = Math.min(4, completedSteps.length + 1) as 1 | 2 | 3 | 4;
    const stepViews: OnboardingStepView[] = ONBOARDING_STEPS_CATALOG.map((spec) => ({
      ...spec,
      completed: steps.has(spec.id),
      unlocked: spec.order <= unlockedTier || steps.has(spec.id),
    }));
    return {
      completedSteps,
      unlockedTier,
      allCompleted: completedSteps.length === ONBOARDING_STEPS_CATALOG.length,
      progressPct: Math.round((completedSteps.length / ONBOARDING_STEPS_CATALOG.length) * 100),
      steps: stepViews,
    };
  }

  const store: UnifiedLoopStore = {
    getUnifiedHud(userId, deps) {
      const { uid, steps, events } = ensureUserSets(userId);
      const wallet = reconcileCrossModuleWallet(uid, deps);
      const dual = deps.dualPetsAndSeason.getDualPets(uid, deps.mistakes);
      const petGate: UnifiedPetGateView = {
        unresolvedMistakes: dual.mistakePet.unresolvedCount,
        bossThreshold: dual.mistakePet.bossThreshold,
        mistakePetStage: dual.mistakePet.stage,
        blockingExpeditions: dual.mistakePet.blockingExpeditions,
        masteryPetStage: dual.masteryPet.stage,
        masteryBuffActive: !dual.masteryPet.weakened,
        masteryBuffRu: dual.masteryPet.combatBuffRu,
        gateAlertRu: dual.mistakePet.statusBannerRu,
      };
      return {
        userId: uid,
        wallet,
        petGate,
        onboarding: buildOnboardingView(steps),
        recentEvents: events.slice(0, 12),
      };
    },

    completeOnboardingStep(userId, stepId, deps) {
      const { uid, steps } = ensureUserSets(userId);
      const spec = ONBOARDING_STEPS_CATALOG.find((s) => s.id === stepId) ?? ONBOARDING_STEPS_CATALOG[0]!;
      const alreadyCompleted = steps.has(spec.id);
      if (!alreadyCompleted) {
        steps.add(spec.id);
        deps.alchemyMnemonics.addCoins(uid, spec.rewardCoins);
        deps.alchemyMnemonics.earnReputation(uid, "mnemonic_royalty", spec.rewardReputation);
      }
      const hud = store.getUnifiedHud(uid, deps);
      return {
        stepCompleted: spec.id,
        alreadyCompleted,
        onboarding: hud.onboarding,
        wallet: hud.wallet,
        hud,
      };
    },

    syncCrossLoopEvent(userId, input, deps) {
      const { uid, steps, events } = ensureUserSets(userId);
      const now = Date.now();
      const courseId = (input.courseId || "course-math-5").trim();
      const unitId = (input.unitId || "les-1").trim();
      const title = (input.title || "Узел Мастерства").trim();

      // Rewards are decided here, never by the client: a forged request must not
      // be able to mint coins or reputation.
      const LESSON_COINS = 35, LESSON_REPUTATION = 5;
      const EXHIBIT_COINS = 30, EXHIBIT_REPUTATION = 15, REVIEW_COINS = 20;
      let peerReputationOrZero = 0;
      let summaryRu = "";
      let artifactId: string | null = null;
      let droppedCard: UnitCard | undefined;
      let cardVerification: (ReturnType<typeof buildVerifiableCardCredential> & { verified: boolean }) | undefined;
      let recordedMistake: MistakeEntry | undefined;
      let studioExhibit: StudioExhibitItem | undefined;
      let peerReview: PeerReviewEntry | undefined;

      if (input.eventKind === "lesson_completed") {
        deps.alchemyMnemonics.addCoins(uid, LESSON_COINS);
        if (LESSON_REPUTATION > 0) {
          deps.alchemyMnemonics.earnReputation(uid, "mnemonic_royalty", LESSON_REPUTATION);
        }
        const rawCard = unitCardDrop(uid, courseId, unitId, { id: unitId, title }, now);
        const leveled = activateCard(rawCard, true, now);
        deps.collection.replace(uid, leveled);
        droppedCard = leveled;
        const vc = buildVerifiableCardCredential(leveled);
        cardVerification = { ...vc, verified: vc.valid };
        artifactId = leveled.id;
        deps.dualPetsAndSeason.recordMasteryGain(uid, 40, deps.mistakes);
        steps.add("first_lesson_card");
        summaryRu = `Урок «${title}» пройден: +${LESSON_COINS} монет и подписана Ed25519 карта знаний (${leveled.id}).`;
      } else if (input.eventKind === "mistake_recorded") {
        const prompt = (input.prompt || `Ловушка в теме «${title}»`).trim();
        const options =
          Array.isArray(input.options) && input.options.length >= 2
            ? input.options
            : ["Вариант А (верный)", "Вариант Б (ловушка)", "Вариант В", "Вариант Г"];
        recordedMistake = deps.mistakes.recordMistake({
          userId: uid,
          courseId,
          lessonId: unitId,
          source: "quiz",
          prompt,
          options,
          chosenIndex: typeof input.chosenIndex === "number" ? input.chosenIndex : 1,
          correctIndex: typeof input.correctIndex === "number" ? input.correctIndex : 0,
        });
        artifactId = recordedMistake.id;
        const dual = deps.dualPetsAndSeason.getDualPets(uid, deps.mistakes);
        summaryRu = dual.mistakePet.blockingExpeditions
          ? `Зафиксирована ошибка (${dual.mistakePet.unresolvedCount}/${dual.mistakePet.bossThreshold}): Босс Ошибок перегородил путь в вылазки!`
          : `Зафиксирована ошибка (${dual.mistakePet.unresolvedCount}/${dual.mistakePet.bossThreshold}) в Кузнице Ошибок.`;
      } else if (input.eventKind === "sandbox_artifact_saved") {
        deps.alchemyMnemonics.addCoins(uid, EXHIBIT_COINS);
        deps.alchemyMnemonics.earnReputation(uid, "mnemonic_royalty", EXHIBIT_REPUTATION);
        const placed = deps.partnerMissions.placeStudioExhibit({
          userId: uid,
          slot: input.slot ?? "main_desk",
          title,
          projectType: input.projectType ?? "code_app",
          artifactUri: input.artifactUri || `https://example.com/artifacts/${encodeURIComponent(uid)}/${now}`,
        });
        studioExhibit = placed.exhibit;
        artifactId = placed.exhibit.id;
        steps.add("creative_sandbox");
        summaryRu = `Артефакт «${title}» сохранён в Личную Студию (${placed.exhibit.verifiedSignature}) · +${EXHIBIT_COINS} монет, +${EXHIBIT_REPUTATION} репутации.`;
      } else if (input.eventKind === "peer_review_completed") {
        deps.alchemyMnemonics.addCoins(uid, REVIEW_COINS);
        const prOut = deps.partnerMissions.submitPeerReview({
          reviewerUserId: uid,
          authorUserId: "stu-tunde-lagos",
          projectTitle: title,
          rubricScores: { architecture: 5, uxClarity: 5, originality: 5, documentation: 5 },
          feedbackText:
            input.feedbackText ||
            "Подробный конструктивный разбор архитектуры, UX-ясности и воспроизводимости решения.",
        });
        peerReview = prOut.review;
        const peerReputation = prOut.review.reputationAwarded;
        peerReputationOrZero = peerReputation;
        artifactId = prOut.review.id;
        steps.add("partner_mission_guardian");
        summaryRu = `Peer Review для «${title}» завершён: +${peerReputation} Репутации Наставника и +${REVIEW_COINS} монет.`;
      }

      const hud = store.getUnifiedHud(uid, deps);
      const event: CrossLoopSyncEventRecord = {
        id: `loop-evt-${uuid().slice(0, 8)}`,
        userId: uid,
        eventKind: input.eventKind,
        coinsDelta:
          input.eventKind === "lesson_completed" ? LESSON_COINS
          : input.eventKind === "sandbox_artifact_saved" ? EXHIBIT_COINS
          : input.eventKind === "peer_review_completed" ? REVIEW_COINS : 0,
        reputationDelta:
          input.eventKind === "peer_review_completed" ? peerReputationOrZero
          : input.eventKind === "lesson_completed" ? LESSON_REPUTATION : 0,
        summaryRu,
        artifactId,
        createdAt: now,
      };
      events.unshift(event);

      return {
        event,
        ...(droppedCard ? { droppedCard } : {}),
        ...(cardVerification ? { cardVerification } : {}),
        ...(recordedMistake ? { recordedMistake } : {}),
        ...(studioExhibit ? { studioExhibit } : {}),
        ...(peerReview ? { peerReview } : {}),
        hud,
      };
    },
  };

  return store;
}
