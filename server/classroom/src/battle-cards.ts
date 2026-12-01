import {
  ACTIVATION_LEVELS,
  cardArt,
  effectPower,
  hasRider,
  questionTypeForLevel,
  signUnitCard,
  unitCardDrop,
  type CardRarity,
  type CollectionStore,
  type QuestionType,
  type UnitCard,
} from "./rpg";
import type { AuthoredCardQuestion } from "./card-questions";

// Built-ins are editor suggestions, not a closed registry. New battle modes use
// the same card entity and declare their own string ids, tags and numeric values.
export const BATTLE_CARD_TYPES = ["attack", "defense", "support", "summon", "knowledge", "unit", "special", "weather"] as const;
export const BATTLE_CARD_SCENARIOS = ["raid", "dungeon", "dungeon_crawler", "duel", "roguelike", "deckbuilder", "expedition", "castle_siege", "gwent", "campaign", "training"] as const;
export const BATTLE_CARD_CONDITIONS = ["always", "boss_phase", "min_stamina", "min_grade", "uses_less_than"] as const;
export const BATTLE_CARD_RARITIES: CardRarity[] = ["common", "uncommon", "rare", "epic"];
export const CORE_BATTLE_ACTIONS = ["attack", "defense", "support", "move"] as const;

export type BattleCardType = string;
export type BattleCardScenario = string;
export type BattleCardConditionKind = string;
export type BattleCardScope = "global" | "course";
export type CoreBattleAction = (typeof CORE_BATTLE_ACTIONS)[number];
export type BattleCardCompatibilityKind = "universal" | "specialized";

export interface BattleCardCompatibility {
  kind: BattleCardCompatibilityKind;
  /** Specialized cards list their actions. Universal cards adapt to the current role. */
  actions: string[];
}

export interface BattleCardCondition {
  kind: BattleCardConditionKind;
  value: number;
}

export interface BattleCardParameters {
  staminaCost: number;
  /** Adapter-specific values such as siege_power or gwent_strength. */
  values?: Record<string, number>;
  /** Adapter-specific labels such as melee, ranged, hero or weather. */
  tags?: string[];
}

export interface BattleCardGrade {
  id: string;
  label: string;
  questionType: QuestionType;
  power: number;
  shield: number;
  heal: number;
  rider: "scout" | "summon" | null;
  values?: Record<string, number>;
  /** Optional real course question; solutions stay server-side in battle responses. */
  question?: AuthoredCardQuestion;
}

export interface BattleCardTemplate {
  id: string;
  scope: BattleCardScope;
  courseId: string | null;
  title: string;
  description: string;
  type: BattleCardType;
  rarity: CardRarity;
  cover: string;
  compatibility: BattleCardCompatibility;
  scenarios: BattleCardScenario[];
  conditions: BattleCardCondition[];
  parameters: BattleCardParameters;
  grades: BattleCardGrade[];
  archived: boolean;
  createdByUserId: string;
  createdAt: number;
  updatedAt: number;
  version: number;
}

export interface BattleCardStore {
  byId(id: string): BattleCardTemplate | undefined;
  all(): BattleCardTemplate[];
  put(card: BattleCardTemplate): void;
}

export function memBattleCardStore(): BattleCardStore {
  const cards = new Map<string, BattleCardTemplate>();
  return {
    byId: (id) => cards.get(id),
    all: () => [...cards.values()].sort((a, b) => a.title.localeCompare(b.title)),
    put: (card) => { cards.set(card.id, card); },
  };
}

const isOneOf = <T extends readonly string[]>(value: unknown, values: T): value is T[number] =>
  typeof value === "string" && (values as readonly string[]).includes(value);
const intIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";

export function defaultBattleCardGrades(): BattleCardGrade[] {
  return ACTIVATION_LEVELS.map((questionType, index) => {
    const level = index + 1;
    return {
      id: `grade-${level}`,
      label: `Grade ${level}`,
      questionType,
      power: effectPower(level),
      shield: level >= 7 && level <= 8 ? 1 : 0,
      heal: 0,
      rider: hasRider(level),
    };
  });
}

function validCover(cover: string): boolean {
  if (!cover || cover.length > 600_000) return false;
  if (/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=\r\n]+$/i.test(cover)) return true;
  if (!/^\s*<svg[\s>]/i.test(cover)) return false;
  // The two W3C namespace identifiers are not network requests. Every other
  // remote URL remains forbidden so a cover cannot track or load student data.
  const withoutNamespaces = cover.replace(/http:\/\/www\.w3\.org\/(?:2000\/svg|1999\/xlink)/gi, "");
  return !(/<\s*(?:script|foreignObject|iframe|object|embed)\b/i.test(withoutNamespaces)
    || /\son[a-z]+\s*=/i.test(withoutNamespaces)
    || /(?:javascript:|https?:\/\/)/i.test(withoutNamespaces));
}

export type BattleCardValidation =
  | { value: Omit<BattleCardTemplate, "id" | "createdByUserId" | "createdAt" | "updatedAt" | "version"> }
  | { error: string };

/** Validate the complete editor payload. Runtime rules never trust browser input. */
export function validateBattleCard(input: Record<string, unknown>): BattleCardValidation {
  const slug = (value: unknown) => text(value, 64).toLowerCase();
  const validSlug = (value: string) => /^[a-z][a-z0-9_.:-]{0,63}$/.test(value);
  const numericValues = (raw: unknown): Record<string, number> | null => {
    if (raw === undefined) return {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const entries = Object.entries(raw as Record<string, unknown>);
    if (entries.length > 30) return null;
    const out: Record<string, number> = {};
    for (const [key, value] of entries) {
      if (!validSlug(key) || !intIn(value, -9999, 9999)) return null;
      out[key] = value;
    }
    return out;
  };

  const title = text(input.title, 120);
  if (!title) return { error: "TITLE_REQUIRED" };
  const scope = input.scope === undefined ? "course" : input.scope;
  if (!isOneOf(scope, ["global", "course"] as const)) return { error: "BAD_SCOPE" };
  const courseId = scope === "course" ? text(input.courseId, 120) : null;
  if (scope === "course" && !courseId) return { error: "COURSE_REQUIRED" };
  const type = slug(input.type === undefined ? "knowledge" : input.type);
  if (!validSlug(type)) return { error: "BAD_CARD_TYPE" };
  const rarity = input.rarity === undefined ? "common" : input.rarity;
  if (!BATTLE_CARD_RARITIES.includes(rarity as CardRarity)) return { error: "BAD_RARITY" };

  const rawCompatibility = (input.compatibility && typeof input.compatibility === "object" ? input.compatibility : {}) as Record<string, unknown>;
  const compatibilityKind = rawCompatibility.kind === undefined ? "universal" : rawCompatibility.kind;
  if (!isOneOf(compatibilityKind, ["universal", "specialized"] as const)) return { error: "BAD_COMPATIBILITY" };
  const rawActions = compatibilityKind === "universal" ? [] : Array.isArray(rawCompatibility.actions) ? rawCompatibility.actions.map(slug) : [];
  if (compatibilityKind === "specialized" && (!rawActions.length || rawActions.length > 8 || rawActions.some((action) => !validSlug(action)))) return { error: "BAD_COMPATIBILITY" };
  const compatibility: BattleCardCompatibility = { kind: compatibilityKind, actions: [...new Set(rawActions)] };

  const rawScenarios = Array.isArray(input.scenarios) ? input.scenarios.map(slug) : ["raid"];
  if (!rawScenarios.length || rawScenarios.some((s) => !validSlug(s))) return { error: "BAD_SCENARIOS" };
  const scenarios = [...new Set(rawScenarios)];

  const rawCover = typeof input.cover === "string" ? input.cover : "";
  const cover = rawCover || cardArt(`template:${title.toLowerCase()}`, title, rarity as CardRarity);
  if (!validCover(cover)) return { error: "BAD_COVER" };

  const rawParameters = (input.parameters && typeof input.parameters === "object" ? input.parameters : {}) as Record<string, unknown>;
  const staminaCost = rawParameters.staminaCost === undefined ? 1 : rawParameters.staminaCost;
  if (!intIn(staminaCost, 0, 10)) return { error: "BAD_STAMINA_COST" };
  const parameterValues = numericValues(rawParameters.values);
  if (!parameterValues) return { error: "BAD_CUSTOM_VALUES" };
  const rawTags = rawParameters.tags === undefined ? [] : rawParameters.tags;
  if (!Array.isArray(rawTags) || rawTags.length > 20) return { error: "BAD_TAGS" };
  const tags = [...new Set(rawTags.map(slug))];
  if (tags.some((tag) => !validSlug(tag))) return { error: "BAD_TAGS" };

  const rawConditions = input.conditions === undefined ? [] : input.conditions;
  if (!Array.isArray(rawConditions) || rawConditions.length > 8) return { error: "BAD_CONDITIONS" };
  const conditions: BattleCardCondition[] = [];
  for (const raw of rawConditions) {
    if (!raw || typeof raw !== "object") return { error: "BAD_CONDITIONS" };
    const candidate = raw as Record<string, unknown>;
    const kind = slug(candidate.kind);
    if (!validSlug(kind)) return { error: "BAD_CONDITIONS" };
    const value = kind === "always" ? 0 : candidate.value;
    const known = (BATTLE_CARD_CONDITIONS as readonly string[]).includes(kind);
    const valid = kind === "always"
      || (kind === "boss_phase" && intIn(value, 1, 3))
      || (kind === "min_stamina" && intIn(value, 0, 10))
      || (kind === "min_grade" && intIn(value, 1, 50))
      || (kind === "uses_less_than" && intIn(value, 1, 99))
      || (!known && intIn(value, -9999, 9999));
    if (!valid) return { error: "BAD_CONDITIONS" };
    conditions.push({ kind, value: kind === "always" ? 0 : value as number });
  }

  const rawGrades = input.grades === undefined ? defaultBattleCardGrades() : input.grades;
  if (!Array.isArray(rawGrades) || rawGrades.length < 1 || rawGrades.length > 50) return { error: "BAD_GRADES" };
  const grades: BattleCardGrade[] = [];
  const gradeIds = new Set<string>();
  for (let index = 0; index < rawGrades.length; index++) {
    const raw = rawGrades[index];
    if (!raw || typeof raw !== "object") return { error: "BAD_GRADES" };
    const candidate = raw as Record<string, unknown>;
    const id = text(candidate.id, 64).replace(/[^a-zA-Z0-9_.:-]/g, "-") || `grade-${index + 1}`;
    if (gradeIds.has(id)) return { error: "DUPLICATE_GRADE_ID" };
    gradeIds.add(id);
    if (!isOneOf(candidate.questionType, ACTIVATION_LEVELS)) return { error: "BAD_QUESTION_TYPE" };
    if (!intIn(candidate.power, 0, 99) || !intIn(candidate.shield, 0, 1) || !intIn(candidate.heal, 0, 10)) return { error: "BAD_GRADE_EFFECT" };
    const rider = candidate.rider === null || candidate.rider === undefined || candidate.rider === "" ? null : candidate.rider;
    if (rider !== null && rider !== "scout" && rider !== "summon") return { error: "BAD_RIDER" };
    const values = numericValues(candidate.values);
    if (!values) return { error: "BAD_CUSTOM_VALUES" };
    let question: AuthoredCardQuestion | undefined;
    if (candidate.question !== undefined && candidate.question !== null) {
      if (typeof candidate.question !== "object" || Array.isArray(candidate.question)) return { error: "BAD_QUESTION" };
      const rawQuestion = candidate.question as Record<string, unknown>;
      const prompt = text(rawQuestion.prompt, 500);
      const hint = text(rawQuestion.hint, 500);
      if (!prompt) return { error: "BAD_QUESTION" };
      if (candidate.questionType === "truefalse" || candidate.questionType.startsWith("choice")) {
        const expected = candidate.questionType === "truefalse" ? 2 : Number(candidate.questionType.slice(6));
        if (!Array.isArray(rawQuestion.options)) return { error: "BAD_QUESTION_OPTIONS" };
        const options = rawQuestion.options.map((option) => text(option, 120));
        if (options.length !== expected || options.some((option) => !option) || new Set(options).size !== expected) return { error: "BAD_QUESTION_OPTIONS" };
        if (!intIn(rawQuestion.correctIndex, 0, expected - 1)) return { error: "BAD_QUESTION_ANSWER" };
        question = { prompt, options, correctIndex: rawQuestion.correctIndex, ...(hint ? { hint } : {}) };
      } else {
        const answer = text(rawQuestion.answer, 240);
        const wrongExample = text(rawQuestion.wrongExample, 500);
        if (!answer || (candidate.questionType === "fixerror" && !wrongExample)) return { error: "BAD_QUESTION_ANSWER" };
        question = { prompt, answer, ...(wrongExample ? { wrongExample } : {}), ...(hint ? { hint } : {}) };
      }
    }
    grades.push({
      id,
      label: text(candidate.label, 80) || `Grade ${index + 1}`,
      questionType: candidate.questionType,
      power: candidate.power,
      shield: candidate.shield,
      heal: candidate.heal,
      rider,
      values,
      ...(question ? { question } : {}),
    });
  }

  return {
    value: {
      scope,
      courseId,
      title,
      description: text(input.description, 1000),
      type,
      rarity: rarity as CardRarity,
      cover,
      compatibility,
      scenarios,
      conditions,
      parameters: { staminaCost, values: parameterValues, tags },
      grades,
      archived: input.archived === true,
    },
  };
}

export interface ResolvedBattleCardGrade extends BattleCardGrade {
  maxLevel: number;
}

export function resolveBattleCardGrade(template: BattleCardTemplate | undefined, level: number): ResolvedBattleCardGrade {
  if (!template?.grades.length) {
    const lvl = Math.max(1, level);
    return {
      id: `legacy-${lvl}`,
      label: `Grade ${lvl}`,
      questionType: questionTypeForLevel(lvl),
      power: effectPower(lvl),
      shield: lvl >= 7 && lvl <= 8 ? 1 : 0,
      heal: 0,
      rider: hasRider(lvl),
      maxLevel: ACTIVATION_LEVELS.length,
    };
  }
  const maxLevel = template.grades.length;
  const index = Math.min(maxLevel, Math.max(1, level)) - 1;
  return { ...template.grades[index]!, maxLevel };
}

export interface BattleCardActivationContext {
  bossPhase: number;
  stamina: number;
  grade: number;
  uses: number;
}

/** All conditions are ANDed, so scenario adapters can share the same rule engine. */
export function battleCardActivationFailure(template: BattleCardTemplate | undefined, ctx: BattleCardActivationContext): string | null {
  if (!template) return null;
  for (const condition of template.conditions) {
    if (condition.kind === "boss_phase" && ctx.bossPhase !== condition.value) return `BOSS_PHASE_${condition.value}`;
    if (condition.kind === "min_stamina" && ctx.stamina < condition.value) return `MIN_STAMINA_${condition.value}`;
    if (condition.kind === "min_grade" && ctx.grade < condition.value) return `MIN_GRADE_${condition.value}`;
    if (condition.kind === "uses_less_than" && ctx.uses >= condition.value) return "USES_EXHAUSTED";
  }
  return null;
}

/** Materialize shared definitions as personal progress cards without resetting mastery. */
export function syncBattleCardsForScenario(
  collection: CollectionStore,
  templates: BattleCardStore,
  userId: string,
  courseId: string,
  scenario: BattleCardScenario,
): void {
  for (const template of templates.all()) {
    if (template.archived || !template.scenarios.includes(scenario)) continue;
    if (template.scope === "course" && template.courseId !== courseId) continue;
    const unitId = `template:${template.id}:${courseId}`;
    const existing = collection.byUnit(userId, unitId);
    const base = unitCardDrop(userId, courseId, `template:${template.id}`, { id: unitId, title: template.title });
    const next: UnitCard = existing ? {
      ...existing,
      title: template.title,
      artSvg: template.cover,
      templateId: template.id,
      activationLevel: Math.min(Math.max(1, existing.activationLevel), template.grades.length),
    } : {
      ...base,
      title: template.title,
      rarity: template.rarity,
      artSvg: template.cover,
      templateId: template.id,
    };
    // the stored card differs in signed fields, so it is re-signed, not patched
    const changed = !existing || existing.title !== next.title || existing.artSvg !== next.artSvg
      || existing.templateId !== next.templateId || existing.activationLevel !== next.activationLevel
      || existing.rarity !== next.rarity;
    if (!changed) continue;
    // a card flagged by the integrity gate is never re-signed here
    if (existing?.integrity) continue;
    const sealed = signUnitCard(next, userId, Date.now(), {
      k: existing ? "template" : "drop", at: Date.now(), lvl: next.activationLevel ?? 1, m: next.mastery ?? 0, src: template.id,
    });
    if (existing) collection.replace(userId, sealed); else collection.add(userId, sealed);
  }
}
