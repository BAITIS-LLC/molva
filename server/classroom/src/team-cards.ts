import {
  CORE_BATTLE_ACTIONS,
  type BattleCardCompatibility,
  type BattleCardTemplate,
  type CoreBattleAction,
  type ResolvedBattleCardGrade,
} from "./battle-cards";
import type { UnitCard } from "./rpg";

export const OWNER_RESCUE_WINDOW_MS = 5_000;
export const RESERVE_DRAW_COST = 1;
export const MAX_TEAM_COHESION = 5;

export interface TeamReserveEntry {
  id: string;
  ownerUserId: string;
  sourceCardId: string;
  templateId?: string;
  status: "available" | "awaiting_owner" | "used";
}

export interface PendingOwnerRescue {
  id: string;
  entryId: string;
  actorUserId: string;
  ownerUserId: string;
  sourceCardId: string;
  action: CoreBattleAction;
  level: number;
  effect: ResolvedBattleCardGrade;
  compatibility: BattleCardCompatibility;
  createdAt: number;
  expiresAt: number;
}

export interface TeamCardState {
  cohesion: number;
  reserve: TeamReserveEntry[];
  pending: PendingOwnerRescue[];
  nextActivationId: number;
}

export interface TeamCardContribution {
  ownerUserId: string;
  cards: { card: UnitCard; template?: BattleCardTemplate | undefined }[];
}

export interface CardEffect {
  power: number;
  shield: boolean;
  heal: number;
  rider: "scout" | "summon" | null;
  scout: boolean;
}

export const battleActionForRole = (role: string): CoreBattleAction => {
  if (role === "sage") return "attack";
  if (role === "guardian") return "defense";
  if (role === "scout") return "move";
  return "support";
};

export const compatibilityOf = (template?: BattleCardTemplate): BattleCardCompatibility =>
  template?.compatibility ?? { kind: "universal", actions: [] };

export function cardSupportsAction(template: BattleCardTemplate | undefined, action: CoreBattleAction): boolean {
  if (!template) return true; // legacy knowledge cards remain playable in every old raid role
  const compatibility = compatibilityOf(template);
  return compatibility.kind === "universal" || compatibility.actions.includes(action);
}

export function roleCompatibilityFailure(template: BattleCardTemplate | undefined, action: CoreBattleAction): string | null {
  return cardSupportsAction(template, action) ? null : `ROLE_ACTION_REQUIRED_${action}`;
}

/** One temporary reference per participant. The original card never leaves its collection. */
export function buildTeamCardState(contributions: TeamCardContribution[], rnd: () => number = Math.random): TeamCardState {
  const reserve: TeamReserveEntry[] = [];
  for (const contribution of contributions) {
    const eligible = contribution.cards.filter(({ template }) => !template || (!template.archived && template.scenarios.includes("raid")));
    if (!eligible.length) continue;
    const picked = eligible[Math.floor(rnd() * eligible.length) % eligible.length]!;
    reserve.push({
      id: `reserve:${contribution.ownerUserId}:${picked.card.id}`,
      ownerUserId: contribution.ownerUserId,
      sourceCardId: picked.card.id,
      ...(picked.card.templateId ? { templateId: picked.card.templateId } : {}),
      status: "available",
    });
  }
  return { cohesion: 1, reserve, pending: [], nextActivationId: 1 };
}

/** Late joiners and participants who earn their first eligible card after the
 *  raid opened still contribute once. Existing available, pending or used
 *  entries are never replaced or duplicated. */
export function syncTeamCardReserve(
  state: TeamCardState | undefined,
  contributions: TeamCardContribution[],
  rnd: () => number = Math.random,
): TeamCardState {
  if (!state) return buildTeamCardState(contributions, rnd);
  const missing = contributions.filter((contribution) => !state.reserve.some((entry) => entry.ownerUserId === contribution.ownerUserId));
  if (!missing.length) return state;
  const additions = buildTeamCardState(missing, rnd).reserve;
  return additions.length ? { ...state, reserve: [...state.reserve, ...additions] } : state;
}

export function addTeamCohesion(state: TeamCardState, amount = 1): TeamCardState {
  return { ...state, cohesion: Math.min(MAX_TEAM_COHESION, Math.max(0, state.cohesion + Math.trunc(amount))) };
}

/** Lazy expiry is evaluated on every raid request; the server never trusts a browser timer. */
export function expireOwnerRescues(state: TeamCardState, now: number): TeamCardState {
  const expired = new Set(state.pending.filter((p) => p.expiresAt <= now).map((p) => p.id));
  if (!expired.size) return state;
  const expiredEntries = new Set(state.pending.filter((p) => expired.has(p.id)).map((p) => p.entryId));
  return {
    ...state,
    reserve: state.reserve.map((entry) => expiredEntries.has(entry.id) ? { ...entry, status: "used" } : entry),
    pending: state.pending.filter((p) => !expired.has(p.id)),
  };
}

export function pendingRescueForOwner(state: TeamCardState, ownerUserId: string, now: number): PendingOwnerRescue | undefined {
  return state.pending.find((p) => p.ownerUserId === ownerUserId && p.expiresAt > now);
}

export function pendingRescueForActor(state: TeamCardState, actorUserId: string, now: number): PendingOwnerRescue | undefined {
  return state.pending.find((p) => p.actorUserId === actorUserId && p.expiresAt > now);
}

export type ReserveAnswerResult =
  | { state: TeamCardState; rescue: PendingOwnerRescue }
  | { state: TeamCardState; rescue: null }
  | { error: string };

/** Spend cohesion only when the answer arrives. Several students may inspect a card,
 *  but only the first submitted answer can consume its temporary reserve copy. */
export function resolveReserveAnswer(
  state: TeamCardState,
  entryId: string,
  actorUserId: string,
  correct: boolean,
  details: {
    sourceCardId: string;
    action: CoreBattleAction;
    level: number;
    effect: ResolvedBattleCardGrade;
    compatibility: BattleCardCompatibility;
  },
  now: number,
): ReserveAnswerResult {
  const entry = state.reserve.find((candidate) => candidate.id === entryId);
  if (!entry) return { error: "NO_RESERVE_CARD" };
  if (entry.status !== "available") return { error: "RESERVE_UNAVAILABLE" };
  if (entry.ownerUserId === actorUserId) return { error: "OWN_RESERVE_CARD" };
  if (entry.sourceCardId !== details.sourceCardId) return { error: "RESERVE_CARD_MISMATCH" };
  if (state.cohesion < RESERVE_DRAW_COST) return { error: "NO_COHESION" };
  if (state.pending.some((p) => p.actorUserId === actorUserId)) return { error: "OPEN_CARD_ACTIVATION" };
  let next: TeamCardState = { ...state, cohesion: state.cohesion - RESERVE_DRAW_COST };
  if (correct) {
    next = addTeamCohesion({
      ...next,
      reserve: next.reserve.map((candidate) => candidate.id === entryId ? { ...candidate, status: "used" } : candidate),
    });
    return { state: next, rescue: null };
  }
  const rescue: PendingOwnerRescue = {
    id: `activation-${next.nextActivationId}`,
    entryId,
    actorUserId,
    ownerUserId: entry.ownerUserId,
    sourceCardId: entry.sourceCardId,
    action: details.action,
    level: details.level,
    effect: details.effect,
    compatibility: details.compatibility,
    createdAt: now,
    expiresAt: now + OWNER_RESCUE_WINDOW_MS,
  };
  next = {
    ...next,
    reserve: next.reserve.map((candidate) => candidate.id === entryId ? { ...candidate, status: "awaiting_owner" } : candidate),
    pending: [...next.pending, rescue],
    nextActivationId: next.nextActivationId + 1,
  };
  return { state: next, rescue };
}

export type OwnerRescueResult = { state: TeamCardState; correct: boolean } | { error: string; state?: TeamCardState };

export function resolveOwnerRescue(
  state: TeamCardState,
  activationId: string,
  ownerUserId: string,
  correct: boolean,
  now: number,
): OwnerRescueResult {
  const pending = state.pending.find((candidate) => candidate.id === activationId);
  if (!pending) return { error: "NO_RESCUE" };
  if (pending.ownerUserId !== ownerUserId) return { error: "NOT_CARD_OWNER" };
  if (pending.expiresAt <= now) return { error: "RESCUE_EXPIRED", state: expireOwnerRescues(state, now) } as OwnerRescueResult;
  let next: TeamCardState = {
    ...state,
    reserve: state.reserve.map((entry) => entry.id === pending.entryId ? { ...entry, status: "used" } : entry),
    pending: state.pending.filter((candidate) => candidate.id !== activationId),
  };
  if (correct) next = addTeamCohesion(next);
  return { state: next, correct };
}

const half = (value: number) => value > 0 ? Math.max(1, Math.floor(value / 2)) : 0;

/** Universal cards follow the current role; specialized cards use their authored
 *  grade values. Rescue suppresses riders and halves numeric effects. Indivisible
 *  universal defense and movement keep only their basic, weaker role action. */
export function cardEffectForAction(
  template: BattleCardTemplate | undefined,
  compatibility: BattleCardCompatibility,
  grade: ResolvedBattleCardGrade,
  action: CoreBattleAction,
  rescued = false,
): CardEffect {
  const universal = !!template && compatibility.kind === "universal";
  if (universal) {
    if (action === "defense") return { power: 0, shield: true, heal: 0, rider: null, scout: false };
    if (action === "move") return { power: 0, shield: false, heal: 0, rider: null, scout: true };
    if (action === "support") return { power: 0, shield: false, heal: rescued ? half(Math.max(1, grade.heal)) : Math.max(1, grade.heal), rider: null, scout: false };
    return { power: rescued ? half(grade.power) : grade.power, shield: false, heal: 0, rider: null, scout: false };
  }
  return {
    power: rescued ? half(grade.power) : grade.power,
    shield: !rescued && grade.shield > 0,
    heal: rescued ? half(grade.heal) : grade.heal,
    rider: rescued ? null : grade.rider,
    scout: false,
  };
}

export const allCoreBattleActions = (): CoreBattleAction[] => [...CORE_BATTLE_ACTIONS];
