// IN-7 «Питомцы знаний» (очередь 9, реш. 247): a pet is a knowledge unit of the
// course that GROWS as the student masters it — growth stages are read off the
// FSRS stability of that unit's review card, so "feeding" = reviewing the card.
// Boosts are small and study-only (extra hint, +10 % XP in the unit's own arc);
// never paid. No punishments: the pet never gets sick, never dies, never gets
// sad when lessons are skipped — it "rests"; there is no daily-care timer.

import type { ReviewCard } from "./gamify";

export type PetStage = "egg" | "baby" | "adult" | "legendary";
export const PET_STAGES: PetStage[] = ["egg", "baby", "adult", "legendary"];

/** FSRS stability is measured in days a memory survives; the stage ladder is
 * deliberately gentle — a week of recall hatches the egg, a month crowns it. */
export const stageFor = (stabilityDays: number): PetStage =>
  stabilityDays >= 30 ? "legendary" : stabilityDays >= 7 ? "adult" : stabilityDays >= 1 ? "baby" : "egg";

/** Study-only boosts unlocked per stage — nothing purchasable, nothing social. */
export const boostsOf = (stage: PetStage): string[] =>
  stage === "legendary" || stage === "adult" ? ["extra_hint", "xp_plus10"] : stage === "baby" ? ["extra_hint"] : [];

/** +10 % XP in the pet's own topic arc — applied to the review XP itself. */
export const feedBonusXp = (stage: PetStage, reviewXp: number): number =>
  stage === "adult" || stage === "legendary" ? Math.max(1, Math.round(reviewXp * 0.1)) : 0;

const PET_NAMES = ["Chintu", "Bulbul", "Sheru", "Moti", "Guddu", "Kiki", "Rani", "Toto"];
const hash = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
export const petName = (seed: string) => PET_NAMES[hash(seed) % PET_NAMES.length]!;

/** Look: procedural glyph by stage + seed hue, or model art when the school's
 * CARD_ART_MODEL_PATH slot is configured — model art is ALWAYS labelled. */
export const petArt = (seed: string, stage: PetStage, modelOn: boolean) =>
  modelOn
    ? { kind: "ai" as const, label: "AI picture", seed }
    : { kind: "procedural" as const, seed: hash(seed) % 360, glyph: { egg: "🥚", baby: "🐣", adult: "🦚", legendary: "🐉" }[stage] };

export interface Pet {
  id: string;                 // = review-card id
  cardId: string;
  courseId: string;
  lessonId: string;
  name: string;
  stage: PetStage;
  /** overdue for review → the pet naps (never sick/dead/sad — spec IN-7) */
  resting: boolean;
  stability: number;
  boosts: string[];
  art: ReturnType<typeof petArt>;
}

export const petOf = (rc: ReviewCard, now = new Date(), modelArt = false): Pet => {
  const stage = stageFor(rc.card.stability ?? 0);
  return {
    id: rc.id, cardId: rc.id, courseId: rc.courseId, lessonId: rc.lessonId,
    name: petName(rc.id), stage,
    resting: rc.card.due <= now,
    stability: rc.card.stability ?? 0,
    boosts: boostsOf(stage),
    art: petArt(rc.id, stage, modelArt),
  };
};
