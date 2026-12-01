import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeStores, apiFor } from "../src/boot";
import { serverIdentity } from "../src/classerver";
import { playQuiz } from "./quiz-helper";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memStore } from "../src/store";
import { SLOT_UPGRADE_REPUTATION_COST } from "../src/alchemy-mnemonics";
import type { UnifiedHudResponse } from "../src/unified-loop";

describe("Launch Package 1 — Smart 5-Pillar Navigation, Progressive Onboarding & Unified Cross-Module Wallet/Loop", () => {
  let srv: Server;
  let baseUrl = "";
  const stores = makeStores();
  let studentToken = "";
  let studentId = "";

  beforeAll(async () => {
    const store = stores.store;
    const courses = stores.courses;
    const progress = stores.progress;
    void store; void courses; void progress;
    const api = apiFor(stores, {}, serverIdentity());
    srv = await new Promise<Server>((resolve) => {
      const s = api.listen(0, "127.0.0.1", () => resolve(s));
    });
    const addr = srv.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;

    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        region: "eu",
        email: "unified-hero@example.com",
        password: "HeroPass123!",
        displayName: "Единый Навигатор",
        birthYear: 2005,
        roles: [],
      }),
    });
    const regBody = (await regRes.json()) as { id?: string; user?: { id: string } };
    studentId = regBody.user?.id ?? regBody.id ?? "";

    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        region: "eu",
        email: "unified-hero@example.com",
        password: "HeroPass123!",
      }),
    });
    const loginBody = (await loginRes.json()) as { token: string };
    studentToken = loginBody.token;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  });

  const authHeaders = () => ({
    "content-type": "application/json",
    authorization: `Bearer ${studentToken}`,
  });

  it("returns initial unified HUD with wallet, petGate, and 4-step progressive onboarding", async () => {
    const res = await fetch(`${baseUrl}/me/unified-hud`, { headers: authHeaders() });
    expect(res.status).toBe(200);
    const hud = (await res.json()) as UnifiedHudResponse;

    expect(hud.userId).toBe(studentId);
    expect(hud.wallet.coins).toBe(120);
    expect(hud.wallet.reputation).toBe(60);
    expect(hud.wallet.reputationBreakdown).toEqual({
      alchemy: 60,
      peerReview: 0,
      knowledgeRelay: 0,
      squadHelp: 0,
    });

    expect(hud.petGate.unresolvedMistakes).toBe(0);
    expect(hud.petGate.blockingExpeditions).toBe(false);
    expect(hud.petGate.mistakePetStage).toBe("dormant");
    expect(hud.petGate.masteryBuffActive).toBe(true);

    expect(hud.onboarding.completedSteps).toEqual([]);
    expect(hud.onboarding.unlockedTier).toBe(1);
    expect(hud.onboarding.steps).toHaveLength(4);
    expect(hud.onboarding.steps[0]?.unlocked).toBe(true);
    expect(hud.onboarding.steps[1]?.unlocked).toBe(false);
  });

  it("aggregates Reputation earned in Peer Review, Knowledge Relay, and Squad Help into the unified Alchemy wallet", async () => {
    // 1. Submit Peer Review
    const prRes = await fetch(`${baseUrl}/me/peer-reviews`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        authorUserId: "stu-tunde-lagos",
        projectTitle: "Offline Mesh Messenger",
        rubricCorrectness: 5,
        rubricClarity: 5,
        rubricCreativity: 5,
        strengthsNote: "Отличная модульная архитектура и чистая обработка очередей",
        improvementSuggestion: "Добавить экспоненциальный backoff при ретраях",
      }),
    });
    expect(prRes.status).toBe(200);

    // 2. Advance & Verify Knowledge Relay where student is junior learner
    const verifyRes = await fetch(`${baseUrl}/me/knowledge-relay/relay-async-idempotency/verify`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        juniorUserId: studentId,
        juniorSolution: "if (cache.has(idempotencyKey)) return cache.get(idempotencyKey);",
        seniorReviewNote: "Безупречно!",
      }),
    });
    expect(verifyRes.status).toBe(200);

    // 3. Record Squad Contribution
    const sqRes = await fetch(`${baseUrl}/me/squads/squad-tri-continent-alpha/contributions`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        actionSummary: "Интегрировал крипто-проверку Ed25519 карточек в общий стор",
        artifactDeltaUri: "git://commit/unified-loop",
      }),
    });
    expect(sqRes.status).toBe(200);

    // Check Unified HUD
    const hudRes = await fetch(`${baseUrl}/me/unified-hud`, { headers: authHeaders() });
    const hud = (await hudRes.json()) as UnifiedHudResponse;

    expect(hud.wallet.reputationBreakdown.peerReview).toBeGreaterThanOrEqual(15);
    expect(hud.wallet.reputationBreakdown.knowledgeRelay).toBe(30);
    expect(hud.wallet.reputationBreakdown.squadHelp).toBe(12);
    const totalExpected =
      60 +
      hud.wallet.reputationBreakdown.peerReview +
      hud.wallet.reputationBreakdown.knowledgeRelay +
      hud.wallet.reputationBreakdown.squadHelp;
    expect(hud.wallet.reputation).toBe(totalExpected);

    // Spend unified Reputation in Alchemy to upgrade spell slots
    const upgradeRes = await fetch(`${baseUrl}/me/alchemy/slots/upgrade`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({}),
    });
    expect(upgradeRes.status).toBe(200);
    const upgradeBody = (await upgradeRes.json()) as { newSlots: number; wallet: { reputation: number } };
    expect(upgradeBody.newSlots).toBe(4);
    expect(upgradeBody.wallet.reputation).toBe(totalExpected - SLOT_UPGRADE_REPUTATION_COST);
  });

  it("progresses through the 4-step onboarding checklist and unlocks tiers 1..4 idempotently", async () => {
    const step1 = await fetch(`${baseUrl}/me/onboarding/complete-step`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ stepId: "first_lesson_card" }),
    });
    expect(step1.status).toBe(200);
    const b1 = (await step1.json()) as {
      alreadyCompleted: boolean;
      onboarding: UnifiedHudResponse["onboarding"];
      wallet: UnifiedHudResponse["wallet"];
    };
    expect(b1.alreadyCompleted).toBe(false);
    expect(b1.onboarding.completedSteps).toContain("first_lesson_card");
    expect(b1.onboarding.unlockedTier).toBe(2);
    const coinsAfterStep1 = b1.wallet.coins;

    // Repeat call for same step is idempotent
    const step1Repeat = await fetch(`${baseUrl}/me/onboarding/complete-step`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ stepId: "first_lesson_card" }),
    });
    const b1Repeat = (await step1Repeat.json()) as {
      alreadyCompleted: boolean;
      wallet: UnifiedHudResponse["wallet"];
    };
    expect(b1Repeat.alreadyCompleted).toBe(true);
    expect(b1Repeat.wallet.coins).toBe(coinsAfterStep1);

    // Complete steps 2 and 3
    await fetch(`${baseUrl}/me/onboarding/complete-step`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ stepId: "alchemy_or_pet" }),
    });
    const step3 = await fetch(`${baseUrl}/me/onboarding/complete-step`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ stepId: "creative_sandbox" }),
    });
    const b3 = (await step3.json()) as { onboarding: UnifiedHudResponse["onboarding"] };
    expect(b3.onboarding.unlockedTier).toBe(4);
  });

  it("executes cross-loop sync events (lesson Ed25519 card drop, Studio Room exhibit placement, and 5-mistake Boss blockade)", async () => {
    // 1. lesson_completed drops and signs an Ed25519 card
    const lessonSync = await fetch(`${baseUrl}/me/unified-hud/sync-event`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        eventKind: "lesson_completed",
        courseId: "course-math-5",
        unitId: "les-fractions",
        title: "Сложение дробей с НОК",
      }),
    });
    expect(lessonSync.status).toBe(200);
    const lessonBody = (await lessonSync.json()) as {
      droppedCard: { id: string; signature: string };
      cardVerification: { verified: boolean };
      hud: UnifiedHudResponse;
    };
    expect(lessonBody.droppedCard.signature).toBeTruthy();
    expect(lessonBody.cardVerification.verified).toBe(true);

    // 2. sandbox_artifact_saved places exhibit into Personal Studio Room with ed25519 badge
    const studioSync = await fetch(`${baseUrl}/me/unified-hud/sync-event`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        eventKind: "sandbox_artifact_saved",
        title: "Интерактивный генератор фракталов",
        slot: "holo_pedestal",
        projectType: "code_app",
      }),
    });
    expect(studioSync.status).toBe(200);
    const studioBody = (await studioSync.json()) as {
      studioExhibit: { id: string; slot: string; verifiedSignature: string };
      hud: UnifiedHudResponse;
    };
    expect(studioBody.studioExhibit.slot).toBe("holo_pedestal");
    expect(studioBody.studioExhibit.verifiedSignature).toMatch(/^ed25519:/);

    // 3. Record 5 mistakes via sync-event -> triggers Mistake Pet Gatekeeper Boss blockade
    for (let i = 1; i <= 5; i++) {
      const mRes = await fetch(`${baseUrl}/me/unified-hud/sync-event`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          eventKind: "mistake_recorded",
          courseId: "course-math-5",
          unitId: `les-trap-${i}`,
          title: `Ловушка знаменателя #${i}`,
          prompt: `Задача с ловушкой #${i}: 1/2 + 1/3 = ?`,
        }),
      });
      expect(mRes.status).toBe(200);
    }

    const blockedHudRes = await fetch(`${baseUrl}/me/unified-hud`, { headers: authHeaders() });
    const blockedHud = (await blockedHudRes.json()) as UnifiedHudResponse;
    expect(blockedHud.petGate.unresolvedMistakes).toBeGreaterThanOrEqual(5);
    expect(blockedHud.petGate.blockingExpeditions).toBe(true);
    expect(blockedHud.petGate.mistakePetStage).toBe("gatekeeper_boss");
    expect(blockedHud.petGate.masteryBuffActive).toBe(false);

    // 4. Fight Mistake Boss -> clears blockade and restores Mastery Pet buff
    const fightRun = await playQuiz(async (method, path, body) => {
      const r = await fetch(`${baseUrl}${path}`, { method, headers: authHeaders(), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: r.status, body: (await r.json()) as any };
    }, stores.quizzes, { kind: "mistake_boss", ref: "mistakes" });
    const fightRes = { status: fightRun.finish!.status };
    expect(fightRes.status).toBe(200);

    const clearedHudRes = await fetch(`${baseUrl}/me/unified-hud`, { headers: authHeaders() });
    const clearedHud = (await clearedHudRes.json()) as UnifiedHudResponse;
    expect(clearedHud.petGate.blockingExpeditions).toBe(false);
    expect(clearedHud.petGate.masteryBuffActive).toBe(true);
  });
});
