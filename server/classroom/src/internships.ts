/**
 * Company internships ("practice"): a gamified path with stages, common and
 * private tasks, submissions with versions, a curator who accepts the work, and
 * a final defense boss. See docs/ADR-INTERNSHIPS.md.
 *
 * Rules enforced here (pure functions, no I/O):
 *  - a learner sees common tasks and only THEIR private tasks;
 *  - stages open one after another: stage N+1 needs every required task the
 *    learner can see in stage N to be accepted;
 *  - a submission is a new version; it can be sent only if nothing is waiting
 *    for review and the last version was not accepted;
 *  - the defense boss opens when every stage is done; passing it is not the end:
 *    the curator still accepts the result.
 */
import { randomUUID } from "node:crypto";
import type { QuizItem } from "./quiz";
import { prefilter } from "./messaging";
import { isUnder18 } from "./auth";

export type TaskScope = "common" | "private";
export type SubmitKind = "link" | "text" | "file";
export const MAX_TEXT = 5000;
export const MAX_LINK = 500;
export const DEFENSE_COOLDOWN_MS = 5 * 60_000;

export interface Criterion { id: string; text: string }
export interface InternshipTask {
  id: string; title: string; description: string; scope: TaskScope;
  /** private tasks: the one learner who has it */
  assigneeId: string | null; required: boolean; criteria: Criterion[]; submit: SubmitKind[];
}
export interface InternshipStage { id: string; title: string; /** days after the learner started; null = no deadline */ dueDays: number | null; prize: string | null; tasks: InternshipTask[] }
export type Audience = { kind: "adults" } | { kind: "school"; schoolId: string; minAge: number };
export interface Internship {
  id: string; companyName: string; title: string; brief: string;
  ownerUserId: string; curatorIds: string[];
  stages: InternshipStage[];
  defense: { bossName: string; passPct: number; questions: QuizItem[] };
  rewards: { cardTitle: string; prizes: string[] };
  audience: Audience;
  status: "draft" | "open" | "closed";
  createdAt: number; updatedAt: number;
}
export type EnrollmentStatus = "active" | "defense_passed" | "completed" | "withdrawn";
export interface Enrollment {
  id: string; internshipId: string; userId: string; startedAt: number; status: EnrollmentStatus;
  defense: { attempts: number; lastFailedAt: number | null; passedAt: number | null; scorePct: number | null };
  acceptedBy: string | null; completedAt: number | null;
  /** AI curator: consent to send this intern's task text to an external model, and the recent Q&A (curators can read it) */
  ai?: { consent: boolean; consentedAt: number | null; log: { at: number; taskId: string | null; q: string; a: string; source: "rules" | "model" }[] };
}
export type SubmissionStatus = "submitted" | "needs_changes" | "accepted";
export interface Submission {
  id: string; enrollmentId: string; taskId: string; version: number; kind: SubmitKind; content: string; note: string; at: number;
  status: SubmissionStatus;
  /** kind "file": what was stored (content holds the display name) */
  file?: { name: string; family: string; bytes: number; sha256: string; file: string };
  review: { byUserId: string; comment: string; criteria: Record<string, boolean>; at: number } | null;
}

export interface InternshipStore {
  putInternship(i: Internship): void; internship(id: string): Internship | undefined; allInternships(): Internship[];
  putEnrollment(e: Enrollment): void; enrollment(id: string): Enrollment | undefined;
  enrollmentOf(internshipId: string, userId: string): Enrollment | undefined; enrollmentsOfUser(userId: string): Enrollment[]; enrollmentsOf(internshipId: string): Enrollment[];
  putSubmission(s: Submission): void; submission(id: string): Submission | undefined; submissionsOf(enrollmentId: string): Submission[];
  putMessage(m: InternMessage): void; message(id: string): InternMessage | undefined; messagesOf(enrollmentId: string): InternMessage[];
  putReport(r: import("./internship-reports").Report): void; reportOf(enrollmentId: string): import("./internship-reports").Report | undefined; reportById(id: string): import("./internship-reports").Report | undefined;
}

/** Chat between one intern and the internship's curators. Adults only (see chatAllowed). */
export const MAX_MESSAGE = 1000;
export const MESSAGES_PER_HOUR = 40;
export interface InternMessage { id: string; enrollmentId: string; authorUserId: string; body: string; at: number; flags: string[]; status: "sent" | "held" | "released" | "rejected"; reported: boolean }
export function memInternshipStore(): InternshipStore {
  const ints = new Map<string, Internship>(), enr = new Map<string, Enrollment>(), subs = new Map<string, Submission>(), reports = new Map<string, import("./internship-reports").Report>(), repByEnr = new Map<string, string>(), msgs = new Map<string, InternMessage>(), msgByEnr = new Map<string, Set<string>>();
  const byUser = new Map<string, Set<string>>(), byInt = new Map<string, Set<string>>(), subByEnr = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, k: string, id: string) => (m.get(k) ?? m.set(k, new Set()).get(k)!).add(id);
  return {
    putInternship: (i) => { ints.set(i.id, i); }, internship: (id) => ints.get(id), allInternships: () => [...ints.values()],
    putEnrollment: (e) => { enr.set(e.id, e); add(byUser, e.userId, e.id); add(byInt, e.internshipId, e.id); },
    enrollment: (id) => enr.get(id),
    enrollmentOf: (iid, uid) => [...(byUser.get(uid) ?? [])].map((id) => enr.get(id)!).find((e) => e.internshipId === iid),
    enrollmentsOfUser: (uid) => [...(byUser.get(uid) ?? [])].map((id) => enr.get(id)!),
    enrollmentsOf: (iid) => [...(byInt.get(iid) ?? [])].map((id) => enr.get(id)!),
    putSubmission: (s) => { subs.set(s.id, s); add(subByEnr, s.enrollmentId, s.id); },
    putMessage: (m) => { msgs.set(m.id, m); (msgByEnr.get(m.enrollmentId) ?? msgByEnr.set(m.enrollmentId, new Set()).get(m.enrollmentId)!).add(m.id); },
    message: (id) => msgs.get(id),
    putReport: (r) => { reports.set(r.id, r); repByEnr.set(r.enrollmentId, r.id); },
    reportOf: (eid) => { const id = repByEnr.get(eid); return id ? reports.get(id) : undefined; },
    reportById: (id) => reports.get(id),
    messagesOf: (eid) => [...(msgByEnr.get(eid) ?? [])].map((id) => msgs.get(id)!).sort((a, b) => a.at - b.at),
    submission: (id) => subs.get(id),
    submissionsOf: (eid) => [...(subByEnr.get(eid) ?? [])].map((id) => subs.get(id)!).sort((a, b) => a.at - b.at || a.version - b.version),
  };
}

const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
export const newId = () => randomUUID();

/** Build an internship from a request body; returns an error code instead of throwing. */
export function buildInternship(ownerUserId: string, b: Record<string, unknown>, now = Date.now(), prev?: Internship): Internship | { error: string } {
  const title = clip(b.title, 120), companyName = clip(b.companyName, 80);
  if (!title || !companyName) return { error: "TITLE_AND_COMPANY_REQUIRED" };
  const stagesIn = Array.isArray(b.stages) ? b.stages : [];
  if (stagesIn.length < 1 || stagesIn.length > 12) return { error: "STAGES_1_TO_12" };
  const stages: InternshipStage[] = [];
  // ids name tasks in submissions and URLs: a repeated id (from a client or a copy-paste) gets a fresh one
  const seen = new Set<string>();
  const uniq = (id: string, make: () => string) => { const v = id && !seen.has(id) ? id : make(); seen.add(v); return v; };
  for (const [si, sRaw] of stagesIn.entries()) {
    const s = (sRaw ?? {}) as Record<string, unknown>;
    const tasksIn = Array.isArray(s.tasks) ? s.tasks : [];
    if (!tasksIn.length || tasksIn.length > 20) return { error: "TASKS_1_TO_20_PER_STAGE" };
    const tasks: InternshipTask[] = [];
    for (const tRaw of tasksIn) {
      const t = (tRaw ?? {}) as Record<string, unknown>;
      const ttl = clip(t.title, 120);
      if (!ttl) return { error: "TASK_TITLE_REQUIRED" };
      const submit = (Array.isArray(t.submit) ? t.submit : ["link", "text"]).filter((x): x is SubmitKind => x === "link" || x === "text" || x === "file");
      tasks.push({
        id: uniq(clip(t.id, 40), newId), title: ttl, description: clip(t.description, 2000),
        scope: "common", assigneeId: null, required: t.required !== false,
        criteria: (Array.isArray(t.criteria) ? t.criteria : []).slice(0, 10).map((c, ci) => ({ id: `c${ci + 1}`, text: clip((c as { text?: unknown })?.text ?? c, 200) })).filter((c) => c.text),
        submit: submit.length ? submit : ["link", "text"],
      });
    }
    const due = s.dueDays === null || s.dueDays === undefined ? null : Math.max(1, Math.min(365, Math.floor(Number(s.dueDays)) || 0)) || null;
    stages.push({ id: uniq(clip(s.id, 40) || `st${si + 1}`, () => `st${si + 1}-${newId().slice(0, 8)}`), title: clip(s.title, 120) || `Stage ${si + 1}`, dueDays: due, prize: clip(s.prize, 120) || null, tasks });
  }
  const d = (b.defense ?? {}) as Record<string, unknown>;
  const qs = (Array.isArray(d.questions) ? d.questions : []).slice(0, 20).map((q, i): QuizItem | null => {
    const r = (q ?? {}) as Record<string, unknown>;
    const options = (Array.isArray(r.options) ? r.options : []).map((o) => clip(o, 200)).filter(Boolean).slice(0, 6);
    const correctIndex = Number(r.correctIndex);
    if (!clip(r.prompt, 300) || options.length < 2 || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) return null;
    return { id: `d${i + 1}`, prompt: clip(r.prompt, 300), options, correctIndex, ...(clip(r.explanation, 300) ? { explanation: clip(r.explanation, 300) } : {}) };
  });
  if (qs.some((q) => q === null)) return { error: "BAD_DEFENSE_QUESTION" };
  const a = (b.audience ?? {}) as Record<string, unknown>;
  const audience: Audience = a.kind === "school" && clip(a.schoolId, 60)
    ? { kind: "school", schoolId: clip(a.schoolId, 60), minAge: Math.max(13, Math.min(18, Math.floor(Number(a.minAge)) || 16)) }
    : { kind: "adults" };
  const r = (b.rewards ?? {}) as Record<string, unknown>;
  return {
    id: prev?.id ?? newId(), companyName, title, brief: clip(b.brief, 3000), ownerUserId: prev?.ownerUserId ?? ownerUserId,
    curatorIds: prev?.curatorIds ?? [ownerUserId], stages,
    defense: { bossName: clip(d.bossName, 80) || "Приёмочный босс", passPct: Math.max(50, Math.min(100, Math.floor(Number(d.passPct)) || 70)), questions: qs as QuizItem[] },
    rewards: { cardTitle: clip(r.cardTitle, 120) || `${companyName}: ${title}`, prizes: (Array.isArray(r.prizes) ? r.prizes : []).slice(0, 10).map((x) => clip(x, 120)).filter(Boolean) },
    audience, status: prev?.status ?? "draft", createdAt: prev?.createdAt ?? now, updatedAt: now,
  };
}

/** Can this user join? adults (18+ by birth year), or roster learners of the named school at or above the minimum age. */
export function eligibility(i: Internship, user: { birthYear: number; birthMonth?: number | null }, rosterAge: { schoolId: string; ageBand: number } | null, now = new Date()): { ok: true } | { ok: false; reason: "ADULTS_ONLY" | "WRONG_SCHOOL" | "TOO_YOUNG" } {
  // by year AND month (a missing month reads as December): "2026 − 2008 = 18" is still 17 until the birthday
  if (i.audience.kind === "adults") return user.birthYear > 1900 && !isUnder18(user.birthYear, user.birthMonth ?? null, now.getTime()) ? { ok: true } : { ok: false, reason: "ADULTS_ONLY" };
  if (!rosterAge || rosterAge.schoolId !== i.audience.schoolId) return { ok: false, reason: "WRONG_SCHOOL" };
  return rosterAge.ageBand >= i.audience.minAge ? { ok: true } : { ok: false, reason: "TOO_YOUNG" };
}

/** Tasks one learner can see: common + their own private tasks. */
export const visibleTasks = (st: InternshipStage, userId: string) => st.tasks.filter((t) => t.scope === "common" || t.assigneeId === userId);

export function latestOf(subs: Submission[], taskId: string): Submission | undefined {
  return subs.filter((s) => s.taskId === taskId).sort((a, b) => b.version - a.version)[0];
}
export function taskState(subs: Submission[], taskId: string): "todo" | "submitted" | "needs_changes" | "accepted" {
  const l = latestOf(subs, taskId);
  return !l ? "todo" : l.status;
}

export interface StageView { id: string; title: string; prize: string | null; dueAt: number | null; overdue: boolean; open: boolean; done: boolean; tasks: { id: string; title: string; description: string; scope: TaskScope; required: boolean; criteria: Criterion[]; submit: SubmitKind[]; state: ReturnType<typeof taskState>; versions: number; review: Submission["review"] }[] }
export function progressOf(i: Internship, e: Enrollment, subs: Submission[], now = Date.now()): { stages: StageView[]; allStagesDone: boolean; percent: number } {
  let prevDone = true; let total = 0, accepted = 0;
  const stages = i.stages.map((st): StageView => {
    const tasks = visibleTasks(st, e.userId);
    const req = tasks.filter((t) => t.required);
    const done = req.every((t) => taskState(subs, t.id) === "accepted");
    const open = prevDone;
    const dueAt = st.dueDays ? e.startedAt + st.dueDays * 86_400_000 : null;
    prevDone = prevDone && done;
    for (const t of tasks) { total++; if (taskState(subs, t.id) === "accepted") accepted++; }
    return {
      id: st.id, title: st.title, prize: st.prize, dueAt, overdue: !!dueAt && !done && now > dueAt, open, done,
      // a locked stage shows its title and prize but not its tasks
      tasks: open ? tasks.map((t) => ({ id: t.id, title: t.title, description: t.description, scope: t.scope, required: t.required, criteria: t.criteria, submit: t.submit, state: taskState(subs, t.id), versions: subs.filter((s) => s.taskId === t.id).length, review: latestOf(subs, t.id)?.review ?? null })) : [],
    };
  });
  return { stages, allStagesDone: stages.every((s) => s.done), percent: total ? Math.round((100 * accepted) / total) : 0 };
}

export type SubmitResult = Submission | { error: "STAGE_LOCKED" | "NO_SUCH_TASK" | "BAD_KIND" | "EMPTY" | "TOO_LONG" | "BAD_LINK" | "WAITING_FOR_REVIEW" | "ALREADY_ACCEPTED" | "NOT_ACTIVE" };
export function submitWork(i: Internship, e: Enrollment, subs: Submission[], taskId: string, input: { kind?: unknown; content?: unknown; note?: unknown; file?: Submission["file"] }, now = Date.now()): SubmitResult {
  if (e.status !== "active") return { error: "NOT_ACTIVE" };
  const prog = progressOf(i, e, subs, now);
  const stage = i.stages.find((s) => s.tasks.some((t) => t.id === taskId));
  const task = stage?.tasks.find((t) => t.id === taskId);
  if (!stage || !task || !(task.scope === "common" || task.assigneeId === e.userId)) return { error: "NO_SUCH_TASK" };
  if (!prog.stages.find((s) => s.id === stage.id)!.open) return { error: "STAGE_LOCKED" };
  const kind = input.kind === "link" || input.kind === "text" || input.kind === "file" ? input.kind : null;
  if (!kind || !task.submit.includes(kind)) return { error: "BAD_KIND" };
  // a file's content is its display name; the file itself was received and checked by the caller
  if (kind === "file" && !input.file) return { error: "EMPTY" };
  const content = String(input.content ?? "").trim();
  if (!content) return { error: "EMPTY" };
  if (content.length > (kind === "link" ? MAX_LINK : kind === "file" ? 200 : MAX_TEXT)) return { error: "TOO_LONG" };
  if (kind === "link") { try { const u = new URL(content); if (u.protocol !== "https:" && u.protocol !== "http:") return { error: "BAD_LINK" }; } catch { return { error: "BAD_LINK" }; } }
  const last = latestOf(subs, taskId);
  if (last?.status === "submitted") return { error: "WAITING_FOR_REVIEW" };
  if (last?.status === "accepted") return { error: "ALREADY_ACCEPTED" };
  return { id: newId(), enrollmentId: e.id, taskId, version: (last?.version ?? 0) + 1, kind, content, note: clip(input.note, 1000), at: now, status: "submitted", ...(kind === "file" && input.file ? { file: input.file } : {}), review: null };
}

export type ReviewResult = Submission | { error: "NOT_LATEST" | "ALREADY_REVIEWED" | "BAD_STATUS" | "COMMENT_REQUIRED" };
export function reviewWork(i: Internship, s: Submission, subs: Submission[], reviewerId: string, input: { status?: unknown; comment?: unknown; criteria?: unknown }, now = Date.now()): ReviewResult {
  if (s.status !== "submitted") return { error: "ALREADY_REVIEWED" };
  if (latestOf(subs, s.taskId)?.id !== s.id) return { error: "NOT_LATEST" };
  if (input.status !== "accepted" && input.status !== "needs_changes") return { error: "BAD_STATUS" };
  const comment = clip(input.comment, 2000);
  if (input.status === "needs_changes" && !comment) return { error: "COMMENT_REQUIRED" };
  const task = i.stages.flatMap((st) => st.tasks).find((t) => t.id === s.taskId);
  const crit: Record<string, boolean> = {};
  for (const c of task?.criteria ?? []) crit[c.id] = Boolean((input.criteria as Record<string, unknown> | undefined)?.[c.id]);
  return { ...s, status: input.status, review: { byUserId: reviewerId, comment, criteria: crit, at: now } };
}

export const isCurator = (i: Internship, userId: string, isAdmin: boolean) => isAdmin || i.curatorIds.includes(userId) || i.ownerUserId === userId;

/** The defense boss is available when every stage is done, and not during the retry wait. */
export function defenseState(i: Internship, e: Enrollment, subs: Submission[], now = Date.now()): { open: boolean; reason: string | null; retryInSec: number } {
  if (e.status === "completed") return { open: false, reason: "COMPLETED", retryInSec: 0 };
  if (e.status === "defense_passed") return { open: false, reason: "WAITING_FOR_ACCEPTANCE", retryInSec: 0 };
  if (e.status !== "active") return { open: false, reason: "NOT_ACTIVE", retryInSec: 0 };
  if (!progressOf(i, e, subs, now).allStagesDone) return { open: false, reason: "STAGES_NOT_DONE", retryInSec: 0 };
  if (!i.defense.questions.length) return { open: false, reason: "NO_QUESTIONS", retryInSec: 0 };
  const wait = e.defense.lastFailedAt ? e.defense.lastFailedAt + DEFENSE_COOLDOWN_MS - now : 0;
  return wait > 0 ? { open: false, reason: "COOLDOWN", retryInSec: Math.ceil(wait / 1000) } : { open: true, reason: null, retryInSec: 0 };
}

// ---------------------------------------------------------------- chat ----------
/** Chat is for adult internships only: no direct company↔minor messages until a minors policy exists. */
export const chatAllowed = (i: Internship) => i.audience.kind === "adults";
/** Held until a platform admin looks: sexual or violent content. Self-harm is never hidden from the curator — it is flagged for the admin instead. */
const HOLD_FLAGS = new Set(["sexual", "violent"]);

export type PostResult = InternMessage | { error: "CHAT_NOT_AVAILABLE" | "EMPTY" | "TOO_LONG" | "RATE_LIMITED" | "CLOSED" };
export function postInternMessage(i: Internship, e: Enrollment, authorUserId: string, body: unknown, sentLastHour: number, now = Date.now()): PostResult {
  if (!chatAllowed(i)) return { error: "CHAT_NOT_AVAILABLE" };
  if (e.status === "completed" || e.status === "withdrawn") return { error: "CLOSED" };
  const text = String(body ?? "").trim();
  if (!text) return { error: "EMPTY" };
  if (text.length > MAX_MESSAGE) return { error: "TOO_LONG" };
  if (sentLastHour >= MESSAGES_PER_HOUR) return { error: "RATE_LIMITED" };
  const flags = prefilter(text).filter((f) => f !== "grooming" && f !== "link" && f !== "pii"); // normal between adults at work
  const held = flags.some((f) => HOLD_FLAGS.has(f));
  return { id: newId(), enrollmentId: e.id, authorUserId, body: text, at: now, flags, status: held ? "held" : "sent", reported: false };
}
/** What one side may see: everything delivered, plus their own held messages (marked). */
export const visibleMessages = (msgs: InternMessage[], viewerId: string) =>
  msgs.filter((m) => m.status === "sent" || m.status === "released" || (m.authorUserId === viewerId && m.status === "held")).map((m) => ({ id: m.id, mine: m.authorUserId === viewerId, authorUserId: m.authorUserId, body: m.body, at: m.at, held: m.status === "held" }));
