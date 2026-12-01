import type { GearVisuals, PortraitLook } from "./heroart";

export type CoreBattleAction = "attack" | "defense" | "support" | "move";
export type QuestionType =
  | "truefalse" | "choice2" | "choice3" | "choice4" | "choice5" | "choice6"
  | "freetext" | "fixerror" | "solve" | "riddle";

export interface CardCompatibility {
  kind: "universal" | "specialized";
  actions: string[];
}

export interface HandCard {
  id: string;
  unitId: string;
  courseId?: string;
  title: string;
  rarity: string;
  mastery?: number;
  comboReady?: boolean;
  keyId?: string;
  signature?: string;
  issuedAt?: number;
  evidenceHash?: string;
  artSvg?: string;
  templateId?: string;
  type?: string;
  activationLevel: number;
  maxLevel?: number;
  questionType: QuestionType;
  power?: number;
  shield?: number;
  heal?: number;
  staminaCost?: number;
  conditions?: { kind: string; value: number }[];
  activationFailure?: string | null;
  rider?: "scout" | "summon" | null;
  action?: CoreBattleAction;
  compatibility?: CardCompatibility;
  resting: boolean;
  failureStreak: number;
}

export interface CardQuestion {
  cardId: string;
  level: number;
  type: QuestionType;
  prompt: string;
  options?: string[];
  wrongExample?: string;
  hint?: string;
}

export interface TeamHeroLook extends PortraitLook {
  item: null;
  expression: string;
  params: NonNullable<PortraitLook["params"]> & { voicePitch: number };
}

export interface TeamHeroAppearance {
  name: string;
  look: TeamHeroLook;
  gear: GearVisuals;
  updatedByName: string;
  updatedAt: number;
}

export type TeamHeroGearSlot = "head" | "armor" | "cloak" | "main" | "off";

export interface TeamReserveEntry {
  entryId: string;
  ownerName: string;
  own: boolean;
  status: "available" | "awaiting_owner" | "used";
  activationFailure: string | null;
  card: HandCard | null;
}

export interface TeamBattleState {
  cohesion: number;
  cohesionMax: number;
  reserveCost: number;
  rescueWindowMs: number;
  hero: TeamHeroAppearance;
  gearOptions: Record<TeamHeroGearSlot, string[]>;
  reserve: TeamReserveEntry[];
}

export interface OwnerRescueState {
  id: string;
  action: CoreBattleAction;
  level: number;
  question: CardQuestion;
  actorName: string;
  expiresAt: number;
  remainingMs: number;
}

export interface ActivationWaitState {
  id: string;
  ownerName: string;
  expiresAt: number;
  remainingMs: number;
}
