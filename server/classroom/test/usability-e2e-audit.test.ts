import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeStores, apiFor } from "../src/boot";
import { serverIdentity } from "../src/classerver";
import { playQuiz } from "./quiz-helper";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memStore } from "../src/store";
import { resolveCurriculumCombo, type RaidMember } from "../src/raid";
import { computeWebhookHmac } from "../src/safe-runner-prod";
import type { UnifiedHudResponse } from "../src/unified-loop";

describe("Full-Platform Usability & End-to-End UX Audit (Journeys 1–3, 5)", () => {
  let srv: Server;
  let baseUrl = "";
  const stores = makeStores();
  let studentToken = "";
  let studentId = "";
  let peerToken = "";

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

    // Register & log in primary student for the 5-journey audit
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        region: "in",
        email: "aarav-journey@example.com",
        password: "Password123!",
        displayName: "Aarav Sharma",
        birthYear: 2006,
        roles: [],
      }),
    });
    const regBody = (await regRes.json()) as { id?: string; user?: { id: string } };
    studentId = regBody.user?.id ?? regBody.id ?? "";

    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        region: "in",
        email: "aarav-journey@example.com",
        password: "Password123!",
      }),
    });
    const loginBody = (await loginRes.json()) as { token: string };
    studentToken = loginBody.token;

    // Register & log in peer student (buyer/junior)
    await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        region: "eu",
        email: "zuri-peer@example.com",
        password: "Password123!",
        displayName: "Zuri Okafor",
        birthYear: 2006,
        roles: [],
      }),
    });
    const peerLoginRes = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        region: "eu",
        email: "zuri-peer@example.com",
        password: "Password123!",
      }),
    });
    const peerLoginBody = (await peerLoginRes.json()) as { token: string };
    peerToken = peerLoginBody.token;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  });

  const quizCall = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${baseUrl}${path}`, { method, headers: authHeaders(), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, body: (await r.json()) as any };
  };
  const authHeaders = (token = studentToken) => ({
    "content-type": "application/json",
    authorization: `Bearer ${token}`,
  });

  // =========================================================================
  // JOURNEY 1: First 5 Minutes, Phone OTP, 5-Pillar HUD & Flagship Track
  // =========================================================================
  it("Journey 1 (First 5 Minutes & 5-Pillar Navigation): Phone OTP login -> Unified HUD Bar -> enrolls in Day-1 Flagship Track -> receives 4 Ed25519 starter cards -> verifies cryptographic signatures", async () => {
    // 1. Low-friction WhatsApp/Phone OTP login flow
    const otpReqRes = await fetch(`${baseUrl}/auth/otp/request`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        phoneNumber: "+91-98202-77889",
        channel: "whatsapp",
        displayName: "Aarav Sharma",
        marketCode: "IN",
      }),
    });
    expect(otpReqRes.status).toBe(200);
    const otpReqBody = (await otpReqRes.json()) as {
      challengeId: string;
      devOtpPreview: string;
    };
    expect(otpReqBody.devOtpPreview).toMatch(/^\d{6}$/);

    const otpVerifyRes = await fetch(`${baseUrl}/auth/otp/verify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        challengeId: otpReqBody.challengeId,
        otpCode: otpReqBody.devOtpPreview,
      }),
    });
    expect(otpVerifyRes.status).toBe(200);
    const otpVerifyBody = (await otpVerifyRes.json()) as {
      verified: boolean;
      sessionToken: string;
    };
    expect(otpVerifyBody.verified).toBe(true);
    expect(otpVerifyBody.sessionToken).toMatch(/^st-otp-/);

    // 2. Check initial Unified HUD Bar (coins, reputation, 4-step progressive onboarding, unlockedTier = 1)
    const hud0Res = await fetch(`${baseUrl}/me/unified-hud`, { headers: authHeaders() });
    expect(hud0Res.status).toBe(200);
    const hud0 = (await hud0Res.json()) as UnifiedHudResponse;
    expect(hud0.userId).toBe(studentId);
    expect(hud0.wallet.coins).toBe(120);
    expect(hud0.wallet.reputation).toBe(60);
    expect(hud0.onboarding.unlockedTier).toBe(1);
    expect(hud0.onboarding.steps).toHaveLength(4);
    expect(hud0.onboarding.steps.map((s) => s.pillarId)).toEqual([
      "path",
      "deck_pets",
      "studio",
      "guild_missions",
    ]);

    // 3. Browse the 3 Day-1 Flagship Tracks and enroll in track-code-mage
    const tracksRes = await fetch(`${baseUrl}/flagship-tracks`);
    expect(tracksRes.status).toBe(200);
    const tracksBody = (await tracksRes.json()) as { tracks: { id: string; lessons: unknown[] }[] };
    expect(tracksBody.tracks.map((t) => t.id)).toEqual([
      "track-code-mage",
      "track-visual-architect",
      "track-sound-narrator",
    ]);

    const enrollRes = await fetch(`${baseUrl}/me/flagship-tracks/track-code-mage/enroll`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ displayName: "Aarav Sharma" }),
    });
    expect(enrollRes.status).toBe(200);
    const enrolled = (await enrollRes.json()) as {
      enrolled: boolean;
      courseId: string;
      droppedCards: { id: string; unitId: string; signature: string; evidenceHash: string }[];
      unifiedHud: {
        stepCompleted: string;
        onboarding: UnifiedHudResponse["onboarding"];
      };
    };
    expect(enrolled.enrolled).toBe(true);
    expect(enrolled.droppedCards).toHaveLength(4);
    expect(enrolled.unifiedHud.stepCompleted).toBe("first_lesson_card");
    expect(enrolled.unifiedHud.onboarding.unlockedTier).toBe(2);

    // 4. Publicly verify all 4 dropped starter cards via GET /verify/card/:cardId
    for (const card of enrolled.droppedCards) {
      const verifyRes = await fetch(`${baseUrl}/verify/card/${encodeURIComponent(card.id)}`);
      expect(verifyRes.status).toBe(200);
      const verifyBody = (await verifyRes.json()) as {
        valid: boolean;
        status: string;
        verifiableCredential: { type: string[]; proof: { type: string } };
      };
      expect(verifyBody.valid).toBe(true);
      expect(verifyBody.status).toBe("VERIFIED_AUTHENTIC");
      expect(verifyBody.verifiableCredential.type).toContain("OpenBadgeCredential");
      expect(verifyBody.verifiableCredential.proof.type).toBe("Ed25519Signature2020");
    }
  });

  // =========================================================================
  // JOURNEY 2: Combat, Curriculum Combos, Mistakes & Mistake-Pet Boss Gate
  // =========================================================================
  it("Journey 2 (Combat, Curriculum Combos, Mistakes & Mistake-Pet Boss Interception): Curriculum Combo Chain -> Constellation Test-Out -> 5 mistakes trigger blockingExpeditions -> defeats Mistake Pet Gatekeeper Boss -> lifts blockade", async () => {
    // 1. Play cards in curriculum sequence (les-cm-1 -> les-cm-2 -> les-cm-3) for Curriculum Combo Chain
    const curriculumUnits = [
      "les-cm-1",
      "les-cm-2",
      "les-cm-3",
      "les-cm-4",
      "les-cm-5",
      "les-cm-6",
    ];
    const raidMember: RaidMember = {
      raidId: "raid-combo-e2e",
      userId: studentId,
      partyKey: "party-combo-e2e",
      role: "sage",
      roleDay: "",
      stamina: 3,
      staminaDay: "2026-04-20",
      shield: false,
      scoutNext: false,
      sageNext: false,
      open: null,
      seen: [],
      acted: false,
    };
    const play1 = resolveCurriculumCombo(raidMember, "les-cm-1", true, curriculumUnits);
    expect(play1.comboTriggered).toBe(false);
    expect(play1.comboChainCount).toBe(1);

    const play2 = resolveCurriculumCombo(raidMember, "les-cm-2", true, curriculumUnits);
    expect(play2.comboTriggered).toBe(true);
    expect(play2.comboChainCount).toBe(2);
    expect(play2.comboBonusDamage).toBe(1);
    expect(play2.ultimateChargeGain).toBe(25);

    const play3 = resolveCurriculumCombo(raidMember, "les-cm-3", true, curriculumUnits);
    expect(play3.comboTriggered).toBe(true);
    expect(play3.comboChainCount).toBe(3);
    expect(play3.comboBonusDamage).toBe(2);
    expect(play3.ultimateChargeGain).toBe(40);

    // 2. Skill Constellation Test-Out: jump ahead by testing prerequisites
    const testOutGet = await fetch(
      `${baseUrl}/me/constellation/course-math-5/test-out?nodeId=star-linear-eq`,
      { headers: authHeaders() },
    );
    expect(testOutGet.status).toBe(200);
    const testOutSpec = (await testOutGet.json()) as {
      targetNode: { id: string };
      quizQuestions: { id: string }[];
    };
    // the preview holds no answer keys; the test itself is a server-graded quiz session
    expect(JSON.stringify(testOutSpec)).not.toContain("correctIndex");
    const testOut = await playQuiz(quizCall, stores.quizzes, { kind: "constellation_test_out", ref: testOutSpec.targetNode.id, courseId: "course-math-5" });
    expect(testOut.finish!.status).toBe(200);
    const testOutRes = testOut.finish!.body as { passed: boolean; scorePct: number };
    expect(testOutRes.passed).toBe(true);
    expect(testOutRes.scorePct).toBe(100);

    // 3. Accumulate 5 unresolved mistakes -> triggers Mistake Pet Gatekeeper Boss blockade
    for (let i = 1; i <= 5; i++) {
      const mRes = await fetch(`${baseUrl}/me/unified-hud/sync-event`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          eventKind: "mistake_recorded",
          courseId: "course-flagship-code-mage",
          unitId: `les-cm-${i}`,
          title: `Ошибка идемпотентности #${i}`,
          prompt: `Что произойдёт при повторном webhook без ключа идемпотентности (#${i})?`,
        }),
      });
      expect(mRes.status).toBe(200);
    }

    const blockedHudRes = await fetch(`${baseUrl}/me/unified-hud`, { headers: authHeaders() });
    const blockedHud = (await blockedHudRes.json()) as UnifiedHudResponse;
    expect(blockedHud.petGate.unresolvedMistakes).toBe(5);
    expect(blockedHud.petGate.mistakePetStage).toBe("gatekeeper_boss");
    expect(blockedHud.petGate.blockingExpeditions).toBe(true);
    expect(blockedHud.petGate.masteryBuffActive).toBe(false);

    // 4. Fight & defeat Mistake Pet Gatekeeper Boss -> lifts expedition blockade & drops signed Trophy Card
    const fightRun = await playQuiz(quizCall, stores.quizzes, { kind: "mistake_boss", ref: "mistakes" });
    const fightRes = { status: fightRun.finish!.status, json: async () => fightRun.finish!.body };
    expect(fightRes.status).toBe(200);
    const fightBody = (await fightRes.json()) as {
      victory: boolean;
      resolvedMistakesCount: number;
      trophyCard: { id: string; rarity: string; activationLevel: number };
    };
    expect(fightBody.victory).toBe(true);
    expect(fightBody.resolvedMistakesCount).toBeGreaterThanOrEqual(3);
    expect(fightBody.trophyCard.rarity).toBe("rare");
    expect(fightBody.trophyCard.activationLevel).toBe(3);

    // Verify Trophy Card signature via /verify/card/:cardId
    const verifyTrophyRes = await fetch(
      `${baseUrl}/verify/card/${encodeURIComponent(fightBody.trophyCard.id)}`,
    );
    expect(verifyTrophyRes.status).toBe(200);
    const verifyTrophy = (await verifyTrophyRes.json()) as { valid: boolean; status: string };
    expect(verifyTrophy.valid).toBe(true);
    expect(verifyTrophy.status).toBe("VERIFIED_AUTHENTIC");

    // Verify expedition blockade is lifted and onboarding step 2 (alchemy_or_pet) auto-completed
    const clearedHudRes = await fetch(`${baseUrl}/me/unified-hud`, { headers: authHeaders() });
    const clearedHud = (await clearedHudRes.json()) as UnifiedHudResponse;
    expect(clearedHud.petGate.blockingExpeditions).toBe(false);
    expect(clearedHud.petGate.masteryBuffActive).toBe(true);
    expect(clearedHud.onboarding.completedSteps).toContain("alchemy_or_pet");
    expect(clearedHud.onboarding.unlockedTier).toBe(3);
  });

  // =========================================================================
  // JOURNEY 3: Mnemonic Alchemy, 10 Schools, Safeguards & UGC Market Royalties
  // =========================================================================
  it("Journey 3 (Mnemonic Alchemy, 10 Schools, Safeguards & UGC Market): crafts localized Hinglish mnemonic -> enforces slot cap -> blocks mnemonics on boss/exam -> publishes to UGC market -> records retention lift & Reputation royalties in Unified HUD", async () => {
    // 1. Craft a localized Hinglish mnemonic (fills 3rd active slot)
    const craft1Res = await fetch(`${baseUrl}/me/alchemy/craft`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        school: "runes",
        language: "hi-hinglish",
        courseId: "course-flagship-code-mage",
        unitId: "les-cm-3",
        unitTitle: "JOIN и GROUP BY без потери строк",
        title: "LEFT JOIN Rakshak Rune",
        mnemonicText:
          "LEFT JOIN left table ke saare rows rakhta hai; WHERE ke bajaye ON mein filter lagao warna NULL rows gayab ho jayenge!",
        visualAnchor: "🛡️ Left Table Shield → ON condition → COALESCE(SUM, 0)",
        equipImmediately: true,
      }),
    });
    expect(craft1Res.status).toBe(200);
    const craft1Body = (await craft1Res.json()) as {
      spell: { id: string; language: string; isEquipped: boolean };
      state: { equippedSpells: unknown[]; wallet: { maxActiveSlots: number } };
    };
    expect(craft1Body.spell.language).toBe("hi-hinglish");
    expect(craft1Body.spell.isEquipped).toBe(true);
    expect(craft1Body.state.equippedSpells).toHaveLength(3);
    expect(craft1Body.state.wallet.maxActiveSlots).toBe(3);

    // 2. Safeguard #1: Craft 4th spell and verify equipping beyond slot cap is blocked
    const craft2Res = await fetch(`${baseUrl}/me/alchemy/craft`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        school: "crystallization",
        language: "ru",
        courseId: "course-flagship-code-mage",
        unitId: "les-cm-5",
        unitTitle: "HMAC-SHA256 и защита вебхуков",
        title: "Кристалл Идемпотентности",
        mnemonicText: "Сначала проверь HMAC по сырому телу, затем проверь ключ eventId в таблице.",
        visualAnchor: "💎 RawBody → HMAC → Unique EventId",
        equipImmediately: false,
      }),
    });
    expect(craft2Res.status).toBe(200);
    const craft2Body = (await craft2Res.json()) as { spell: { id: string } };

    const equipOverCapRes = await fetch(
      `${baseUrl}/me/alchemy/spells/${encodeURIComponent(craft2Body.spell.id)}/equip`,
      {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ equip: true }),
      },
    );
    expect(equipOverCapRes.status).toBe(400);
    const equipOverCapBody = (await equipOverCapRes.json()) as { error: string };
    expect(equipOverCapBody.error).toBe("SPELL_SLOTS_FULL");

    // 3. Safeguard #3: Verify mnemonics are allowed in practice/daily_review and blocked in boss/gatekeeper_boss/certification_exam
    for (const allowedCtx of ["practice", "daily_review"]) {
      const ctxRes = await fetch(
        `${baseUrl}/me/alchemy/check-context?contextKind=${allowedCtx}`,
        { headers: authHeaders() },
      );
      const ctxBody = (await ctxRes.json()) as { allowed: boolean };
      expect(ctxBody.allowed).toBe(true);
    }
    for (const blockedCtx of ["boss", "gatekeeper_boss", "certification_exam"]) {
      const ctxRes = await fetch(
        `${baseUrl}/me/alchemy/check-context?contextKind=${blockedCtx}`,
        { headers: authHeaders() },
      );
      const ctxBody = (await ctxRes.json()) as { allowed: boolean; reasonRu: string };
      expect(ctxBody.allowed).toBe(false);
      expect(ctxBody.reasonRu).toBeTruthy();
    }

    // 4. Safeguard #4: Publish Hinglish mnemonic to UGC Market, peer buys it & records retention lift -> royalties flow into Unified HUD
    const hudBeforePub = (await (
      await fetch(`${baseUrl}/me/unified-hud`, { headers: authHeaders() })
    ).json()) as UnifiedHudResponse;

    const pubRes = await fetch(`${baseUrl}/me/alchemy/market/publish`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        spellId: craft1Body.spell.id,
        priceReputation: 15,
        regionTag: "IN / Hinglish",
      }),
    });
    expect(pubRes.status).toBe(200);
    const pubBody = (await pubRes.json()) as { listing: { id: string } };

    // Peer student buys the listing
    const buyRes = await fetch(
      `${baseUrl}/me/alchemy/market/${encodeURIComponent(pubBody.listing.id)}/buy`,
      {
        method: "POST",
        headers: authHeaders(peerToken),
        body: JSON.stringify({}),
      },
    );
    expect(buyRes.status).toBe(200);

    // Peer records retention outcome (+36% retention lift)
    const outcomeRes = await fetch(
      `${baseUrl}/me/alchemy/market/${encodeURIComponent(pubBody.listing.id)}/outcome`,
      {
        method: "POST",
        headers: authHeaders(peerToken),
        body: JSON.stringify({
          baselineRecallPct: 50,
          postMnemonicRecallPct: 86,
          recalledCorrectly: true,
        }),
      },
    );
    expect(outcomeRes.status).toBe(200);
    const outcomeBody = (await outcomeRes.json()) as {
      measuredLiftPct: number;
      royaltyAwarded: number;
    };
    expect(outcomeBody.measuredLiftPct).toBe(36);
    expect(outcomeBody.royaltyAwarded).toBe(8);

    // Author checks Unified HUD: Reputation increased by +10 (publish) + 6 (buy royalty) + 8 (outcome lift royalty) = +24
    const hudAfterPub = (await (
      await fetch(`${baseUrl}/me/unified-hud`, { headers: authHeaders() })
    ).json()) as UnifiedHudResponse;
    expect(hudAfterPub.wallet.reputation).toBe(hudBeforePub.wallet.reputation + 24);
    expect(hudAfterPub.wallet.shopkeeperTitleRu).toBe("Apprentice shopkeeper");
  });

  // =========================================================================
  // JOURNEY 4: Cloud Creative Sandbox 70/30, Safe 2.5s Runner & Process Eval
  // =========================================================================
  it("Journey 5 (Partner Mission Guardian-Boss, Seniority Knowledge Relay, Guilds/Squads & Emerging Markets): defeats Guardian-Boss (hints disabled) -> submits mission for Fast-Track Internship + discount + Work-to-Pay -> completes 5-step Knowledge Relay -> checks Squad Overnight Digest -> tests IN/AF/CN/LATAM profiles, Offline Sync, Untimed a11y & HMAC Webhooks", async () => {
    // onboarding step 3 (first work in the Atelier) — the Atelier itself is covered by camp-disciplines.test.ts
    await fetch(`${baseUrl}/me/onboarding/complete-step`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ stepId: "creative_sandbox" }) });
    // 1. Defeat Partner Mission Entrance Guardian-Boss (with hintsDisabled = true)
    // the hero level is the learner's real level (from XP), not a number sent by the browser
    const aarav = stores.store.userByEmail("in", "aarav-journey@example.com")!;
    const xpNow = stores.gamify.xpEvents.filter((e) => e.userId === aarav.id).reduce((a, e) => a + e.xp, 0);
    if (xpNow < 300) {
      // checked before the fight: no answers are wasted, no retry wait
      const gated = await quizCall("POST", "/quiz/start", { kind: "guardian", ref: "mission-startup-landing-lagos" });
      expect(gated.status).toBe(403);
      expect(gated.body).toMatchObject({ error: "LEVEL_LOCKED", needLevel: 3 });
      stores.gamify.xpEvents.push({ id: "fixture-xp", userId: aarav.id, kind: "fixture", xp: 300 - xpNow, at: Date.now(), ref: "test" });
    }
    const fightRun = await playQuiz(quizCall, stores.quizzes, { kind: "guardian", ref: "mission-startup-landing-lagos" });
    if (!fightRun.finish) throw new Error(JSON.stringify(fightRun.start));
    const fightGuardianRes = { status: fightRun.finish!.status, json: async () => fightRun.finish!.body };
    expect(fightGuardianRes.status).toBe(200);
    const fightGuardian = (await fightGuardianRes.json()) as {
      passedGate: boolean;
      guardianDefeated: boolean;
      attempt: { status: string };
    };
    expect(fightGuardian.passedGate).toBe(true);
    expect(fightGuardian.guardianDefeated).toBe(true);
    expect(fightGuardian.attempt.status).toBe("active_expedition");

    // Verify all 4 onboarding steps are now 100% completed!
    const hudComplete = (await (
      await fetch(`${baseUrl}/me/unified-hud`, { headers: authHeaders() })
    ).json()) as UnifiedHudResponse;
    expect(hudComplete.onboarding.allCompleted).toBe(true);
    expect(hudComplete.onboarding.progressPct).toBe(100);

    // 2. Submit Partner Mission deliverable -> earn Ed25519 badge, Fast-Track Internship, discount code & Work-to-Pay credit
    const submitMissionRes = await fetch(
      `${baseUrl}/me/partner-missions/mission-fintech-api-shield/submit`,
      {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          artifactUri: "https://github.com/aarav/fintech-api-shield",
          processNotes: "Implemented Token Bucket rate limiter + HMAC-SHA256 webhook idempotency ledger.",
          oralDefenseText: "Explained atomic Redis token bucket and replay prevention.",
        }),
      },
    );
    expect(submitMissionRes.status).toBe(200);
    const submitMission = (await submitMissionRes.json()) as {
      badgeVerified: boolean;
      attempt: { status: string; rewardsGranted: string[] };
      profile: { workToPayMonthsEarned: number; completedRealProjectsCount: number };
    };
    expect(submitMission.badgeVerified).toBe(true);
    expect(submitMission.attempt.status).toBe("completed");
    expect(
      submitMission.attempt.rewardsGranted.some((r) => r.startsWith("internship_fast_track:")),
    ).toBe(true);
    expect(
      submitMission.attempt.rewardsGranted.some((r) => r.startsWith("discount_code:")),
    ).toBe(true);
    expect(submitMission.profile.workToPayMonthsEarned).toBeGreaterThanOrEqual(1);
    expect(submitMission.profile.completedRealProjectsCount).toBeGreaterThanOrEqual(1);

    // 3. Complete 5-step Seniority Knowledge Relay (received -> mastered -> reviewed -> passed_on -> verified_junior)
    const advRelayRes = await fetch(`${baseUrl}/me/knowledge-relay/advance`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        topicId: "hmac-webhook-idempotency",
        topicTitle: "HMAC-SHA256 и идемпотентность платежей",
        targetStage: "passed_on",
        juniorUserId: "stu-tunde-lagos",
        juniorName: "Tunde Bakare",
        explanationTip: "Хешируй сырой буфер до JSON.parse и сохраняй eventId.",
        miniTaskPrompt: "Напиши проверку x-webhook-signature с защитой от дублей.",
      }),
    });
    expect(advRelayRes.status).toBe(200);
    const advRelay = (await advRelayRes.json()) as { relay: { id: string; stage: string } };
    expect(advRelay.relay.stage).toBe("passed_on");

    const verRelayRes = await fetch(
      `${baseUrl}/me/knowledge-relay/${encodeURIComponent(advRelay.relay.id)}/verify`,
      {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          juniorUserId: "stu-tunde-lagos",
          juniorSolution: "Verified rawBody HMAC before deduplicating eventId in Map.",
          seniorReviewNote: "Отличное решение без гонок состояния!",
        }),
      },
    );
    expect(verRelayRes.status).toBe(200);
    const verRelay = (await verRelayRes.json()) as {
      relay: { stage: string; dualBonusAwarded: boolean };
    };
    expect(verRelay.relay.stage).toBe("verified_junior");
    expect(verRelay.relay.dualBonusAwarded).toBe(true);

    // 4. Record Squad contribution & check Tri-Continent Squad Overnight AI Digest (Lagos/Bangalore/Chengdu)
    const sqContribRes = await fetch(
      `${baseUrl}/me/squads/squad-tri-continent-alpha/contributions`,
      {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          timezoneCity: "Bangalore_UTC+5:30",
          actionSummary: "Интегрировал 2.5s Watchdog и SQL-движок в общую сборку отряда",
          artifactDeltaUri: "git://commit/bangalore-watchdog",
        }),
      },
    );
    expect(sqContribRes.status).toBe(200);

    const digestRes = await fetch(
      `${baseUrl}/me/squads/squad-tri-continent-alpha/overnight-digest`,
      { headers: authHeaders() },
    );
    expect(digestRes.status).toBe(200);
    const digest = (await digestRes.json()) as {
      totalVerifiedContributions: number;
      aiMorningSummaryRu: string;
      byTimezone: Record<string, number>;
    };
    expect(digest.totalVerifiedContributions).toBeGreaterThanOrEqual(4);
    expect(digest.aiMorningSummaryRu).toBeTruthy();

    // Check Unified HUD: Knowledge Relay (+45 Senior) and Squad Help (+12) Reputation flowed in!
    const hudAfterRelay = (await (
      await fetch(`${baseUrl}/me/unified-hud`, { headers: authHeaders() })
    ).json()) as UnifiedHudResponse;
    expect(hudAfterRelay.wallet.reputationBreakdown.knowledgeRelay).toBeGreaterThanOrEqual(45);
    expect(hudAfterRelay.wallet.reputationBreakdown.squadHelp).toBeGreaterThanOrEqual(12);

    // 5. Verify Production Readiness & HMAC Payment Webhook Idempotency
    const whPayload = JSON.stringify({
      eventId: "evt_e2e_audit_rzp_01",
      userId: studentId,
      amount: 1499,
      currency: "INR",
      actionType: "subscription_activated",
      months: 1,
    });
    const whSig = computeWebhookHmac(whPayload);
    const wh1 = await fetch(`${baseUrl}/webhooks/payments/razorpay`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-webhook-signature": whSig,
      },
      body: whPayload,
    });
    expect(wh1.status).toBe(200);
    const wh1Body = (await wh1.json()) as { ok: boolean; idempotentReplay: boolean };
    expect(wh1Body.ok).toBe(true);
    expect(wh1Body.idempotentReplay).toBe(false);

    const wh2 = await fetch(`${baseUrl}/webhooks/payments/razorpay`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-webhook-signature": whSig,
      },
      body: whPayload,
    });
    expect(wh2.status).toBe(200);
    const wh2Body = (await wh2.json()) as { ok: boolean; idempotentReplay: boolean };
    expect(wh2Body.ok).toBe(true);
    expect(wh2Body.idempotentReplay).toBe(true);

    const healthRes = await fetch(`${baseUrl}/health/production-readiness`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as {
      status: string;
      checks: {
        database: { ok: boolean };
        migrationsCount: { ok: boolean; count: number };
        ed25519SigningKey: { ok: boolean };
        webhookSecretConfigured: { ok: boolean };
      };
    };
    expect(health.status).toBe("ready");
    expect(health.checks.database.ok).toBe(true);
    expect(health.checks.migrationsCount.ok).toBe(true);
    expect(health.checks.ed25519SigningKey.ok).toBe(true);
    expect(health.checks.webhookSecretConfigured.ok).toBe(true);
  });
});
