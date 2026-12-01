/**
 * Ratings (ADR-RATINGS): three ratings, each with its own audience.
 *
 *  1. Personal growth — how much a learner grew over THEMSELVES. Ability is an
 *     Elo/Rasch estimate over server-graded, independent answers. Defences
 *     against sandbagging (answering badly at the start to "grow" later):
 *       - response time is measured by the server (question served → answer);
 *         answers faster than RAPID_GUESS_MS — or with no served question —
 *         are rapid guesses and carry no information, so they are ignored;
 *       - the baseline is floored by the hardest item answered correctly early
 *         on (someone who solves L8 cannot have an L1 baseline);
 *       - growth is compared only within a band of learners who started at a
 *         similar level, never against everyone.
 *  2. Missions — quality of completed missions, best attempt per mission, at
 *     most MISSIONS_PER_DAY counted per day (grinding does not win), older
 *     results decay.
 *  3. Teams — per mission a team scores the LOWEST verified individual
 *     contribution of its members, so one strong player cannot carry the rest.
 *
 * Visibility: learners see their own numbers, their band percentile and team
 * ranks (no other learner's name). Teachers see their course in full.
 * Sponsors see aggregates; names only for adults who opted into the talent
 * pool. Minors are never shown to sponsors by name.
 */

export interface AssessmentEvent {
  userId: string;
  courseId: string;
  itemId: string;
  difficulty: number;          // logit scale, ~ -2.5 (easy) … +2.5 (hard)
  correct: boolean;
  responseMs: number | null;   // server-measured; null = no question was served first
  independent: boolean;        // false when a hint / rescue / AI helped
  at: number;
}
export interface MissionResult {
  userId: string;
  courseId: string;
  missionId: string;
  teamKey: string | null;
  quality: number;             // 0..100
  at: number;
  source: "raid" | "teacher" | "minigame";
}

export interface RatingsStore {
  addAssessment(e: AssessmentEvent): void;
  assessments(courseId: string): AssessmentEvent[];
  addMission(r: MissionResult): void;
  missions(courseId: string): MissionResult[];
  setTalentOptIn(userId: string, optIn: boolean): void;
  talentOptIn(userId: string): boolean;
  /** server-side stopwatch for response time */
  markServed(key: string, at: number): void;
  takeServed(key: string): number | undefined;
}

export const memRatingsStore = (): RatingsStore => {
  const asm = new Map<string, AssessmentEvent[]>();
  const mis = new Map<string, MissionResult[]>();
  const talent = new Set<string>();
  const served = new Map<string, number>();
  return {
    addAssessment: (e) => { const l = asm.get(e.courseId) ?? []; l.push(e); asm.set(e.courseId, l); },
    assessments: (c) => [...(asm.get(c) ?? [])],
    addMission: (r) => { const l = mis.get(r.courseId) ?? []; l.push(r); mis.set(r.courseId, l); },
    missions: (c) => [...(mis.get(c) ?? [])],
    setTalentOptIn: (u, b) => { if (b) talent.add(u); else talent.delete(u); },
    talentOptIn: (u) => talent.has(u),
    markServed: (k, at) => {
      served.set(k, at);
      if (served.size > 50_000) { const first = served.keys().next().value; if (first !== undefined) served.delete(first); }
    },
    takeServed: (k) => { const v = served.get(k); served.delete(k); return v; },
  };
};

export const RAPID_GUESS_MS = 2_500;
export const BASELINE_N = 6;          // independent valid answers that fix the baseline
export const RELIABLE_N = BASELINE_N + 4;
export const ELO_K = 0.4;
export const BAND_WIDTH = 0.75;       // logits
export const MISSIONS_PER_DAY = 3;
export const MISSION_HALF_LIFE_DAYS = 30;
export const TEAM_WINDOW = 10;        // last missions that make a team score

/** Activation level 1..10 → item difficulty on the logit scale. */
export const difficultyForLevel = (level: number): number =>
  (Math.min(10, Math.max(1, level)) - 5.5) / 2;

export const isRapidGuess = (e: AssessmentEvent): boolean => e.responseMs === null || e.responseMs < RAPID_GUESS_MS;

const prob = (theta: number, d: number) => 1 / (1 + Math.exp(-(theta - d)));
const round2 = (x: number) => Math.round(x * 100) / 100;

export type GrowthFlag = "baseline_rapid_guessing" | "baseline_raised_by_hard_correct" | "frequent_rapid_guessing";
export interface Growth {
  status: "collecting" | "ready";
  baseline: number | null;
  current: number | null;
  growth: number | null;
  validAnswers: number;
  rapidGuessRate: number;      // share of independent answers that were rapid guesses
  reliable: boolean;
  flags: GrowthFlag[];
}

/** Growth for one learner from their events (any order). */
export function growthOf(events: AssessmentEvent[]): Growth {
  const indep = events.filter((e) => e.independent).sort((a, b) => a.at - b.at);
  const rapid = indep.filter(isRapidGuess).length;
  const valid = indep.filter((e) => !isRapidGuess(e));
  const rapidGuessRate = indep.length ? round2(rapid / indep.length) : 0;
  const flags: GrowthFlag[] = [];
  if (rapidGuessRate > 0.3) flags.push("frequent_rapid_guessing");
  if (valid.length < BASELINE_N) {
    return { status: "collecting", baseline: null, current: null, growth: null, validAnswers: valid.length, rapidGuessRate, reliable: false, flags };
  }
  // rapid guesses inside the period that set the baseline
  const baselineEnd = valid[BASELINE_N - 1]!.at;
  const early = indep.filter((e) => e.at <= baselineEnd);
  const earlyRapid = early.filter(isRapidGuess).length;
  if (early.length && earlyRapid / early.length > 0.3) flags.push("baseline_rapid_guessing");

  let theta = 0;
  let baseline = 0;
  valid.forEach((e, i) => {
    theta += ELO_K * ((e.correct ? 1 : 0) - prob(theta, e.difficulty));
    if (i === BASELINE_N - 1) baseline = theta;
  });
  // floor: the hardest item solved early bounds the baseline from below
  const earlyCorrect = valid.slice(0, BASELINE_N * 2).filter((e) => e.correct);
  if (earlyCorrect.length) {
    const floor = Math.max(...earlyCorrect.map((e) => e.difficulty)) - 1;
    if (floor > baseline) { baseline = floor; flags.push("baseline_raised_by_hard_correct"); }
  }
  return {
    status: "ready",
    baseline: round2(baseline),
    current: round2(theta),
    growth: round2(theta - baseline),
    validAnswers: valid.length,
    rapidGuessRate,
    reliable: valid.length >= RELIABLE_N && !flags.includes("baseline_rapid_guessing"),
    flags,
  };
}

export const bandOf = (baseline: number) => Math.floor(baseline / BAND_WIDTH);

/** Smallest group a percentile is shown for: below it the number is noise and
 *  can reveal a classmate's result. */
export const MIN_GROUP_FOR_PERCENTILE = 5;
/** Percentile (0..100) of `value` among `all` (higher is better); null for small groups. */
const percentile = (value: number, all: number[]): number | null =>
  all.length < MIN_GROUP_FOR_PERCENTILE ? null : Math.round(100 * all.filter((v) => v < value).length / (all.length - 1));

/** Mission score: best per mission, top MISSIONS_PER_DAY per day, decayed. */
export function missionScoreOf(results: MissionResult[], now: number): { score: number; missionsCounted: number } {
  const best = new Map<string, MissionResult>();
  for (const r of results) { const b = best.get(r.missionId); if (!b || r.quality > b.quality) best.set(r.missionId, r); }
  const byDay = new Map<string, MissionResult[]>();
  for (const r of best.values()) {
    const day = new Date(r.at).toISOString().slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), r]);
  }
  let score = 0, counted = 0;
  for (const list of byDay.values()) {
    for (const r of list.sort((a, b) => b.quality - a.quality).slice(0, MISSIONS_PER_DAY)) {
      const ageDays = Math.max(0, (now - r.at) / 86_400_000);
      score += Math.min(100, Math.max(0, r.quality)) * Math.pow(0.5, ageDays / MISSION_HALF_LIFE_DAYS);
      counted++;
    }
  }
  return { score: Math.round(score), missionsCounted: counted };
}

export interface TeamRating { teamKey: string; members: string[]; score: number; missions: number; rank: number }

/** Team score = mean over its last missions of the weakest member's quality. */
export function teamRatings(results: MissionResult[]): TeamRating[] {
  const teams = new Map<string, MissionResult[]>();
  for (const r of results) if (r.teamKey) teams.set(r.teamKey, [...(teams.get(r.teamKey) ?? []), r]);
  const out: Omit<TeamRating, "rank">[] = [];
  for (const [teamKey, list] of teams) {
    const members = [...new Set(list.map((r) => r.userId))];
    const byMission = new Map<string, MissionResult[]>();
    for (const r of list) byMission.set(r.missionId, [...(byMission.get(r.missionId) ?? []), r]);
    const recent = [...byMission.entries()]
      .sort((a, b) => Math.max(...b[1].map((r) => r.at)) - Math.max(...a[1].map((r) => r.at)))
      .slice(0, TEAM_WINDOW);
    // the roster of a mission is who has a result for it (raids record every party
    // member, 0 for those who did nothing) — a later joiner never zeroes past missions
    const perMission = recent.map(([, rs]) => Math.min(...rs.map((r) => r.quality)));
    out.push({ teamKey, members, missions: perMission.length, score: perMission.length ? Math.round(perMission.reduce((a, b) => a + b, 0) / perMission.length) : 0 });
  }
  return out.sort((a, b) => b.score - a.score).map((t, i) => ({ ...t, rank: i + 1 }));
}

const groupBy = <T>(xs: T[], k: (x: T) => string) => {
  const m = new Map<string, T[]>();
  for (const x of xs) m.set(k(x), [...(m.get(k(x)) ?? []), x]);
  return m;
};

export interface CourseRatings {
  growth: Map<string, Growth>;
  bandPercentile: Map<string, number>;
  missions: Map<string, { score: number; missionsCounted: number }>;
  missionPercentile: Map<string, number>;
  teams: TeamRating[];
}

export function courseRatings(store: RatingsStore, courseId: string, now = Date.now()): CourseRatings {
  const growth = new Map<string, Growth>();
  for (const [u, evs] of groupBy(store.assessments(courseId), (e) => e.userId)) growth.set(u, growthOf(evs));
  const bandPercentile = new Map<string, number>();
  const ready = [...growth.entries()].filter(([, g]) => g.status === "ready");
  for (const [, members] of groupBy(ready, ([, g]) => String(bandOf(g.baseline!)))) {
    const values = members.map(([, g]) => g.growth!);
    for (const [u, g] of members) { const pc = percentile(g.growth!, values); if (pc !== null) bandPercentile.set(u, pc); }
  }
  const results = store.missions(courseId);
  const missions = new Map<string, { score: number; missionsCounted: number }>();
  for (const [u, rs] of groupBy(results, (r) => r.userId)) missions.set(u, missionScoreOf(rs, now));
  const missionPercentile = new Map<string, number>();
  const scores = [...missions.values()].map((m) => m.score);
  for (const [u, m] of missions) { const pc = percentile(m.score, scores); if (pc !== null) missionPercentile.set(u, pc); }
  return { growth, bandPercentile, missions, missionPercentile, teams: teamRatings(results) };
}

/** What a learner sees: only themselves, their band percentile and team ranks. */
export function learnerView(cr: CourseRatings, userId: string) {
  const g = cr.growth.get(userId) ?? growthOf([]);
  return {
    growth: {
      status: g.status,
      baseline: g.baseline,
      current: g.current,
      growth: g.growth,
      // percentile among learners who STARTED at a similar level
      percentileAmongSimilarStart: cr.bandPercentile.get(userId) ?? null,
      validAnswers: g.validAnswers,
      reliable: g.reliable,
      hint: g.status === "collecting"
        ? `Answer ${BASELINE_N - g.validAnswers} more questions on your own to see your growth.`
        : g.reliable ? null : "Take your time on each question — very fast guesses do not count towards growth.",
    },
    missions: { ...(cr.missions.get(userId) ?? { score: 0, missionsCounted: 0 }), percentile: cr.missionPercentile.get(userId) ?? null },
    teams: cr.teams.filter((t) => t.members.includes(userId)).map((t) => ({ teamKey: t.teamKey, score: t.score, rank: t.rank, of: cr.teams.length, missions: t.missions })),
    // team ranks are public within the course; names of other teams' members are not
    teamTable: cr.teams.map((t) => ({ teamKey: t.teamKey, score: t.score, rank: t.rank, size: t.members.length })),
  };
}

/** Teacher of the course: full names, flags, everything needed to act. */
export function teacherView(cr: CourseRatings, nameOf: (userId: string) => string) {
  const users = new Set([...cr.growth.keys(), ...cr.missions.keys()]);
  return {
    learners: [...users].map((u) => {
      const g = cr.growth.get(u) ?? growthOf([]);
      return {
        userId: u, name: nameOf(u),
        growth: g.growth, baseline: g.baseline, current: g.current, status: g.status, reliable: g.reliable,
        rapidGuessRate: g.rapidGuessRate, flags: g.flags,
        percentileAmongSimilarStart: cr.bandPercentile.get(u) ?? null,
        missionScore: cr.missions.get(u)?.score ?? 0,
      };
    }).sort((a, b) => (b.growth ?? -99) - (a.growth ?? -99)),
    teams: cr.teams.map((t) => ({ ...t, memberNames: t.members.map(nameOf) })),
  };
}

/** Sponsor: aggregates; named rows only for adults who opted into the talent pool. */
export function sponsorView(
  cr: CourseRatings,
  person: (userId: string) => { name: string; adult: boolean; optIn: boolean } | undefined,
) {
  const ready = [...cr.growth.entries()].filter(([, g]) => g.status === "ready" && g.reliable);
  const growths = ready.map(([, g]) => g.growth!).sort((a, b) => a - b);
  const buckets = { declined: 0, steady: 0, grew: 0, grewStrongly: 0 };
  for (const v of growths) {
    if (v < -0.25) buckets.declined++; else if (v < 0.25) buckets.steady++; else if (v < 1) buckets.grew++; else buckets.grewStrongly++;
  }
  const talentPool = [...new Set([...cr.growth.keys(), ...cr.missions.keys()])]
    .map((u) => ({ u, p: person(u) }))
    .filter(({ p }) => p?.adult && p.optIn)
    .map(({ u, p }) => ({
      name: p!.name,
      growth: cr.growth.get(u)?.reliable ? cr.growth.get(u)!.growth : null,
      missionScore: cr.missions.get(u)?.score ?? 0,
    }));
  return {
    learnersWithReliableGrowth: growths.length,
    medianGrowth: growths.length ? growths[Math.floor(growths.length / 2)]! : null,
    growthDistribution: buckets,
    teams: cr.teams.map((t) => ({ rank: t.rank, score: t.score, size: t.members.length, missions: t.missions })),
    talentPool,
    note: "Minors are never listed by name. Named entries are adults (18+) who opted into the talent pool.",
  };
}
