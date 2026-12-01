import { describe, it, expect } from "vitest";
import {
  memPartnerMissionsStore,
  verifyPartnerVerificationBadge,
} from "../src/partner-missions";

describe("Partner Missions, Guilds, Relay & Economy Store", () => {
  it("enforces Guardian-Boss entrance gate & awards Ed25519 partner rewards on submission", () => {
    const store = memPartnerMissionsStore();
    const missions = store.listMissions();
    expect(missions.length).toBeGreaterThanOrEqual(3);

    const mission = missions.find((m) => m.id === "mission-startup-landing-lagos")!;
    expect(mission.guardianBoss.hintsDisabled).toBe(true);

    const lockedRes = store.fightEntranceGuardian({
      missionId: mission.id,
      userId: "stu-test-1",
      heroLevel: 1,
      answers: [1, 0, 1],
    });
    expect(lockedRes.passedGate).toBe(false);
    expect(lockedRes.attempt.status).toBe("locked");

    const passRes = store.fightEntranceGuardian({
      missionId: mission.id,
      userId: "stu-test-1",
      heroLevel: 5,
      answers: [1, 0, 1],
    });
    expect(passRes.passedGate).toBe(true);
    expect(passRes.guardianDefeated).toBe(true);
    expect(passRes.attempt.status).toBe("active_expedition");

    const submitted = store.submitPartnerMission({
      missionId: mission.id,
      userId: "stu-test-1",
      displayName: "Zuri Test",
      artifactUri: "https://github.com/zuri/afrowave-landing",
      processNotes: "Built CRP-optimized landing page + integer kobo calculator.",
      oralDefenseText: "Explained integer math for FX and progressive disclosure.",
    });
    expect(submitted.attempt.status).toBe("completed");
    expect(submitted.ed25519Verified).toBe(true);
    expect(submitted.attempt.ed25519Badge).not.toBeNull();
    expect(verifyPartnerVerificationBadge(submitted.attempt.ed25519Badge!)).toBe(true);
    expect(submitted.attempt.rewardsGranted).toContain("discount_code:VOLNA-PRO-80");
    expect(submitted.profile.completedRealProjectsCount).toBeGreaterThanOrEqual(1);
  });

  it("manages Multiclass RPG identity, visual evolution from real projects, and 2D Studio Room exhibits", () => {
    const store = memPartnerMissionsStore();
    const updated = store.updateMulticlass({
      userId: "stu-studio-1",
      displayName: "Ayo Creator",
      primaryClass: "code_mage",
      secondaryClass: "sound_alchemist",
      addClassXp: { code_mage: 5000 },
      completedRealProjectsDelta: 0,
      studioRoomTheme: "afrofuturist_atelier",
    });
    expect(updated.visualEvolutionRank).toBe(1);

    const evolved = store.updateMulticlass({
      userId: "stu-studio-1",
      primaryClass: "code_mage",
      completedRealProjectsDelta: 3,
    });
    expect(evolved.visualEvolutionRank).toBe(3);

    const placed = store.placeStudioExhibit({
      userId: "stu-studio-1",
      slot: "main_desk",
      title: "AfroSynth WebAudio Engine",
      projectType: "code_app",
      artifactUri: "https://saitory.studio/ayo/afrosynth",
    });
    expect(placed.exhibit.verifiedSignature).toMatch(/^ed25519:/);
    expect(placed.exportBundle.schemaVersion).toBe("studio.portfolio.v1");
  });

  it("runs the 5-stage Knowledge Relay and awards dual bonuses to Senior and Junior", () => {
    const store = memPartnerMissionsStore();
    const advanced = store.advanceKnowledgeRelay({
      topicId: "offline-sync-crdt",
      topicTitle: "Офлайн-синхронизация журналов",
      seniorUserId: "stu-amara-lagos",
      juniorUserId: "stu-tunde-lagos",
      targetStage: "passed_on",
      explanationTip: "Используй append-only лог с UUID операций.",
      miniTaskPrompt: "Напиши функцию дедупликации событий по idempotency key.",
    });
    expect(advanced.stage).toBe("passed_on");
    expect(advanced.stageOrder).toBe(4);

    const verified = store.verifyJuniorKnowledgeRelay({
      relayId: advanced.id,
      juniorUserId: "stu-tunde-lagos",
      juniorSolution: "Implemented Set-based idempotency key deduplication before ledger commit.",
      seniorReviewNote: "Чистая реализация идемпотентности!",
    });
    expect(verified.relay.stage).toBe("verified_junior");
    expect(verified.relay.stageOrder).toBe(5);
    expect(verified.relay.dualBonusAwarded).toBe(true);
    expect(verified.seniorProfile.classesXp.mentor).toBeGreaterThan(100);
  });

  it("tracks cross-disciplinary squad contributions, overnight digest, escrow orders, and employer talent search", () => {
    const store = memPartnerMissionsStore();
    const squad = store.listSquads()[0]!;
    const contribRes = store.recordSquadContribution({
      squadId: squad.id,
      memberUserId: "stu-amara-lagos",
      memberName: "Алина Орлова",
      roleClass: "code_mage",
      timezone: "Moscow_UTC+3",
      kind: "code_commit",
      title: "PWA IndexedDB Sync Queue",
      artifactUri: "https://github.com/saitory/pwa-sync/commit/abc1234",
    });
    expect(contribRes.contribution.proofHash).toMatch(/^sha256:/);

    const digest = store.buildSquadOvernightDigest(squad.id);
    expect(digest.totalVerifiedContributions).toBeGreaterThan(0);
    expect(digest.aiMorningSummaryRu).toContain(squad.name);

    const order = store.createFreelanceOrder({
      title: "Micro-cooperative Landing & Calculator",
      clientName: "Kwame Mensah",
      clientOrg: "Accra Solar Co-op",
      studentUserId: "stu-amara-lagos",
      studentName: "Алина Орлова",
      budgetUsd: 200,
      platformFeePct: 10,
      workToPayApplied: true,
    });
    expect(order.netPayoutUsd).toBe(180);
    store.fundFreelanceEscrow(order.id);
    store.deliverFreelanceOrder(order.id, "https://accra-solar.demo", "Delivered PWA + calculator");
    const released = store.releaseFreelanceEscrow(order.id);
    expect(released.order.escrowStatus).toBe("released");

    const talent = store.searchEmployerTalent({ roleClass: "code_mage", minReputation: 100 });
    expect(talent.candidates.length).toBeGreaterThan(0);
    const hire = store.createEmployerHireRequest({
      employerName: "Анна Носова",
      employerOrg: "PayStack Guild Partner",
      candidateUserId: talent.candidates[0]!.userId,
      roleOffered: "Junior Frontend Engineer",
      message: "Impressed by your verified Ed25519 artifacts!",
    });
    expect(hire.status).toBe("sent");
  });
});
