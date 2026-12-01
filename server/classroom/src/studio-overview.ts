/**
 * The teacher's view of a class's creative practice in one course.
 *
 * It answers the questions a studio teacher has before a lesson:
 *  - whose work is waiting for a first critique;
 *  - what the filter held, and what was hidden (so it can be found again);
 *  - who has gone quiet;
 *  - which skills of the discipline the class has not got yet, and which are fading;
 *  - how the class is doing on the workbench instruments.
 *
 * It is a teacher's working list, not a ranking: rows are in name order, and none
 * of it is shown to learners.
 */
import type { ClassBrief, Critique, Work } from "./studio";
import type { DisciplineInfo } from "./disciplines";
import type { BenchRecord } from "./workbench";
import { INSTRUMENTS, instrumentsFor } from "./workbench";

export const QUIET_AFTER_DAYS = 7;
const DAY = 86_400_000;

export interface OverviewInput {
  courseId: string; courseTitle: string;
  discipline: DisciplineInfo | null;
  learners: { id: string; name: string }[];
  works: Work[];
  critiques: Critique[];
  briefs: ClassBrief[];
  /** each learner's skill map for this course */
  stars(learnerId: string): { id: string; titleRu: string; status: string; masteryPct: number }[];
  records(learnerId: string): BenchRecord[];
  now: number;
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2);
};

export function studioOverview(i: OverviewInput) {
  const inCourse = i.works.filter((w) => w.courseId === i.courseId);
  const ids = new Set(inCourse.map((w) => w.id));
  const crits = i.critiques.filter((c) => ids.has(c.workId));
  const critCount = new Map<string, number>();
  for (const c of crits) critCount.set(c.workId, (critCount.get(c.workId) ?? 0) + 1);
  // the latest version of each work is the one the class sees
  const latestByRoot = new Map<string, Work>();
  for (const w of inCourse) { const cur = latestByRoot.get(w.rootId); if (!cur || w.version > cur.version) latestByRoot.set(w.rootId, w); }
  const latest = [...latestByRoot.values()];
  const nameOf = new Map(i.learners.map((l) => [l.id, l.name]));
  const card = (w: Work) => ({ id: w.id, title: w.title, author: { id: w.userId, name: nameOf.get(w.userId) ?? "Learner" }, version: w.version, createdAt: w.createdAt, critiques: critCount.get(w.id) ?? 0, briefKind: w.brief.kind, flags: w.held ? w.flags : [] });

  const learners = i.learners.map((l) => {
    const mine = inCourse.filter((w) => w.userId === l.id);
    const myLatest = latest.filter((w) => w.userId === l.id && !w.hiddenAt && !w.held);
    const given = i.critiques.filter((c) => c.reviewerId === l.id && ids.has(c.workId));
    const received = crits.filter((c) => mine.some((w) => w.id === c.workId));
    const stars = i.discipline ? i.stars(l.id) : [];
    const recs = i.records(l.id);
    const last = Math.max(0, ...mine.map((w) => w.createdAt), ...given.map((c) => c.createdAt), ...recs.map((r) => r.updatedAt));
    return {
      id: l.id, name: l.name,
      works: new Set(mine.map((w) => w.rootId)).size,
      revisions: mine.filter((w) => w.version > 1).length,
      critiquesGiven: given.length,
      critiquesReceived: received.length,
      waiting: myLatest.filter((w) => (critCount.get(w.id) ?? 0) === 0).length,
      skillsMastered: stars.filter((s) => s.status === "mastered").length,
      skillsDue: stars.filter((s) => s.status === "fading_review_due").length,
      workbenchRounds: recs.reduce((a, r) => a + r.rounds, 0),
      lastActiveAt: last || null,
      quiet: !last || i.now - last > QUIET_AFTER_DAYS * DAY,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  // per skill, across the class: how many have it, how many are losing it, how many have not started
  const skills = (i.discipline?.skills ?? []).map((sk, n) => {
    const per = i.learners.map((l) => i.stars(l.id)[n]).filter((s): s is NonNullable<typeof s> => !!s);
    const mastered = per.filter((s) => s.status === "mastered").length, due = per.filter((s) => s.status === "fading_review_due").length;
    const started = per.filter((s) => s.status === "in_progress" && s.masteryPct > 0).length;
    return {
      id: sk.id, title: sk.title, summary: sk.summary, mastered, due, started,
      notStarted: Math.max(0, per.length - mastered - due - started),
      avgMastery: per.length ? Math.round(per.reduce((a, s) => a + s.masteryPct, 0) / per.length) : 0,
    };
  });
  // "reteach next": the earliest skill in the tree that under half of the class holds
  const half = i.learners.length / 2;
  const reteach = i.learners.length ? skills.find((s) => s.mastered + s.due < half)?.id ?? null : null;

  const mineInstr = instrumentsFor(i.discipline?.id ?? null).map((x) => x.id);
  const workbench = INSTRUMENTS.filter((x) => mineInstr.includes(x.id)).map((inst) => {
    const bests = i.learners.map((l) => i.records(l.id).find((r) => r.instrument === inst.id)).filter((r): r is BenchRecord => !!r && r.rounds > 0);
    return { id: inst.id, title: inst.title, trains: inst.trains, tried: bests.length, medianBest: median(bests.map((r) => r.best)) };
  });

  const shown = latest.filter((w) => !w.hiddenAt && !w.held);
  // the teacher's own briefs, newest first: who has answered, and who has not yet
  const briefs = i.briefs.filter((b) => b.courseId === i.courseId).sort((a, b) => b.createdAt - a.createdAt).slice(0, 12).map((b) => {
    const authors = new Set(inCourse.filter((w) => w.brief.id === `class:${b.id}`).map((w) => w.userId));
    return {
      id: b.id, title: b.title, prompt: b.prompt, constraint: b.constraint, twist: b.twist, deliverable: b.deliverable,
      createdAt: b.createdAt, closesAt: b.closesAt, open: !b.closedAt && i.now < b.closesAt,
      shared: authors.size,
      notYet: i.learners.filter((l) => !authors.has(l.id)).map((l) => l.name).sort((x, y) => x.localeCompare(y)),
    };
  });
  return {
    courseId: i.courseId, courseTitle: i.courseTitle,
    discipline: i.discipline ? { id: i.discipline.id, title: i.discipline.title } : null,
    totals: {
      learners: i.learners.length,
      works: shown.length,
      critiques: crits.length,
      revisions: inCourse.filter((w) => w.version > 1).length,
      sharedThisWeek: new Set(inCourse.filter((w) => i.now - w.createdAt <= 7 * DAY).map((w) => w.userId)).size,
    },
    attention: {
      // oldest first: the work that has waited longest is the one to look at
      waiting: shown.filter((w) => (critCount.get(w.id) ?? 0) === 0).sort((a, b) => a.createdAt - b.createdAt).map(card),
      held: latest.filter((w) => w.held && !w.hiddenAt).sort((a, b) => a.createdAt - b.createdAt).map(card),
      hidden: latest.filter((w) => !!w.hiddenAt).sort((a, b) => (b.hiddenAt ?? 0) - (a.hiddenAt ?? 0)).map(card),
      quiet: learners.filter((l) => l.quiet).map((l) => ({ id: l.id, name: l.name, lastActiveAt: l.lastActiveAt })),
    },
    learners, skills, reteach, workbench, briefs,
  };
}
export type StudioOverview = ReturnType<typeof studioOverview>;
