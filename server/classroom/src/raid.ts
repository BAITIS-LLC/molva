// raid.ts — V-10 «Битва с боссом курса» (docs/design/game/RAID-HOMEWORK.md).
// Turn-based, self-paced co-op battle: every IN-2 class team fights its own
// instance of the course boss inside a window of days; a student without a
// team goes with the labelled AI companions. JRPG roles turn help into study:
// every support action costs the helper a correct answer of their own.
//
// Invariants (enforced here + in the routes):
//  - all maths on the server (damage, stamina + daily refill in the school's
//    timezone, shields, phases 66/33, victory); the client only asks;
//  - the correct option never leaves the server (questions keep a MAC);
//  - one open question per student; answering anything else → 409;
//  - no rankings: the battle log is team-internal, never shows damage per
//    person, only who did what kind of action; "contributed" is yes/no;
//  - no losers: closing the window makes the boss retreat — progress stays.

import { createHash } from "node:crypto";
import { creatureById } from "./creatures";
import type { TeamCardState } from "./team-cards";
import type { TeamHeroAppearance } from "./team-hero";

import { validateCrawlerLevel, isBossBattleMode, type BossBattleMode, type CrawlerPosition } from '@saitory/lesson-format';
export const RAID_ROLES = ["healer", "guardian", "scout", "sage"] as const;
export type RaidRole = (typeof RAID_ROLES)[number];
export const isRaidRole = (x: unknown): x is RaidRole => (RAID_ROLES as readonly string[]).includes(x as string);
export const MAX_STAMINA = 3;
export const HP_PER_MEMBER = 6;
export const SOLO_HP = 12; // the student + AI companions
export const MAX_QUESTIONS = 60;
export const HAND_SIZE = 4; // cards drawn into the battle hand
/** How many party actions pass between boss attacks. */
export const BOSS_ATTACK_EVERY = 4;
/** Hits that break a weak zone, and the damage multiplier a hit into a zone gets. */
export const ZONE_HP = 2;
export const ZONE_DAMAGE_MULTIPLIER = 2;
export const MAX_ZONES = 3;

export interface RaidQuestion {
  id: string; prompt: string; options: string[];
  mac: string;                     // MAC of the correct option index — the index itself is never stored in clear
  hard: boolean;                   // 2 damage
  lessonOrdinal: number | null;    // phase topic + the hint card target
  lessonId: string | null;
  source: "quiz" | "moment" | "teacher";
}
export interface Raid {
  id: string; schoolId: string; classId: string; courseId: string;
  creatureId: string; bossName: string; title: string;
  opensAt: number; closesAt: number;
  questions: RaidQuestion[];
  createdByUserId: string; createdAt: number;
  battleMode?: BossBattleMode;
  crawlerLevel?: import("@saitory/lesson-format").CrawlerLevel;
  /** One visible teacher ward per raid; future members receive it on joining. */
  teacherWardUsedAt?: number;
  /** Hint timestamps let parties formed later receive earlier teacher signals. */
  teacherHints?: number[];
  /** When set, later questions are hard and attacks deal 1 damage. */
  challengeAt?: number;
}
/** A weak point on the boss body: a real course topic the party can aim at.
 *  Hitting it asks a harder question but pays double damage; enough hits break it. */
export interface BossZone {
  id: string;
  lessonId: string | null;
  title: string;
  /** hits landed so far */
  hits: number;
  /** hits needed to break it */
  hp: number;
}
export interface RaidParty {
  raidId: string; partyKey: string; hpMax: number; hp: number; wonAt: number | null; rewardedUserIds: string[];
  teamCards?: TeamCardState;
  teamHero?: TeamHeroAppearance;
  crawlerPosition?: CrawlerPosition;
  tower?: import("@saitory/lesson-format").TowerState;
  /** 2–3 weak points, created on the first view and shared by the party */
  zones?: BossZone[];
  /** party actions taken — drives the boss's counter-attack rhythm */
  actions?: number;
  /** set by the last card answer when it hit or broke a weak point */
  zoneBreak?: { id: string; broken: boolean };
}
export interface OpenQuestion {
  qid: string; action: "attack" | "support" | "role" | "boss"; target: string | null;
  hidden: number | null; hintLessonId: string | null; at: number; challenge?: boolean;
  /** the weak point this attack is aimed at (attack action only) */
  zoneId?: string | null;
}
export interface RaidMember {
  raidId: string; userId: string; partyKey: string;
  role: RaidRole; roleDay: string;
  stamina: number; staminaDay: string;
  shield: boolean; scoutNext: boolean; sageNext: boolean;
  teacherWardGrantedAt?: number;
  cardUses?: Record<string, number>;
  open: OpenQuestion | null;
  acted: boolean;
  seen: string[];                  // last answered question ids (avoid repeats)
  // A2: Curriculum Sequence Combo tracking
  lastPlayedUnitId?: string | null;
  comboChainCount?: number;
  ultimateCharge?: number;
  /** Per-raid contribution, used to award personal trophies on victory. */
  stats?: RaidMemberStats;
  /** The boss turned on this member: their next question is the boss's, and a
   *  wrong answer costs a heart (stamina) instead of being a harmless miss. */
  bossDue?: boolean;
  /** Boss attacks this member has already repelled. */
  bossRepelled?: number;
  /** Study strike (raid-study.ts): the open reading task, and the own-action count at the last one. */
  study?: import("./raid-study").OpenStudy | null;
  lastStudyAt?: number;
}
export interface RaidMemberStats { damage: number; supports: number; misses: number; actions: number }
export type LogKind = "study" | "hit" | "miss" | "heal" | "shield" | "scout" | "sage" | "item" | "phase" | "victory" | "companion" | "summon";
export interface RaidLogEntry { raidId: string; partyKey: string; at: number; kind: LogKind; actor: string | null; target: string | null; detail?: string }

/** V-card battle deck state — one per (raid, student). All card ids (not objects)
 *  so shuffling/drawing is cheap; the actual cards live in the collection store. */
export interface DeckState { raidId: string; userId: string; deck: string[]; hand: string[]; discard: string[] }

export interface RaidStore {
  putRaid(r: Raid): void; raidById(id: string): Raid | undefined; raidsOfClass(classId: string): Raid[];
  party(raidId: string, key: string): RaidParty | undefined; putParty(p: RaidParty): void; partiesOf(raidId: string): RaidParty[];
  member(raidId: string, userId: string): RaidMember | undefined; putMember(m: RaidMember): void; membersOf(raidId: string, key: string): RaidMember[];
  addLog(e: RaidLogEntry): void; logOf(raidId: string, key: string): RaidLogEntry[];
  deck(raidId: string, userId: string): DeckState | undefined; putDeck(d: DeckState): void;
  summons(raidId: string, partyKey: string): string[]; addSummon(raidId: string, partyKey: string, creatureName: string): void;
}
export function memRaidStore(): RaidStore {
  const raids = new Map<string, Raid>(), parties = new Map<string, RaidParty>(), members = new Map<string, RaidMember>();
  const decks = new Map<string, DeckState>(), summonMap = new Map<string, string[]>();
  const log: RaidLogEntry[] = [];
  return {
    putRaid: (r) => void raids.set(r.id, r),
    raidById: (id) => raids.get(id),
    raidsOfClass: (c) => [...raids.values()].filter((r) => r.classId === c).sort((a, b) => a.createdAt - b.createdAt),
    party: (r, k) => parties.get(`${r}|${k}`),
    putParty: (p) => void parties.set(`${p.raidId}|${p.partyKey}`, p),
    partiesOf: (r) => [...parties.values()].filter((p) => p.raidId === r),
    member: (r, u) => members.get(`${r}|${u}`),
    putMember: (m) => void members.set(`${m.raidId}|${m.userId}`, m),
    membersOf: (r, k) => [...members.values()].filter((m) => m.raidId === r && m.partyKey === k),
    addLog: (e) => void log.push(e),
    logOf: (r, k) => log.filter((e) => e.raidId === r && e.partyKey === k),
    deck: (r, u) => decks.get(`${r}|${u}`),
    putDeck: (d) => void decks.set(`${d.raidId}|${d.userId}`, d),
    summons: (r, k) => summonMap.get(`${r}|${k}`) ?? [],
    addSummon: (r, k, name) => { const cur = summonMap.get(`${r}|${k}`) ?? []; cur.push(name); summonMap.set(`${r}|${k}`, cur); },
  };
}

// ---- answers: MAC of (raid, question, index) ---------------------------------
export const answerMac = (raidId: string, qid: string, index: number) =>
  createHash("sha256").update(`raid1|${raidId}|${qid}|${index}`).digest("hex");
export const isCorrect = (raidId: string, q: RaidQuestion, index: number) =>
  Number.isInteger(index) && index >= 0 && index < q.options.length && answerMac(raidId, q.id, index) === q.mac;
export const correctIndex = (raidId: string, q: RaidQuestion): number =>
  q.options.findIndex((_, i) => answerMac(raidId, q.id, i) === q.mac);

/** Validate + build a raid. Pool questions come with their correct index (server-side, from packages);
 *  teacher questions too — both are stored only as MACs. */
export function makeRaid(
  i: { id: string; schoolId: string; classId: string; courseId: string; creatureId: string; title: string; opensAt: number; closesAt: number; createdByUserId: string; now: number; battleMode?: unknown; crawlerLevel?: unknown },
  qs: { id: string; prompt: string; options: string[]; correct: number; hard?: boolean; lessonOrdinal?: number | null; lessonId?: string | null; source: RaidQuestion["source"] }[],
): Raid | { error: string } {
  const c = creatureById(i.creatureId);
  if(i.battleMode!==undefined&&!isBossBattleMode(i.battleMode))return {error:'BAD_BATTLE_MODE'};
  if(i.crawlerLevel!==undefined&&!validateCrawlerLevel(i.crawlerLevel))return {error:'BAD_CRAWLER_LEVEL'};
  if (!c) return { error: "BAD_CREATURE" };
  if (!Number.isFinite(i.opensAt) || !Number.isFinite(i.closesAt) || i.closesAt <= i.opensAt || i.closesAt <= i.now) return { error: "BAD_WINDOW" };
  const good = qs.filter((q) => q.prompt?.trim() && Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 6
    && Number.isInteger(q.correct) && q.correct >= 0 && q.correct < q.options.length).slice(0, MAX_QUESTIONS);
  if (!good.length) return { error: "NO_QUESTIONS" };
  return {
    id: i.id, schoolId: i.schoolId, classId: i.classId, courseId: i.courseId, creatureId: c.id, bossName: c.name,
    title: (i.title?.trim() || c.name).slice(0, 120), opensAt: i.opensAt, closesAt: i.closesAt,
    questions: good.map((q) => ({
      id: q.id, prompt: q.prompt.trim().slice(0, 400), options: q.options.map((o) => String(o).slice(0, 160)),
      mac: answerMac(i.id, q.id, q.correct), hard: !!q.hard, lessonOrdinal: q.lessonOrdinal ?? null, lessonId: q.lessonId ?? null, source: q.source,
    })),
    createdByUserId: i.createdByUserId, createdAt: i.now,
    battleMode: i.battleMode ?? 'fighting',
    ...(i.crawlerLevel?{crawlerLevel:structuredClone(i.crawlerLevel)}:{}),
  };
}

export const isOpen = (r: Raid, now: number) => now >= r.opensAt && now < r.closesAt;
export const phaseOf = (p: RaidParty): 1 | 2 | 3 => (p.hp / p.hpMax > 2 / 3 ? 1 : p.hp / p.hpMax > 1 / 3 ? 2 : 3);

/** Daily refill: a new school day restores full stamina (no gacha timers, no buying). */
export function refill(m: RaidMember, today: string): RaidMember {
  if (m.staminaDay !== today) { m.stamina = MAX_STAMINA; m.staminaDay = today; }
  return m;
}
export function newMember(raidId: string, userId: string, partyKey: string, today: string): RaidMember {
  return {
    raidId, userId, partyKey, role: "healer", roleDay: "", stamina: MAX_STAMINA, staminaDay: today,
    shield: false, scoutNext: false, sageNext: false, open: null, acted: false, seen: [],
    lastPlayedUnitId: null, comboChainCount: 0, ultimateCharge: 0,
  };
}
export const hpFor = (memberCount: number, solo: boolean) => (solo ? SOLO_HP : Math.max(1, memberCount) * HP_PER_MEMBER);

/** Pick a question for the current phase: phase 1 → first third of the course
 *  lessons, 2 → middle, 3 → last third (teacher questions without a lesson are
 *  always eligible); avoid the student's recent questions. `rnd` is injectable. */
export function pickQuestion(r: Raid, p: RaidParty, m: RaidMember, lessonCount: number, rnd: () => number = Math.random): RaidQuestion {
  const ph = phaseOf(p);
  const third = Math.max(1, Math.ceil(Math.max(1, lessonCount) / 3));
  const inPhase = (q: RaidQuestion) => q.lessonOrdinal === null || (q.lessonOrdinal > (ph - 1) * third && q.lessonOrdinal <= ph * third);
  const fresh = (q: RaidQuestion) => !m.seen.includes(q.id);
  const pools = [r.questions.filter((q) => inPhase(q) && fresh(q)), r.questions.filter(fresh), r.questions.filter(inPhase), r.questions];
  const pool = pools.find((x) => x.length)!;
  return pool[Math.floor(rnd() * pool.length) % pool.length]!;
}

/** Scout's effect: one WRONG option index to hide (never the right one). */
export function wrongOptionToHide(r: Raid, q: RaidQuestion, rnd: () => number = Math.random): number | null {
  const right = correctIndex(r.id, q);
  const wrong = q.options.map((_, i) => i).filter((i) => i !== right);
  return wrong.length > 1 ? wrong[Math.floor(rnd() * wrong.length) % wrong.length]! : null; // never leave just the answer
}

export interface AnswerOutcome {
  correct: boolean; damage: number; staminaLost: boolean; shieldUsed: boolean; phaseChanged: boolean;
  victory: boolean; rightIndex: number;
  /** a weak zone this answer hit or broke */
  zoneId?: string | null; zoneBroken?: boolean; zoneHits?: number;
  /** this answer was the boss's own attack */
  bossAttack?: boolean; bossRepelled?: boolean;
  /** the next action belongs to the boss */
  bossNext?: boolean;
}

/** How many weak points a boss exposes at this size: 2 for a solo party, 3 for a team. */
export const zoneCountFor = (p: RaidParty) => (p.hpMax > SOLO_HP ? MAX_ZONES : 2);

/** Build the party's weak points from the raid's own topics. Pure. Deterministic
 *  per raid+party so every member sees the same body. */
/** A seeded generator, so a party's body is the same however often it is rebuilt. */
const zoneRng = (seed: string): (() => number) => {
  let n = 0;
  return () => parseInt(createHash("sha256").update(`${seed}|${n++}`).digest("hex").slice(0, 8), 16) / 0x100000000;
};

export function makeZones(r: Raid, p: RaidParty, lessonTitles: { lessonId: string | null; title: string }[], rnd: () => number = zoneRng(`zones|${r.id}|${p.partyKey}`)): BossZone[] {
  const want = zoneCountFor(p);
  const topics = lessonTitles.filter((t) => t.title.trim());
  const out: BossZone[] = [];
  const used = new Set<string>();
  // prefer distinct real lessons; a topic only repeats when the course is tiny
  const pool = [...topics];
  for (let i = 0; i < want && pool.length; i++) {
    const idx = Math.floor(rnd() * pool.length) % pool.length;
    const t = pool.splice(idx, 1)[0]!;
    const key = t.lessonId ?? t.title;
    if (used.has(key) && topics.length > want) { i--; continue; }
    used.add(key);
    out.push({ id: `z${out.length + 1}:${createHash("sha256").update(`zone|${r.id}|${p.partyKey}|${i}`).digest("hex").slice(0, 8)}`, lessonId: t.lessonId, title: t.title, hits: 0, hp: ZONE_HP });
  }
  return out;
}

/** The zone an attack without an explicit target lands on: the first unbroken one. */
export const openZone = (p: RaidParty): BossZone | null => (p.zones ?? []).find((z) => z.hits < z.hp) ?? null;

/** Card damage by activation level: L1-3 → 2, L4-6 → 3, L7-9 → 4, L10 → 5.
 *  Any card always beats a plain attack (1). */
export const cardDamageForLevel = (level: number): number => {
  const lvl = Math.min(MAX_ACTIVATION_LEVEL, Math.max(1, level));
  if (lvl >= 10) return 5;
  if (lvl >= 7) return 4;
  if (lvl >= 4) return 3;
  return 2;
};
export const MAX_ACTIVATION_LEVEL = 10;

/** Is the boss due to strike: every BOSS_ATTACK_EVERY party actions, and only
 *  while it is still standing. The member who just acted does not pay for it —
 *  the next person the boss turns to is the one who must answer. */
export const bossAttackDue = (p: RaidParty): boolean =>
  p.wonAt === null && (p.actions ?? 0) > 0 && (p.actions ?? 0) % BOSS_ATTACK_EVERY === 0;

/** Pick whose turn the boss's question is: a member who has acted and is not
 *  already holding the boss's question, rotating ties by index. Pure. */
export function bossTarget(members: RaidMember[]): RaidMember | null {
  const ready = members.filter((m) => m.acted && !m.bossDue);
  if (!ready.length) return null;
  return [...ready].sort((a, b) => (a.bossRepelled ?? 0) - (b.bossRepelled ?? 0))[0]!;
}

/** Apply an answer to the open question. Mutates member/party/target; returns the outcome. */
export function applyAnswer(r: Raid, p: RaidParty, m: RaidMember, target: RaidMember | null, q: RaidQuestion, answer: number, now: number): AnswerOutcome {
  const correct = isCorrect(r.id, q, answer);
  const phaseBefore = phaseOf(p);
  let damage = 0, staminaLost = false, shieldUsed = false;
  const open = m.open!;
  const action = open.action;
  const challenge = !!open.challenge;
  m.open = null;
  m.acted = true;
  m.seen = [...m.seen.filter((x) => x !== q.id), q.id].slice(-12);
  const supportive = correct && (action === "support" || (action === "role" && m.role !== "sage"));
  const out: AnswerOutcome = { correct, damage: 0, staminaLost: false, shieldUsed: false, phaseChanged: false, victory: false, rightIndex: correctIndex(r.id, q) };

  if (action === "boss") {
    // The boss's own attack: a correct answer repels it, a wrong one costs a heart.
    m.bossDue = false;
    m.bossRepelled = (m.bossRepelled ?? 0) + 1;
    if (correct) {
      out.bossAttack = true; out.bossRepelled = true;
    } else if (m.shield) {
      m.shield = false; out.bossAttack = true; out.shieldUsed = true;
    } else {
      m.stamina = Math.max(0, m.stamina - 1);
      out.bossAttack = true; out.staminaLost = true;
    }
    recordContribution(m, { support: false, miss: !correct });
    out.phaseChanged = phaseOf(p) !== phaseBefore;
    out.victory = p.wonAt === null && p.hp === 0;
    return out;
  }

  if (correct) {
    if (action === "attack" && p.wonAt === null) {
      // Aiming at a weak point asks a harder question and pays double damage.
      const zone = (p.zones ?? []).find((z) => z.id === open.zoneId && z.hits < z.hp) ?? null;
      const aimed = !!zone;
      damage = aimed ? ZONE_DAMAGE_MULTIPLIER : (challenge ? 1 : q.hard ? 2 : 1);
      p.hp = Math.max(0, p.hp - damage);
      if (zone) {
        zone.hits += 1;
        out.zoneId = zone.id;
        out.zoneHits = zone.hits;
        out.zoneBroken = zone.hits >= zone.hp;
        // breaking the zone also charges the party ultimate faster
        m.ultimateCharge = Math.min(100, (m.ultimateCharge ?? 0) + 20);
      }
    }
    if (action === "role") {
      if (m.role === "healer") m.stamina = Math.min(MAX_STAMINA, m.stamina + 1);
      if (m.role === "guardian") m.shield = true;
      if (m.role === "scout") m.scoutNext = true;
      if (m.role === "sage" && p.wonAt === null) { damage = 1; p.hp = Math.max(0, p.hp - damage); }
    }
    if (action === "support" && target) {
      if (m.role === "healer") target.stamina = Math.min(MAX_STAMINA, target.stamina + 1);
      if (m.role === "guardian") target.shield = true;
      if (m.role === "scout") target.scoutNext = true;
      if (m.role === "sage") target.sageNext = true;
    }
  } else if (m.shield) { m.shield = false; shieldUsed = true; }
  else { m.stamina = Math.max(0, m.stamina - 1); staminaLost = true; }
  recordContribution(m, { damage, support: supportive, miss: !correct });
  p.actions = (p.actions ?? 0) + 1;
  const victory = p.wonAt === null && p.hp === 0;
  if (victory) p.wonAt = now;
  return {
    ...out,
    damage, staminaLost, shieldUsed,
    phaseChanged: phaseOf(p) !== phaseBefore, victory,
    ...(victory ? {} : { bossNext: bossAttackDue(p) }),
  };
}

// ---- trophies -------------------------------------------------------------
/** Add one action's contribution to the member's raid stats. */
export function recordContribution(m: RaidMember, c: { damage?: number; support?: boolean; miss?: boolean }): void {
  const s = m.stats ?? { damage: 0, supports: 0, misses: 0, actions: 0 };
  m.stats = {
    damage: s.damage + Math.max(0, c.damage ?? 0),
    supports: s.supports + (c.support ? 1 : 0),
    misses: s.misses + (c.miss ? 1 : 0),
    actions: s.actions + 1,
  };
}

export type PersonalTrophyKind = "breaker" | "anchor" | "flawless";
/** Wording lives on the client (i18n/skins, ADR-SKINS §3): the server keeps kind ids and i18n keys only. */
export const PERSONAL_TROPHIES: Record<PersonalTrophyKind, { titleKey: string; ruleKey: string }> = {
  breaker: { titleKey: "classroom.raid.trophy.breaker.title", ruleKey: "classroom.raid.trophy.breaker.rule" },
  anchor: { titleKey: "classroom.raid.trophy.anchor.title", ruleKey: "classroom.raid.trophy.anchor.rule" },
  flawless: { titleKey: "classroom.raid.trophy.flawless.title", ruleKey: "classroom.raid.trophy.flawless.rule" },
};
export const FLAWLESS_MIN_ACTIONS = 3;

/** Who gets what when the boss falls.
 *  Team trophy: every member who acted. Personal trophies: top damage and top
 *  support (ties share the trophy; a zero score earns nothing) and every member
 *  with no misses across FLAWLESS_MIN_ACTIONS+ actions. Pure. */
export function planRaidTrophies(members: RaidMember[]): { team: string[]; personal: { userId: string; kind: PersonalTrophyKind }[] } {
  const acted = members.filter((m) => m.acted);
  const personal: { userId: string; kind: PersonalTrophyKind }[] = [];
  const top = (score: (m: RaidMember) => number, kind: PersonalTrophyKind) => {
    const best = Math.max(0, ...acted.map(score));
    if (best <= 0) return;
    for (const m of acted) if (score(m) === best) personal.push({ userId: m.userId, kind });
  };
  top((m) => m.stats?.damage ?? 0, "breaker");
  top((m) => m.stats?.supports ?? 0, "anchor");
  for (const m of acted) {
    const s = m.stats;
    if (s && s.misses === 0 && s.actions >= FLAWLESS_MIN_ACTIONS) personal.push({ userId: m.userId, kind: "flawless" });
  }
  return { team: acted.map((m) => m.userId), personal };
}

// ---- V-card deck helpers -----------------------------------------------------
/** Fisher–Yates shuffle (deterministic if rnd is seeded). */
export function shuffle<T>(arr: T[], rnd: () => number = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Build a fresh deck from all the student's course card ids, shuffled, then
 *  draw HAND_SIZE into the hand. If the student has no cards, the deck is empty. */
export function buildDeck(raidId: string, userId: string, cardIds: string[], rnd: () => number = Math.random): DeckState {
  const shuffled = shuffle(cardIds, rnd);
  const hand = shuffled.slice(0, HAND_SIZE);
  const deck = shuffled.slice(HAND_SIZE);
  return { raidId, userId, deck, hand, discard: [] };
}

/** Move the played card id from hand to discard, then refill the hand from the
 *  deck (reshuffling discard into deck if needed). When `restingIds` is supplied,
 *  awake (non-resting) cards are prioritised so resting cards don't lock the hand. */
export function playAndDraw(
  d: DeckState,
  playedCardId: string,
  rnd: () => number = Math.random,
  restingIds?: ReadonlySet<string>,
): DeckState {
  if (!d.hand.includes(playedCardId)) return d; // not in hand — ignore
  const hand = d.hand.filter((id) => id !== playedCardId);
  const discard = [...d.discard, playedCardId];
  let deck = [...d.deck];
  // refill up to HAND_SIZE
  while (hand.length < HAND_SIZE) {
    if (deck.length === 0) {
      if (discard.length === 0) break; // no more cards
      deck = shuffle(discard, rnd);
      discard.length = 0;
    }
    if (restingIds && restingIds.size > 0) {
      const awakeIdx = deck.findIndex((id) => !restingIds.has(id));
      if (awakeIdx >= 0) {
        const [picked] = deck.splice(awakeIdx, 1);
        hand.push(picked!);
        continue;
      }
      // If deck only has resting cards left, check if discard has any awake cards
      const discardAwakeIdx = discard.findIndex((id) => !restingIds.has(id));
      if (discardAwakeIdx >= 0) {
        const [picked] = discard.splice(discardAwakeIdx, 1);
        hand.push(picked!);
        continue;
      }
    }
    hand.push(deck.shift()!);
  }
  return { ...d, deck, hand, discard };
}

/** Reshuffle hand + deck + discard and draw a fresh HAND_SIZE hand. */
export function regroupDeck(d: DeckState, rnd: () => number = Math.random): DeckState {
  const all = shuffle([...d.hand, ...d.deck, ...d.discard], rnd);
  return {
    ...d,
    hand: all.slice(0, HAND_SIZE),
    deck: all.slice(HAND_SIZE),
    discard: [],
  };
}

// ---- A2: Curriculum Sequence Combos (Цепной резонанс знаний) -----------------

export interface CurriculumComboResult {
  comboTriggered: boolean;
  comboChainCount: number;
  comboBonusDamage: number;
  ultimateChargeGain: number;
  /** which combo fired; the words come from the client's skin (classroom.raid.combo.*) */
  synergy: "chain" | "surge" | null;
  lastPlayedUnitId: string;
}

/** Extract numeric ordinal suffix from a unitId/lessonId (e.g. "les-1" -> 1, "unit-2" -> 2, "c1-l3" -> 3). */
function extractUnitOrdinal(unitId: string): number | null {
  const m = /(\d+)(?!.*\d)/.exec(unitId);
  return m ? Number.parseInt(m[1]!, 10) : null;
}

/**
 * Determine if playing `nextUnitId` after `prevUnitId` forms a Curriculum Sequence Combo:
 * 1. Explicit curriculum lesson sequence: `nextUnitId` immediately follows `prevUnitId` (or is within +1..+2 steps forward in `courseUnitOrder`).
 * 2. Numeric suffix sequence: e.g. `les-1` → `les-2` or `u1` → `u2` (ordinal delta === +1).
 * 3. Same-course distinct progressive unit when `courseUnitOrder` has both and `idx(next) > idx(prev)` and `idx(next) - idx(prev) <= 2`.
 */
export function isCurriculumSequenceCombo(
  prevUnitId: string | null | undefined,
  nextUnitId: string,
  courseUnitOrder?: string[],
): boolean {
  if (!prevUnitId || !nextUnitId || prevUnitId === nextUnitId) return false;
  if (courseUnitOrder && courseUnitOrder.length >= 2) {
    const prevIdx = courseUnitOrder.indexOf(prevUnitId);
    const nextIdx = courseUnitOrder.indexOf(nextUnitId);
    if (prevIdx >= 0 && nextIdx > prevIdx && nextIdx - prevIdx <= 2) {
      return true;
    }
  }
  const prevOrd = extractUnitOrdinal(prevUnitId);
  const nextOrd = extractUnitOrdinal(nextUnitId);
  if (prevOrd !== null && nextOrd !== null && (nextOrd === prevOrd + 1 || nextOrd === prevOrd + 2)) {
    return true;
  }
  return false;
}

/**
 * Evaluate and advance a member's Curriculum Combo chain on a correct card activation.
 * - First card played starts chain at 1 (`comboTriggered: false`, `comboBonusDamage: 0`).
 * - Playing a card that follows the previous card in curriculum order triggers a combo (`comboChainCount >= 2`),
 *   dealing `+1` bonus true damage (`+2` at chain >= 3) and charging team ultimate (`+25` per combo).
 * - Playing an out-of-order card resets chain to 1 (`lastPlayedUnitId = currentUnitId`).
 * - Wrong answer resets chain to 0 and clears `lastPlayedUnitId`.
 */
export function resolveCurriculumCombo(
  member: RaidMember,
  currentUnitId: string,
  correct: boolean,
  courseUnitOrder?: string[],
): CurriculumComboResult {
  if (!correct) {
    member.lastPlayedUnitId = null;
    member.comboChainCount = 0;
    return {
      comboTriggered: false,
      comboChainCount: 0,
      comboBonusDamage: 0,
      ultimateChargeGain: 0,
      synergy: null,
      lastPlayedUnitId: "",
    };
  }
  const prev = member.lastPlayedUnitId ?? null;
  const prevChain = member.comboChainCount ?? 0;
  const isCombo = isCurriculumSequenceCombo(prev, currentUnitId, courseUnitOrder);
  if (isCombo) {
    const nextChain = Math.max(2, prevChain + 1);
    const bonusDmg = nextChain >= 3 ? 2 : 1;
    const ultGain = nextChain >= 3 ? 40 : 25;
    member.lastPlayedUnitId = currentUnitId;
    member.comboChainCount = nextChain;
    member.ultimateCharge = Math.min(100, (member.ultimateCharge ?? 0) + ultGain);
    return {
      comboTriggered: true,
      comboChainCount: nextChain,
      comboBonusDamage: bonusDmg,
      ultimateChargeGain: ultGain,
      synergy: nextChain >= 3 ? "surge" : "chain",
      lastPlayedUnitId: currentUnitId,
    };
  }
  member.lastPlayedUnitId = currentUnitId;
  member.comboChainCount = 1;
  member.ultimateCharge = Math.min(100, (member.ultimateCharge ?? 0) + 10);
  return {
    comboTriggered: false,
    comboChainCount: 1,
    comboBonusDamage: 0,
    ultimateChargeGain: 10,
    synergy: null,
    lastPlayedUnitId: currentUnitId,
  };
}
