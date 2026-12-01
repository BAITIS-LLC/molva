import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeStores, apiFor } from "../src/boot";
import { serverIdentity } from "../src/classerver";
import { playQuiz } from "./quiz-helper";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memStore } from "../src/store";
import {
  activateCard,
  buildVerifiableCardCredential,
  signUnitCard,
  unitCardDrop,
  verifyUnitCard,
} from "../src/rpg";
import {
  isCurriculumSequenceCombo,
  resolveCurriculumCombo,
  type RaidMember,
} from "../src/raid";
import {
  COGNITIVE_MAGIC_SCHOOLS,
  TWO_CURRENCY_ECONOMY_SPEC,
  canUseMnemonicsInContext,
  memAlchemyMnemonicsStore,
} from "../src/alchemy-mnemonics";
import { resolveLeagueTier } from "../src/alchemy-crypto-pets";

describe("Package A — Ed25519 Signed Cards, Curriculum Combos, Mnemonic Alchemy & Dual Pets", () => {
  let srv: Server;
  let baseUrl = "";
  const stores = makeStores();
  let studentToken = "";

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

    // Register & log in a student for authenticated /me/* routes
    await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        region: "eu",
        email: "alchemist@example.com",
        password: "Password123!",
        displayName: "Астральный Алхимик",
        birthYear: 2005,
        roles: [],
      }),
    });
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        region: "eu",
        email: "alchemist@example.com",
        password: "Password123!",
      }),
    });
    const loginBody = (await loginRes.json()) as { token: string };
    studentToken = loginBody.token;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  });

  // =========================================================================
  // A1. Cryptographically Signed Knowledge Cards (Ed25519 / Open Badge 3.0)
  // =========================================================================
  describe("A1: Ed25519 Verifiable Knowledge Cards & Anti-Forgery Proof", () => {
    it("automatically signs cards on unitCardDrop and re-signs when activateCard levels up (L1 -> L2)", () => {
      const cardL1 = unitCardDrop(
        "user-crypto-1",
        "course-math-5",
        "lesson-1",
        { id: "lesson-1", title: "Обыкновенные дроби" },
      );
      expect(cardL1.userId).toBe("user-crypto-1");
      expect(cardL1.keyId).toBeTruthy();
      expect(cardL1.signature).toMatch(/^[0-9a-f]{128}$/);
      expect(cardL1.evidenceHash).toMatch(/^[0-9a-f]{64}$/);

      expect(verifyUnitCard(cardL1)).toBe(true);
      const vc1 = buildVerifiableCardCredential(cardL1);
      expect(vc1.valid).toBe(true);
      expect(vc1.payload.activationLevel).toBe(1);

      // Level up card to L2 via activateCard
      const cardL2 = activateCard(cardL1, true, 1700000000000);
      expect(cardL2.activationLevel).toBe(2);
      expect(cardL2.signature).not.toBe(cardL1.signature);
      expect(cardL2.evidenceHash).not.toBe(cardL1.evidenceHash);

      expect(verifyUnitCard(cardL2)).toBe(true);
      const vc2 = buildVerifiableCardCredential(cardL2);
      expect(vc2.valid).toBe(true);
      expect(vc2.payload.activationLevel).toBe(2);
    });

    it("detects forgery when activationLevel, mastery, or rarity is tampered without server Ed25519 private key", () => {
      const authentic = signUnitCard(
        unitCardDrop("user-crypto-2", "course-alg", "u-quad", {
          id: "u-quad",
          title: "Квадратные уравнения",
        }),
      );
      expect(verifyUnitCard(authentic)).toBe(true);

      // Tamper activationLevel from L1 to L10
      const forgedLevel = { ...authentic, activationLevel: 10 };
      expect(verifyUnitCard(forgedLevel)).toBe(false);
      const forgedVc = buildVerifiableCardCredential(forgedLevel);
      expect(forgedVc.valid).toBe(false);
      expect(forgedVc.status).toBe("TAMPERED_OR_INVALID");

      // Tamper rarity from common to epic
      const forgedRarity = { ...authentic, rarity: "epic" as const };
      expect(verifyUnitCard(forgedRarity)).toBe(false);
    });

    it("formats W3C OpenBadge 3.0 VerifiableCredential and verifies via GET /verify/card/:cardId and POST /verify/card", async () => {
      const mintRes = await fetch(`${baseUrl}/verify/card/mint-demo`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({
          courseId: "course-math-5",
          unitId: "lesson-2",
          title: "Сложение дробей с разными знаменателями",
        }),
      });
      expect(mintRes.status).toBe(200);
      const minted = (await mintRes.json()) as any;
      expect(minted.valid).toBe(true);
      expect(minted.status).toBe("VERIFIED_AUTHENTIC");
      expect(minted.verifiableCredential.type).toContain("VerifiableCredential");
      expect(minted.verifiableCredential.type).toContain("OpenBadgeCredential");
      expect(minted.verifiableCredential.proof.type).toBe("Ed25519Signature2020");

      // Public GET verification by cardId
      const getRes = await fetch(`${baseUrl}/verify/card/${encodeURIComponent(minted.card.id)}`);
      expect(getRes.status).toBe(200);
      const getBody = (await getRes.json()) as any;
      expect(getBody.valid).toBe(true);
      expect(getBody.status).toBe("VERIFIED_AUTHENTIC");
      expect(getBody.publicKeyFingerprint).toHaveLength(32);

      // Public POST verification with forged level must return valid: false
      const forgedCard = { ...minted.card, activationLevel: 10 };
      const postForgedRes = await fetch(`${baseUrl}/verify/card`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ card: forgedCard }),
      });
      expect(postForgedRes.status).toBe(200);
      const postForgedBody = (await postForgedRes.json()) as any;
      expect(postForgedBody.valid).toBe(false);
      expect(postForgedBody.status).toBe("TAMPERED_OR_INVALID");
    });
  });

  // =========================================================================
  // A2. Curriculum Combo Chains & Skill Graph Test-Out
  // =========================================================================
  describe("A2: Curriculum Sequence Combos & Constellation Skill Graph Test-Out", () => {
    it("detects curriculum unit sequence combos and computes bonus damage + ultimate charge", () => {
      const units = ["lesson-1", "lesson-2", "lesson-3", "lesson-4"];
      expect(isCurriculumSequenceCombo("lesson-1", "lesson-2", units)).toBe(true);
      expect(isCurriculumSequenceCombo("lesson-1", "lesson-3", units)).toBe(true);
      // Playing same unit or going backwards does not trigger forward sequence combo
      expect(isCurriculumSequenceCombo("lesson-2", "lesson-2", units)).toBe(false);
      expect(isCurriculumSequenceCombo("lesson-3", "lesson-1", units)).toBe(false);

      const member: RaidMember = {
        raidId: "raid-combo-1",
        userId: "u-combo-1",
        partyKey: "party-combo-1",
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

      // Step 1: initial play sets lastPlayedUnitId and chain = 1
      const step1 = resolveCurriculumCombo(member, "lesson-1", true, units);
      expect(step1.comboTriggered).toBe(false);
      expect(step1.comboChainCount).toBe(1);

      // Step 2: playing lesson-2 after lesson-1 triggers Curriculum Combo (chain = 2, +1 true dmg)
      const step2 = resolveCurriculumCombo(member, "lesson-2", true, units);
      expect(step2.comboTriggered).toBe(true);
      expect(step2.comboChainCount).toBe(2);
      expect(step2.comboBonusDamage).toBe(1);
      expect(step2.ultimateChargeGain).toBe(25);
      expect(step2.synergy).toBe("chain");

      // Step 3: playing lesson-3 after lesson-2 reaches chain = 3 (+2 true dmg)
      const step3 = resolveCurriculumCombo(member, "lesson-3", true, units);
      expect(step3.comboTriggered).toBe(true);
      expect(step3.comboChainCount).toBe(3);
      expect(step3.comboBonusDamage).toBe(2);
      expect(step3.ultimateChargeGain).toBe(40);
    });

    it("allows a student to Test-Out of any Constellation node and unlocks its prerequisite chain as mastered", async () => {
      // Inspect test-out questions for an advanced node with prerequisites
      const qRes = await fetch(
        `${baseUrl}/me/constellation/course-math-5/test-out?nodeId=star-linear-eq`,
        {
          headers: { authorization: `Bearer ${studentToken}` },
        },
      );
      expect(qRes.status).toBe(200);
      const qBody = (await qRes.json()) as any;
      expect(qBody.targetNode.id).toBeTruthy();
      expect(qBody.quizQuestions.length).toBeGreaterThan(0);

      // The preview carries no answer keys; the test is taken as a server-graded quiz session
      expect(qBody.quizQuestions.every((q: any) => !("correctIndex" in q))).toBe(true);
      const call = async (method: string, path: string, body?: unknown) => {
        const r = await fetch(`${baseUrl}${path}`, { method, headers: { "content-type": "application/json", authorization: `Bearer ${studentToken}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
        return { status: r.status, body: (await r.json()) as any };
      };
      const run = await playQuiz(call, stores.quizzes, { kind: "constellation_test_out", ref: qBody.targetNode.id, courseId: "course-math-5" });
      expect(run.finish!.status).toBe(200);
      const result = run.finish!.body;
      expect(result.passed).toBe(true);
      expect(result.scorePct).toBe(100);
      expect(result.unlockedNodeIds).toContain(qBody.targetNode.id);
      for (const preId of qBody.masteredPrereqIds) {
        expect(result.unlockedNodeIds).toContain(preId);
      }
      expect(result.targetNode.status).toBe("mastered");
      expect(result.targetNode.masteryPct).toBeGreaterThanOrEqual(92);
    });
  });

  // =========================================================================
  // A3. Mnemonic Alchemy, 10 Schools of Magic & Two-Currency Ethical Economy
  // =========================================================================
  describe("A3: Mnemonic Alchemy, 10 Schools, Two-Currency Economy & 4 Safeguards", () => {
    it("exposes all 10 Cognitive Magic Schools and strict Two-Currency Economy specification", () => {
      expect(COGNITIVE_MAGIC_SCHOOLS).toHaveLength(10);
      const schoolIds = COGNITIVE_MAGIC_SCHOOLS.map((s) => s.id);
      expect(schoolIds).toEqual([
        "loci",
        "runes",
        "crystallization",
        "saga",
        "illusion",
        "spirit_interrogation",
        "dual_sight",
        "portal",
        "elemental_rotation",
        "maturation",
      ]);
      expect(TWO_CURRENCY_ECONOMY_SPEC.reputation.forbiddenSpendRu.length).toBeGreaterThanOrEqual(2);
    });

    it("enforces Safeguard #1 (Finite Active Spell Slots 3 -> 5 via Reputation) and Safeguard #2 (7-Day Decay + Active Recall Recharge + Campfire Sleep)", () => {
      const store = memAlchemyMnemonicsStore();
      const uid = "u-alchemy-slots";
      const st0 = store.getState(uid);
      expect(st0.wallet.maxActiveSlots).toBe(3);

      // Fill the 3rd active slot first
      store.craftSpell(uid, {
        school: "runes",
        courseId: "course-math-5",
        unitId: "les-3",
        unitTitle: "Дроби",
        title: "Руна НОК",
        mnemonicText: "НОК — общий знаменатель",
        visualAnchor: "Руна 6",
        equipImmediately: true,
      });
      expect(store.getState(uid).equippedSpells).toHaveLength(3);

      // Craft a 4th spell without equipping immediately
      const craftedRes = store.craftSpell(uid, {
        school: "saga",
        courseId: "course-math-5",
        unitId: "les-4",
        unitTitle: "Пропорции",
        title: "Сага о Пропорциях",
        mnemonicText: "Произведение крайних равно произведению средних",
        visualAnchor: "Рыцарские весы на мосту",
        equipImmediately: false,
      });
      expect("spell" in craftedRes).toBe(true);
      if (!("spell" in craftedRes)) return;

      // Trying to equip a 4th spell when 3 slots are full must return SPELL_SLOTS_FULL
      const eqFail = store.equipSpell(uid, craftedRes.spell.id, true);
      expect("error" in eqFail).toBe(true);
      if ("error" in eqFail) {
        expect(eqFail.error).toBe("SPELL_SLOTS_FULL");
      }

      // Upgrade slots from 3 -> 4 using Reputation
      const upg = store.upgradeSpellSlots(uid);
      expect("newSlots" in upg).toBe(true);
      if ("newSlots" in upg) {
        expect(upg.newSlots).toBe(4);
      }

      const eqAfter = store.equipSpell(uid, craftedRes.spell.id, true);
      expect("spell" in eqAfter).toBe(true);
      if ("spell" in eqAfter) {
        expect(eqAfter.spell.isEquipped).toBe(true);
      }

      // Safeguard #2: Recharge via Active Recall increases stability & resets decay timer
      const recharged = store.rechargeSpell(
        uid,
        craftedRes.spell.id,
        "Произведение крайних равно произведению средних (активное припоминание)",
      );
      expect("spell" in recharged).toBe(true);
      if ("spell" in recharged) {
        expect(recharged.spell.decayed).toBe(false);
        expect(recharged.stabilityDays).toBeGreaterThanOrEqual(7);
      }

      // Campfire sleep restores mana to max and refreshes all spells
      const sleepRes = store.campfireSleep(uid);
      expect(sleepRes.wallet.manaCurrent).toBe(sleepRes.wallet.manaMax);
      expect(sleepRes.refreshedSpellsCount).toBeGreaterThan(0);
    });

    it("enforces Safeguard #3: Mnemonics are disabled on Bosses and Certification Exams", async () => {
      expect(canUseMnemonicsInContext("lesson").allowed).toBe(true);
      expect(canUseMnemonicsInContext("practice").allowed).toBe(true);
      expect(canUseMnemonicsInContext("boss").allowed).toBe(false);
      expect(canUseMnemonicsInContext("gatekeeper_boss").allowed).toBe(false);
      expect(canUseMnemonicsInContext("raid_boss").allowed).toBe(false);
      expect(canUseMnemonicsInContext("certification_exam").allowed).toBe(false);
      expect(canUseMnemonicsInContext("boss").mottoRu).toContain(
        "Мнемоника поможет вспомнить правило",
      );

      const res = await fetch(`${baseUrl}/me/alchemy/check-context?contextKind=boss`, {
        headers: { authorization: `Bearer ${studentToken}` },
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.allowed).toBe(false);
      expect(body.mottoRu).toContain("Мнемоника поможет вспомнить правило");
    });

    it("enforces Safeguard #4: UGC Marketplace, Retention Lift measurement, Royalties, and Apprentice Shopkeeper unlock", async () => {
      // Craft a new mnemonic via HTTP
      const craftRes = await fetch(`${baseUrl}/me/alchemy/craft`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({
          school: "portal",
          courseId: "course-math-5",
          unitId: "les-5",
          unitTitle: "Пропорции и масштаб",
          title: "Портал Пропорций",
          mnemonicText: "Крест-накрест умножай — неизвестный открывай",
          visualAnchor: "Два скрещённых световых меча соединяют крайние и средние члены пропорции",
          equipImmediately: false,
        }),
      });
      expect(craftRes.status).toBe(200);
      const crafted = (await craftRes.json()) as any;
      expect(crafted.spell.id).toBeTruthy();

      // Publish to regional marketplace
      const pubRes = await fetch(`${baseUrl}/me/alchemy/market/publish`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({
          spellId: crafted.spell.id,
          priceReputation: 12,
        }),
      });
      expect(pubRes.status).toBe(200);
      const published = (await pubRes.json()) as any;
      expect(published.listing.id).toBeTruthy();

      // Record high-retention outcomes to earn royalties and unlock "Apprentice Shopkeeper" rank
      let finalOutcome: any = null;
      for (let i = 0; i < 3; i++) {
        const outRes = await fetch(
          `${baseUrl}/me/alchemy/market/${encodeURIComponent(published.listing.id)}/outcome`,
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${studentToken}`,
            },
            body: JSON.stringify({
              baselineRecallPct: 60,
              postMnemonicRecallPct: 88,
              recalledCorrectly: true,
            }),
          },
        );
        expect(outRes.status).toBe(200);
        finalOutcome = await outRes.json();
      }
      expect(finalOutcome.measuredLiftPct).toBeGreaterThanOrEqual(20);
      expect(finalOutcome.royaltyAwarded).toBeGreaterThan(0);
      expect(finalOutcome.authorWallet.shopkeeperUnlocked).toBe(true);
    });
  });

  // =========================================================================
  // A4. Dual Pets (Mastery Pet vs Mistake Pet Boss) + Seasons, Leagues & Kind Streaks
  // =========================================================================
  describe("A4: Dual Pets (Mistake Pet Gatekeeper Boss) + Seasons, Tiered Leagues & Kind Streaks", () => {
    it("mutates the Mistake Pet into an Expedition-Blocking Gatekeeper Boss at >= 5 mistakes, and shrinks it when defeated", async () => {
      // Seed 5 unresolved mistakes via /me/pets/mistake-boss/seed
      const seedRes = await fetch(`${baseUrl}/me/pets/mistake-boss/seed`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({ count: 5 }),
      });
      expect(seedRes.status).toBe(200);
      const seeded = (await seedRes.json()) as any;
      expect(seeded.mistakePet.unresolvedCount).toBeGreaterThanOrEqual(5);
      expect(seeded.mistakePet.stage).toBe("gatekeeper_boss");
      expect(seeded.mistakePet.blockingExpeditions).toBe(true);
      expect(seeded.masteryPet.weakened).toBe(true);
      expect(seeded.expeditionGuard.canStartExpedition).toBe(false);

      // Fight the Mistake Pet Gatekeeper Boss by answering the unresolved mistakes
      // the answer key never reaches the client
      expect(seeded.mistakePet.bossQuestions.every((q: any) => !("correctIndex" in q))).toBe(true);
      expect(seeded.mistakePet.bossQuestions.every((q: any) => !("hint" in q))).toBe(true);
      const call = async (method: string, path: string, body?: unknown) => {
        const r = await fetch(`${baseUrl}${path}`, { method, headers: { "content-type": "application/json", authorization: `Bearer ${studentToken}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
        return { status: r.status, body: (await r.json()) as any };
      };
      expect((await call("POST", "/me/pets/mistake-boss/fight", { answers: [0, 0, 0, 0, 0] })).status).toBe(410);
      const run = await playQuiz(call, stores.quizzes, { kind: "mistake_boss", ref: "mistakes" });
      expect(run.finish!.status).toBe(200);
      const fightBody = run.finish!.body;
      expect(fightBody.victory).toBe(true);
      expect(fightBody.resolvedMistakesCount).toBeGreaterThanOrEqual(5);
      expect(fightBody.trophyEarned).toBeTruthy();
      expect(fightBody.dualPets.mistakePet.blockingExpeditions).toBe(false);
      expect(fightBody.dualPets.mistakePet.stage).toBe("dormant");
      expect(fightBody.dualPets.expeditionGuard.canStartExpedition).toBe(true);
    });

    it("does not repair mistakes from wrong answers or a client-supplied count", async () => {
      await fetch(`${baseUrl}/pets/mistake-boss/seed`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({ count: 5 }),
      });
      const before = ((await (await fetch(`${baseUrl}/me/pets/dual`, { headers: { authorization: `Bearer ${studentToken}` } })).json()) as any);
      const questions = before.mistakePet.bossQuestions ?? [];
      expect(questions.every((q: any) => !("correctIndex" in q))).toBe(true);
      const call = async (method: string, path: string, body?: unknown) => {
        const r = await fetch(`${baseUrl}${path}`, { method, headers: { "content-type": "application/json", authorization: `Bearer ${studentToken}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
        return { status: r.status, body: (await r.json()) as any };
      };
      const run = await playQuiz(call, stores.quizzes, { kind: "mistake_boss", ref: "mistakes" }, 0);
      const res = { json: async () => run.finish!.body };
      const body = (await res.json()) as any;
      expect(body.resolvedMistakesCount).toBe(0);
      expect(body.victory).toBe(false);
      expect(body.trophyEarned).toBeNull();
    });

    it("no open mistakes → no boss to farm", async () => {
      const call = async (method: string, path: string, body?: unknown) => {
        const r = await fetch(`${baseUrl}${path}`, { method, headers: { "content-type": "application/json", authorization: `Bearer ${studentToken}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
        return { status: r.status, body: (await r.json()) as any };
      };
      // repair everything that is open, then there is nothing left to fight
      for (let i = 0; i < 3; i++) await playQuiz(call, stores.quizzes, { kind: "mistake_boss", ref: "mistakes" });
      const s = await call("POST", "/quiz/start", { kind: "mistake_boss", ref: "mistakes" });
      expect(s.status).toBe(409);
      expect(s.body.error).toBe("NO_MISTAKES");
    });

    it("manages 8-week Seasons, Skill-Tiered Leagues, and Kind Streaks (4 days/week + Connectivity Shield + Commute Micro-Quests)", async () => {
      expect(resolveLeagueTier(2).tierId).toBe("novice");
      expect(resolveLeagueTier(5).tierId).toBe("apprentice");
      expect(resolveLeagueTier(8).tierId).toBe("adept");
      expect(resolveLeagueTier(12).tierId).toBe("master");

      const seasonRes = await fetch(`${baseUrl}/me/season`, {
        headers: { authorization: `Bearer ${studentToken}` },
      });
      expect(seasonRes.status).toBe(200);
      const seasonBody = (await seasonRes.json()) as any;
      expect(seasonBody.season.durationWeeks).toBe(8);
      expect(seasonBody.kindStreak.weeklyTargetDays).toBe(4);
      expect(seasonBody.kindStreak.commuteQuests).toHaveLength(3);

      // Complete a 5-15 min Commute Micro-Quest
      const qId = seasonBody.kindStreak.commuteQuests[1].id;
      const cqRes = await fetch(
        `${baseUrl}/me/season/commute-quest/${encodeURIComponent(qId)}/complete`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${studentToken}`,
          },
          body: JSON.stringify({}),
        },
      );
      expect(cqRes.status).toBe(200);
      const cqBody = (await cqRes.json()) as any;
      expect(cqBody.xpAwarded).toBeGreaterThan(0);

      // Activate Connectivity Shield ("Щит слабого интернета") so offline day never breaks streak
      const shieldRes = await fetch(`${baseUrl}/me/season/kind-streak/shield`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${studentToken}`,
        },
        body: JSON.stringify({ reasonRu: "Поездка в поезде без сети" }),
      });
      expect(shieldRes.status).toBe(200);
      const shieldBody = (await shieldRes.json()) as any;
      expect(shieldBody.shieldUsed).toBe(true);
      expect(shieldBody.kindStreak.connectivityShieldActiveToday).toBe(true);
    });
  });
});
