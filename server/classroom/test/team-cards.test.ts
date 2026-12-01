import { describe, expect, it } from "vitest";
import type { BattleCardTemplate, ResolvedBattleCardGrade } from "../src/battle-cards";
import { unitCardDrop } from "../src/rpg";
import {
  addTeamCohesion,
  battleActionForRole,
  buildTeamCardState,
  cardEffectForAction,
  expireOwnerRescues,
  MAX_TEAM_COHESION,
  OWNER_RESCUE_WINDOW_MS,
  pendingRescueForActor,
  pendingRescueForOwner,
  resolveOwnerRescue,
  resolveReserveAnswer,
  roleCompatibilityFailure,
  syncTeamCardReserve,
} from "../src/team-cards";

const effect: ResolvedBattleCardGrade = {
  id: "grade-3", label: "Грейд 3", questionType: "freetext", power: 9, shield: 1, heal: 5, rider: "summon", maxLevel: 4,
};

const authored: BattleCardTemplate = {
  id: "template-team", scope: "course", courseId: "course-team", title: "Щит команды", description: "Командная карта",
  type: "knowledge", rarity: "rare", cover: "<svg xmlns=\"http://www.w3.org/2000/svg\"/>",
  compatibility: { kind: "specialized", actions: ["attack"] }, scenarios: ["raid"], conditions: [],
  parameters: { staminaCost: 0 }, grades: [effect], archived: false,
  createdByUserId: "teacher", createdAt: 0, updatedAt: 0, version: 1,
};

const contribution = (ownerUserId: string, suffixes: string[]) => ({
  ownerUserId,
  cards: suffixes.map((suffix) => ({
    card: { ...unitCardDrop(ownerUserId, "course-team", `lesson-${suffix}`, { id: suffix, title: `Тема ${suffix}` }), id: `card-${suffix}`, templateId: authored.id },
    template: authored,
  })),
});

const detailsFor = (state: ReturnType<typeof buildTeamCardState>, entryId: string) => {
  const entry = state.reserve.find((candidate) => candidate.id === entryId)!;
  return { sourceCardId: entry.sourceCardId, action: "attack" as const, level: 3, effect, compatibility: authored.compatibility };
};

describe("team card reserve", () => {
  it("adds exactly one eligible temporary card per participant without moving originals", () => {
    const contributions = [contribution("owner-a", ["a1", "a2"]), contribution("owner-b", ["b1"])];
    const state = buildTeamCardState(contributions, () => 0.75);
    expect(state.cohesion).toBe(1);
    expect(state.reserve).toHaveLength(2);
    expect(state.reserve.map((entry) => [entry.ownerUserId, entry.sourceCardId, entry.status])).toEqual([
      ["owner-a", "card-a2", "available"], ["owner-b", "card-b1", "available"],
    ]);
    expect(contributions[0]!.cards).toHaveLength(2);
    expect(state.pending).toEqual([]);
  });

  it("adds late participants and first cards without duplicating or replacing reserve entries", () => {
    const empty = buildTeamCardState([contribution("owner-a", [])]);
    const withFirstCard = syncTeamCardReserve(empty, [contribution("owner-a", ["a1"])], () => 0);
    expect(withFirstCard.reserve).toHaveLength(1);
    expect(withFirstCard.reserve[0]).toMatchObject({ ownerUserId: "owner-a", sourceCardId: "card-a1", status: "available" });
    const used = { ...withFirstCard, reserve: withFirstCard.reserve.map((entry) => ({ ...entry, status: "used" as const })) };
    const unchanged = syncTeamCardReserve(used, [contribution("owner-a", ["a2"]), contribution("owner-b", ["b1"])], () => 0);
    expect(unchanged.reserve).toHaveLength(2);
    expect(unchanged.reserve[0]).toMatchObject({ sourceCardId: "card-a1", status: "used" });
    expect(unchanged.reserve[1]).toMatchObject({ ownerUserId: "owner-b", sourceCardId: "card-b1" });
    expect(syncTeamCardReserve(unchanged, [contribution("owner-a", ["a3"]), contribution("owner-b", ["b2"])])).toBe(unchanged);
  });

  it("spends cohesion on a correct answer, marks the temporary entry used and rejects reuse", () => {
    const state = buildTeamCardState([contribution("owner", ["shared"])]);
    const entry = state.reserve[0]!;
    const outcome = resolveReserveAnswer(state, entry.id, "actor", true, detailsFor(state, entry.id), 1_000);
    if ("error" in outcome) throw new Error(outcome.error);
    expect(outcome.rescue).toBeNull();
    expect(outcome.state.cohesion).toBe(1); // one spent, one earned by the correct activation
    expect(outcome.state.reserve[0]?.status).toBe("used");
    expect(resolveReserveAnswer(outcome.state, entry.id, "actor", true, detailsFor(state, entry.id), 1_001)).toEqual({ error: "RESERVE_UNAVAILABLE" });
    expect(state.cohesion).toBe(1); // pure state transition
  });

  it("never spends cohesion for an owner using their own reserve card or for an empty meter", () => {
    const ownState = buildTeamCardState([contribution("owner", ["own"])]);
    const own = ownState.reserve[0]!;
    expect(resolveReserveAnswer(ownState, own.id, "owner", true, detailsFor(ownState, own.id), 1)).toEqual({ error: "OWN_RESERVE_CARD" });
    expect(ownState.cohesion).toBe(1);
    const empty = { ...ownState, cohesion: 0 };
    expect(resolveReserveAnswer(empty, own.id, "actor", true, detailsFor(ownState, own.id), 1)).toEqual({ error: "NO_COHESION" });
    expect(empty.cohesion).toBe(0);
  });

  it("opens exactly five seconds of owner rescue after a mistake and only the owner can answer", () => {
    const state = buildTeamCardState([contribution("owner", ["shared"])]);
    const entry = state.reserve[0]!;
    const outcome = resolveReserveAnswer(state, entry.id, "actor", false, detailsFor(state, entry.id), 2_000);
    if ("error" in outcome) throw new Error(outcome.error);
    const rescue = outcome.rescue!;
    expect(outcome.state.cohesion).toBe(0);
    expect(rescue.expiresAt - rescue.createdAt).toBe(OWNER_RESCUE_WINDOW_MS);
    expect(rescue.expiresAt).toBe(7_000);
    expect(outcome.state.reserve[0]?.status).toBe("awaiting_owner");
    expect(pendingRescueForOwner(outcome.state, "owner", 2_001)?.id).toBe(rescue.id);
    expect(pendingRescueForActor(outcome.state, "actor", 2_001)?.id).toBe(rescue.id);
    expect(resolveOwnerRescue(outcome.state, rescue.id, "actor", true, 2_100)).toEqual({ error: "NOT_CARD_OWNER" });

    const resolved = resolveOwnerRescue(outcome.state, rescue.id, "owner", true, 6_999);
    if ("error" in resolved) throw new Error(resolved.error);
    expect(resolved.correct).toBe(true);
    expect(resolved.state.cohesion).toBe(1);
    expect(resolved.state.reserve[0]?.status).toBe("used");
    expect(resolved.state.pending).toEqual([]);
    expect(resolveOwnerRescue(resolved.state, rescue.id, "owner", true, 7_000)).toEqual({ error: "NO_RESCUE" });
  });

  it("halves numeric rescue effects, suppresses riders and never changes the authored grade", () => {
    const applied = cardEffectForAction(authored, authored.compatibility, effect, "attack", true);
    expect(applied).toEqual({ power: 4, shield: false, heal: 2, rider: null, scout: false });
    expect(effect).toMatchObject({ power: 9, shield: 1, heal: 5, rider: "summon" });
  });

  it("owner mistakes have no extra penalty and the deadline is enforced inclusively", () => {
    const state = buildTeamCardState([contribution("owner", ["shared"])]);
    const entry = state.reserve[0]!;
    const first = resolveReserveAnswer(state, entry.id, "actor", false, detailsFor(state, entry.id), 0);
    if ("error" in first || !first.rescue) throw new Error("Rescue was not opened");
    const failed = resolveOwnerRescue(first.state, first.rescue.id, "owner", false, 4_999);
    if ("error" in failed) throw new Error(failed.error);
    expect(failed.correct).toBe(false);
    expect(failed.state.cohesion).toBe(0);
    expect(failed.state.reserve[0]?.status).toBe("used");

    const second = resolveReserveAnswer(state, entry.id, "actor", false, detailsFor(state, entry.id), 0);
    if ("error" in second || !second.rescue) throw new Error("Second rescue was not opened");
    const expired = resolveOwnerRescue(second.state, second.rescue.id, "owner", true, 5_000);
    expect(expired).toMatchObject({ error: "RESCUE_EXPIRED" });
    if (!("state" in expired) || !expired.state) throw new Error("Expired state was not returned");
    expect(expired.state.reserve[0]?.status).toBe("used");
    expect(expired.state.pending).toEqual([]);
    expect(expireOwnerRescues(second.state, 4_999)).toBe(second.state);
    expect(expireOwnerRescues(second.state, 5_000).reserve[0]?.status).toBe("used");
  });

  it("maps basic role actions, checks specialization and caps cohesion", () => {
    expect(["healer", "guardian", "scout", "sage"].map(battleActionForRole)).toEqual(["support", "defense", "move", "attack"]);
    expect(roleCompatibilityFailure(authored, "attack")).toBeNull();
    expect(roleCompatibilityFailure(authored, "defense")).toBe("ROLE_ACTION_REQUIRED_defense");
    const universal = { ...authored, compatibility: { kind: "universal" as const, actions: [] } };
    expect(roleCompatibilityFailure(universal, "move")).toBeNull();
    expect(cardEffectForAction(universal, universal.compatibility, effect, "defense").shield).toBe(true);
    expect(cardEffectForAction(universal, universal.compatibility, effect, "move").scout).toBe(true);
    expect(addTeamCohesion({ cohesion: MAX_TEAM_COHESION, reserve: [], pending: [], nextActivationId: 1 }).cohesion).toBe(MAX_TEAM_COHESION);
  });
});
