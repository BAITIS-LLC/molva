import { uuid } from "./auth";

/** C-7 study projects: teacher brief → student submission → rubric review → portfolio. */

export interface RubricCriterion { id: string; label: string; max: number }
export interface Project {
  id: string; courseId: string; ownerUserId: string; // teacher
  title: string; brief: string; rubric: RubricCriterion[]; createdAt: number;
}
export interface Submission {
  id: string; projectId: string; userId: string;
  artifactUri: string; note: string; submittedAt: number;
}
export interface Review {
  id: string; submissionId: string; reviewerId: string;
  kind: "teacher" | "peer";
  scores: Record<string, number>; // criterionId -> points
  comment: string; reviewedAt: number;
}

export interface ProjectStore {
  projects: Map<string, Project>;
  submissions: Submission[];
  reviews: Review[];
}
export const memProjectStore = (): ProjectStore => ({ projects: new Map(), submissions: [], reviews: [] });

export function createProject(ps: ProjectStore, ownerUserId: string, courseId: string, i: { title: string; brief: string; rubric: RubricCriterion[] }): Project {
  if (!i.rubric.length) throw new Error("NO_RUBRIC");
  const p: Project = { id: uuid(), courseId, ownerUserId, title: i.title, brief: i.brief, rubric: i.rubric, createdAt: Date.now() };
  ps.projects.set(p.id, p);
  return p;
}

export function submit(ps: ProjectStore, projectId: string, userId: string, artifactUri: string, note = ""): Submission {
  if (!ps.projects.get(projectId)) throw new Error("NO_PROJECT");
  const s: Submission = { id: uuid(), projectId, userId, artifactUri, note, submittedAt: Date.now() };
  ps.submissions.push(s);
  return s;
}

/** Scores clamped to the rubric; total normalized to the rubric max. */
export function reviewSubmission(
  ps: ProjectStore, submissionId: string, reviewerId: string, kind: Review["kind"],
  scores: Record<string, number>, comment = "",
): { review: Review; total: number; max: number; pct: number } {
  const sub = ps.submissions.find((s) => s.id === submissionId);
  const proj = sub && ps.projects.get(sub.projectId);
  if (!sub || !proj) throw new Error("NO_SUBMISSION");
  const clamped: Record<string, number> = {};
  let total = 0, max = 0;
  for (const c of proj.rubric) {
    const v = Math.max(0, Math.min(c.max, scores[c.id] ?? 0));
    clamped[c.id] = v; total += v; max += c.max;
  }
  const review: Review = { id: uuid(), submissionId, reviewerId, kind, scores: clamped, comment, reviewedAt: Date.now() };
  ps.reviews.push(review);
  return { review, total, max, pct: max ? Math.round((total / max) * 100) : 0 };
}

/**
 * P-7 portfolio privacy ("только класс", no public portfolio — minors' rule applied to all):
 * a viewer may read a portfolio iff it is their own, they teach ≥1 course the owner is
 * enrolled in (owner or teacher-scoped to that course), or they are a peer enrolled in
 * ≥1 shared course. Strangers and teachers of other courses see nothing.
 */
export function canViewPortfolio(
  store: { rolesOf(userId: string): { kind: string; scope: { courseId?: string } }[] },
  courses: { enrollmentsOf(userId: string): { courseId: string; status: string }[]; courseById(id: string): { ownerUserId: string } | undefined },
  viewerId: string, targetId: string,
): boolean {
  if (viewerId === targetId) return true;
  const targetCourses = courses.enrollmentsOf(targetId).filter((e) => e.status !== "dropped").map((e) => e.courseId);
  if (targetCourses.length === 0) return false;
  const viewerRoles = store.rolesOf(viewerId);
  for (const cid of targetCourses) {
    const c = courses.courseById(cid);
    if (c?.ownerUserId === viewerId) return true;
    if (viewerRoles.some((r) => r.kind === "teacher" && r.scope.courseId === cid)) return true;
    if (courses.enrollmentsOf(viewerId).some((e) => e.courseId === cid && e.status !== "dropped")) return true;
  }
  return false;
}

/** Student portfolio: submissions + best review outcome per submission. */
export function portfolio(ps: ProjectStore, userId: string) {
  return ps.submissions.filter((s) => s.userId === userId).map((s) => {
    const proj = ps.projects.get(s.projectId)!;
    const revs = ps.reviews.filter((r) => r.submissionId === s.id);
    const best = revs.map((r) => {
      let t = 0, m = 0;
      for (const c of proj.rubric) { t += r.scores[c.id] ?? 0; m += c.max; }
      return { kind: r.kind, pct: m ? Math.round((t / m) * 100) : 0 };
    }).sort((a, b) => b.pct - a.pct)[0] ?? null;
    return { submissionId: s.id, projectTitle: proj.title, artifactUri: s.artifactUri, submittedAt: s.submittedAt, bestReview: best, reviews: revs.length };
  });
}
