/**
 * P-5 — interest questionnaire after finishing a level (pilot UE).
 * After level 1 the student answers a short questionnaire; the answers map to
 * interest tags, and the platform recommends the next program level or route
 * whose skill tags best match. Route/level order still governs eligibility —
 * the recommendation is advisory, not an unlock.
 */
import type { Program, ProgramLevel } from "./programs";

export interface InterestQuestion {
  id: string;
  /** interest tag this question maps onto (e.g. "level-design", "programming") */
  tag: string;
  prompt: string;
}

export interface InterestAnswer { questionId: string; score: number } // 1..5

export interface InterestProfile {
  userId: string;
  programId: string;
  /** tag → accumulated weight */
  tags: Record<string, number>;
  answeredAt: number;
}

export interface InterestStore {
  questions(): InterestQuestion[];
  putQuestions(qs: InterestQuestion[]): void;
  putProfile(p: InterestProfile): void;
  profileOf(userId: string, programId: string): InterestProfile | undefined;
}

export function memInterestStore(): InterestStore {
  const qs: InterestQuestion[] = [];
  const profiles = new Map<string, InterestProfile>();
  return {
    questions: () => qs,
    putQuestions: (n) => void (qs.length = 0, qs.push(...n)),
    putProfile: (p) => void profiles.set(`${p.userId}:${p.programId}`, p),
    profileOf: (u, p) => profiles.get(`${u}:${p}`),
  };
}

/** Answers → tag weights. Unknown questions are ignored; scores clamp to 1..5. */
export function scoreAnswers(
  istore: InterestStore,
  userId: string,
  programId: string,
  answers: InterestAnswer[],
): InterestProfile {
  const qmap = new Map(istore.questions().map((q) => [q.id, q.tag]));
  const tags: Record<string, number> = {};
  for (const a of answers) {
    const tag = qmap.get(a.questionId);
    if (!tag) continue;
    const s = Math.max(1, Math.min(5, a.score));
    tags[tag] = (tags[tag] ?? 0) + s;
  }
  const p: InterestProfile = { userId, programId, tags, answeredAt: Date.now() };
  istore.putProfile(p);
  return p;
}

export interface LevelRecommendation {
  courseId: string;
  title?: string;
  matchedTags: string[];
  score: number;
  /** route the level belongs to, when it sits on one */
  routeId?: string;
}

/**
 * Recommend the next levels: unfinished levels whose skillTag matches the
 * student's profile, strongest tag match first. Levels with unmet
 * prerequisites are still recommended (marked by caller) — the profile only
 * RANKS, it doesn't gate.
 */
export function recommendLevels(
  profile: InterestProfile,
  program: Program,
  completedCourseIds: Set<string>,
  limit = 3,
): LevelRecommendation[] {
  const tagScore = (l: ProgramLevel): { score: number; matched: string[] } => {
    if (!l.skillTag) return { score: 0, matched: [] };
    const w = profile.tags[l.skillTag] ?? 0;
    return w > 0 ? { score: w, matched: [l.skillTag] } : { score: 0, matched: [] };
  };
  const routeOf = (courseId: string) =>
    program.routes.find((r) => r.levelCourseIds.includes(courseId))?.id;
  return program.levels
    .filter((l) => !completedCourseIds.has(l.courseId))
    .map((l) => {
      const { score, matched } = tagScore(l);
      const routeId = routeOf(l.courseId);
      return {
        courseId: l.courseId, matchedTags: matched, score,
        ...(routeId !== undefined ? { routeId } : {}),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
