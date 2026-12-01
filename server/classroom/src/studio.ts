/**
 * Studio: the make → critique → revise loop of a creative discipline.
 *
 *   brief (today's warm-up or this week's jam)
 *     → the learner shares a work (a link or a text) with a process note
 *     → classmates and the teacher critique it through the discipline's lenses
 *     → the author marks what helped and posts a second version.
 *
 * Rules that are deliberate:
 *  - Class only. A work is seen by people enrolled in the same course and its teacher.
 *  - No likes, no vote counts, no ranking of works or of people. Recognition is a
 *    critique, a "this helped" mark and a teacher spotlight.
 *  - XP rewards the behaviours of a working studio — sharing, giving critique,
 *    revising — never the score a work received. Critique XP has a daily cap.
 *  - A revision needs at least one critique of the previous version: the second
 *    draft answers feedback, it is not a way to farm XP.
 *  - Peer free text follows the family/age rules (messagingAllows "peer"). Where
 *    classmates may not write to each other, a critique is structured only: a level
 *    for each lens, the strongest lens and the lens to work on next.
 *  - The author leads: they say which lens they want eyes on, and rate their own
 *    work through the lenses before anyone else does. Afterwards they see their
 *    own view next to the critics' — the gap is the lesson.
 *  - Reciprocity is soft: a work moves up the class queue when its author critiques
 *    others. Nobody is blocked from sharing.
 *  - The sketchbook is free play: no brief, no XP, optional critique.
 *  - The teacher can set a brief of their own for the class, open for a number of
 *    days. It sits above the generated ones: it is the teacher who knows what this
 *    week's lesson was about.
 *  - Free text is pre-filtered. A flagged critique is refused; a flagged work is
 *    held for the teacher and shown to nobody else until approved.
 */
import { uuid } from "./auth";
import { XP } from "./gamify";
import { prefilter } from "./messaging";
import {
  currentBrief, disciplineInfo, disciplineOfCourse, jamBrief, warmupBrief,
  type CritiqueLens, type DisciplineId, type DisciplineInfo, type PracticeBrief,
} from "./disciplines";

export const STUDIO_XP = { work_shared: XP.work_shared, work_revised: XP.work_revised, critique_given: XP.critique_given, critique_helpful: XP.critique_helpful } as const;
export type StudioXpKind = keyof typeof STUDIO_XP;
/** Critiques that earn XP per reviewer per day. More are welcome; they just do not pay. */
export const CRITIQUE_XP_PER_DAY = 3;
/** Versions of one work that earn XP (v2 and v3). */
export const PAID_REVISIONS = 2;
/** Sketchbook pages per learner per day: free play, not a feed to flood. */
export const SKETCHBOOK_PER_DAY = 3;
export const LENS_LEVELS = [
  { level: 1, label: "Пока нет" }, { level: 2, label: "Почти получается" }, { level: 3, label: "Получается" }, { level: 4, label: "Отлично" },
] as const;
const MAX_TEXT = 6000, MAX_NOTE = 600, MAX_TITLE = 80, MAX_CRIT = 400;

export interface Work {
  id: string; userId: string; courseId: string; discipline: DisciplineId;
  /** snapshot of the brief: it changes every day, the work must keep its own */
  brief: { id: string; kind: PracticeBrief["kind"] | "free" | "class"; title: string; prompt: string; constraint: string | null; twist: string | null };
  title: string; link: string | null; text: string | null; processNote: string;
  /** what the author changed in this version in answer to critique (v2+) */
  changeNote: string;
  /** the lens the author wants eyes on, and an optional question of their own */
  askLens: string | null; askText: string;
  /** the author's own rating through the lenses, made before any critique */
  self: Record<string, number> | null;
  version: number; rootId: string; previousId: string | null;
  createdAt: number;
  /** pre-filter flags; a held work waits for the teacher */
  flags: string[]; held: boolean;
  hiddenAt: number | null; spotlight: boolean;
}
export interface Critique {
  id: string; workId: string; reviewerId: string; kind: "peer" | "teacher";
  lenses: Record<string, number>;
  strongest: string; focus: string;
  like: string; wish: string; whatIf: string;
  helpful: boolean; xp: boolean; createdAt: number;
}
/** A brief a teacher wrote for one course. Open from creation until `closesAt` or until closed by hand. */
export interface ClassBrief {
  id: string; courseId: string; authorId: string;
  title: string; prompt: string; constraint: string | null; twist: string | null; deliverable: string;
  createdAt: number; closesAt: number; closedAt: number | null;
}
export const BRIEF_MAX_DAYS = 30;
export const OPEN_BRIEFS_PER_COURSE = 3;
export const briefIsOpen = (b: ClassBrief, now: number): boolean => !b.closedAt && now < b.closesAt;

export interface StudioStore {
  putBrief(b: ClassBrief): void;
  brief(id: string): ClassBrief | undefined;
  briefs(): ClassBrief[];
  putWork(w: Work): void;
  work(id: string): Work | undefined;
  works(): Work[];
  putCritique(c: Critique): void;
  critique(id: string): Critique | undefined;
  critiques(): Critique[];
}
export function memStudioStore(): StudioStore {
  const works = new Map<string, Work>(), crits = new Map<string, Critique>(), briefs = new Map<string, ClassBrief>();
  return {
    putBrief: (b) => { briefs.set(b.id, b); },
    brief: (id) => briefs.get(id),
    briefs: () => [...briefs.values()],
    putWork: (w) => { works.set(w.id, w); },
    work: (id) => works.get(id),
    works: () => [...works.values()],
    putCritique: (c) => { crits.set(c.id, c); },
    critique: (id) => crits.get(id),
    critiques: () => [...crits.values()],
  };
}

const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);
const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+\n/g, "\n").trim().slice(0, max) : "");
/** Only https links to a work; no credentials, no javascript: or data: URIs. */
export function safeLink(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  try {
    const u = new URL(v.trim());
    if (u.protocol !== "https:" || u.username || u.password || v.length > 500) return null;
    return u.toString();
  } catch { return null; }
}
/** Flags that hold a work for the teacher. A link is expected in a work, so "link" is not one of them. */
const workFlags = (...parts: string[]) => [...new Set(parts.flatMap((p) => prefilter(p)))].filter((f) => f !== "link");

export interface StudioCtx {
  method: string; path: string; query: URLSearchParams; body: Record<string, unknown>;
  user: { id: string } | undefined;
  store: StudioStore;
  course(id: string): { id: string; title: string; ownerUserId: string; curriculumTags?: Record<string, string> } | undefined;
  /** the course the Camp and the Studio use when the request names none */
  defaultCourse(userId: string): string;
  isEnrolled(userId: string, courseId: string): boolean;
  isCourseTeacher(userId: string, courseId: string): boolean;
  nameOf(userId: string): string;
  /** may this learner exchange free text with classmates (age mode, school and parent rules) */
  peerText(userId: string): boolean;
  /** server-side XP; the amount is fixed by kind */
  earn(userId: string, kind: StudioXpKind, ref: string): void;
  now?: number;
}
type Res = { status: number; body: unknown };
const err = (status: number, error: string, extra: Record<string, unknown> = {}): Res => ({ status, body: { error, ...extra } });

export function handleStudio(ctx: StudioCtx): Res | null {
  const { method, path, body, user, store } = ctx;
  if (path !== "/studio" && !path.startsWith("/studio/")) return null;
  if (!user) return err(401, "UNAUTHORIZED");
  const now = ctx.now ?? Date.now();
  const me = user.id;

  const visible = (w: Work) => !w.hiddenAt && !w.held;
  const mayOpen = (w: Work) => w.userId === me || ctx.isCourseTeacher(me, w.courseId) || (visible(w) && ctx.isEnrolled(me, w.courseId));
  const critsOf = (workId: string) => store.critiques().filter((c) => c.workId === workId);
  const versionsOf = (rootId: string) => store.works().filter((w) => w.rootId === rootId).sort((a, b) => a.version - b.version);
  const latestOf = (rootId: string) => versionsOf(rootId).at(-1)!;
  const freeTextBetween = (reviewer: string, w: Work) =>
    ctx.isCourseTeacher(reviewer, w.courseId) || (ctx.peerText(reviewer) && ctx.peerText(w.userId));
  const paidCritiquesToday = (userId: string) => store.critiques().filter((c) => c.reviewerId === userId && c.xp && dayOf(c.createdAt) === dayOf(now)).length;

  const view = (w: Work) => {
    const cs = critsOf(w.id), latest = latestOf(w.rootId);
    const mine = w.userId === me;
    return {
      id: w.id, rootId: w.rootId, version: w.version, isLatest: latest.id === w.id,
      title: w.title, author: { id: w.userId, name: ctx.nameOf(w.userId) }, mine,
      discipline: w.discipline, brief: w.brief,
      link: w.link, text: w.text, processNote: w.processNote, changeNote: w.changeNote,
      askLens: w.askLens ?? null, askText: w.askText ?? "",
      createdAt: w.createdAt, spotlight: w.spotlight,
      critiqueCount: cs.length,
      critiquedByMe: cs.some((c) => c.reviewerId === me),
      // a second draft answers critique: it opens once the latest version has one
      canRevise: mine && latest.id === w.id && !w.hiddenAt && cs.length > 0,
      freeText: !mine && freeTextBetween(me, w),
      // the author's own rating is theirs and the teacher's: shown to a critic it would anchor the critique
      ...(mine || ctx.isCourseTeacher(me, w.courseId) ? { held: w.held, hidden: !!w.hiddenAt, flags: w.held ? w.flags : [], self: w.self ?? null } : {}),
    };
  };
  const critView = (c: Critique, w: Work) => ({
    id: c.id, kind: c.kind, reviewer: { id: c.reviewerId, name: ctx.nameOf(c.reviewerId) }, mine: c.reviewerId === me,
    lenses: c.lenses, strongest: c.strongest, focus: c.focus, like: c.like, wish: c.wish, whatIf: c.whatIf,
    helpful: c.helpful, canMarkHelpful: w.userId === me && !c.helpful, createdAt: c.createdAt,
  });

  // ---- GET /studio ----------------------------------------------------------
  if (method === "GET" && path === "/studio") {
    const courseId = ctx.query.get("courseId") || ctx.defaultCourse(me);
    const course = ctx.course(courseId);
    const teacher = !!course && ctx.isCourseTeacher(me, course.id);
    if (course && !teacher && !ctx.isEnrolled(me, course.id)) return err(403, "NOT_ENROLLED");
    const disc = disciplineOfCourse(course);
    if (!course || !disc) {
      return { status: 200, body: { courseId: course?.id ?? null, courseTitle: course?.title ?? null, discipline: null, role: teacher ? "teacher" : "student" } };
    }
    const inCourse = store.works().filter((w) => w.courseId === course.id);
    const latest = inCourse.filter((w) => latestOf(w.rootId).id === w.id);
    const myLatest = latest.filter((w) => w.userId === me).sort((a, b) => b.createdAt - a.createdAt);
    const others = latest.filter((w) => w.userId !== me && visible(w));
    const lensList = disciplineInfo(disc).lenses;
    // the teacher's own briefs first, the one closing soonest on top; then today's warm-up and the week's jam
    const fromTeacher = store.briefs().filter((b) => b.courseId === course.id && briefIsOpen(b, now)).sort((a, b) => a.closesAt - b.closesAt)
      .map((b) => ({ id: `class:${b.id}`, kind: "class" as const, discipline: disc, title: b.title, prompt: b.prompt, constraint: b.constraint, twist: b.twist, deliverable: b.deliverable, minutes: 0, period: dayOf(b.closesAt), closesAt: b.closesAt, lenses: lensList }));
    const briefs = [...fromTeacher, warmupBrief(disc, now), jamBrief(disc, now)].map((b) => {
      const mine = myLatest.find((w) => w.brief.id === b.id);
      return { ...b, mine: mine ? view(mine) : null };
    });
    // Fewest critiques first, so everyone's work gets looked at; among equals the work of
    // someone who critiques others comes first (soft reciprocity), then the oldest.
    const givenBy = new Map<string, number>();
    for (const c of store.critiques()) givenBy.set(c.reviewerId, (givenBy.get(c.reviewerId) ?? 0) + 1);
    const critQueue = others.filter((w) => !critsOf(w.id).some((c) => c.reviewerId === me))
      .sort((a, b) => critsOf(a.id).length - critsOf(b.id).length
        || (givenBy.get(b.userId) ?? 0) - (givenBy.get(a.userId) ?? 0) || a.createdAt - b.createdAt).slice(0, 6);
    const showcase = [...others, ...myLatest.filter(visible)]
      .sort((a, b) => Number(b.spotlight) - Number(a.spotlight) || b.createdAt - a.createdAt).slice(0, 30);

    const myAll = store.works().filter((w) => w.userId === me);
    const given = store.critiques().filter((c) => c.reviewerId === me);
    const myIds = new Set(myAll.map((w) => w.id));
    const received = store.critiques().filter((c) => myIds.has(c.workId));
    const stats = {
      works: new Set(myAll.map((w) => w.rootId)).size,
      revisions: myAll.filter((w) => w.version > 1).length,
      critiquesGiven: given.length,
      critiquesReceived: received.length,
      helpfulMarks: given.filter((c) => c.helpful).length,
      makingDays: new Set(myAll.map((w) => dayOf(w.createdAt))).size,
    };
    const ms = (id: string, title: string, how: string, have: number, need: number) => ({ id, title, how, have: Math.min(have, need), need, done: have >= need });
    const milestones = [
      ms("first-share", "Первая публикация", "Поделитесь работой с классом", stats.works, 1),
      ms("second-draft", "Вторая версия", "Опубликуйте новую версию с учётом разбора", stats.revisions, 1),
      ms("crit-partner", "Помощник-разборщик", "Оставьте пять разборов", stats.critiquesGiven, 5),
      ms("helpful-eye", "Полезный совет", "Три ваших разбора отметили как полезные", stats.helpfulMarks, 3),
      ms("jam-finisher", "Практика завершена", "Завершите еженедельную практику", new Set(myAll.filter((w) => w.brief.kind === "jam").map((w) => w.rootId)).size, 1),
      ms("maker-week", "Неделя творчества", "Публикуйте работы в течение пяти разных дней", stats.makingDays, 5),
    ];
    return { status: 200, body: {
      courseId: course.id, courseTitle: course.title, discipline: disciplineInfo(disc), role: teacher ? "teacher" : "student",
      peerText: ctx.peerText(me), briefs,
      sketchbookLeftToday: Math.max(0, SKETCHBOOK_PER_DAY - myAll.filter((w) => w.brief.kind === "free" && w.version === 1 && dayOf(w.createdAt) === dayOf(now)).length),
      myWorks: myLatest.map(view), critQueue: critQueue.map(view), showcase: showcase.map(view),
      held: teacher ? latest.filter((w) => w.held && !w.hiddenAt).map(view) : [],
      stats, milestones, xp: STUDIO_XP, levels: LENS_LEVELS,
      critiqueXpLeftToday: Math.max(0, CRITIQUE_XP_PER_DAY - paidCritiquesToday(me)),
    } };
  }

  // ---- POST /studio/works ----------------------------------------------------
  if (method === "POST" && path === "/studio/works") {
    const reviseOf = typeof body.reviseOf === "string" ? store.work(body.reviseOf) : undefined;
    if (body.reviseOf != null && (!reviseOf || reviseOf.userId !== me)) return err(404, "NO_WORK");
    let courseId: string, disc: DisciplineId, brief: Work["brief"];
    if (reviseOf) {
      if (latestOf(reviseOf.rootId).id !== reviseOf.id) return err(409, "NOT_LATEST_VERSION");
      if (reviseOf.hiddenAt) return err(409, "WORK_HIDDEN");
      if (!critsOf(reviseOf.id).length) return err(409, "NEEDS_CRITIQUE_FIRST");
      ({ courseId, discipline: disc, brief } = reviseOf);
    } else {
      courseId = typeof body.courseId === "string" && body.courseId ? body.courseId : ctx.defaultCourse(me);
      const course = ctx.course(courseId);
      const d = disciplineOfCourse(course);
      if (!course || !d) return err(404, "NO_STUDIO_FOR_COURSE");
      disc = d;
      if (body.briefId === "free") {
        // sketchbook: anything made for its own sake; it earns nothing on purpose
        const today = store.works().filter((w) => w.userId === me && w.brief.kind === "free" && w.version === 1 && dayOf(w.createdAt) === dayOf(now)).length;
        if (today >= SKETCHBOOK_PER_DAY) return err(429, "SKETCHBOOK_FULL_TODAY");
        brief = { id: `free:${d}:${uuid()}`, kind: "free", title: "Личный блокнот", prompt: "Работа, которую вы создали просто потому, что вам этого хотелось.", constraint: null, twist: null };
      } else if (typeof body.briefId === "string" && body.briefId.startsWith("class:")) {
        const cb = store.brief(body.briefId.slice("class:".length));
        if (!cb || cb.courseId !== courseId || !briefIsOpen(cb, now)) return err(409, "BRIEF_CLOSED");
        const bid = `class:${cb.id}`;
        if (store.works().some((w) => w.userId === me && w.brief.id === bid)) return err(409, "ALREADY_SHARED", { hint: "post a new version of your work instead" });
        brief = { id: bid, kind: "class", title: cb.title, prompt: cb.prompt, constraint: cb.constraint, twist: cb.twist };
      } else {
        const b = currentBrief(String(body.briefId ?? ""), now);
        if (!b || b.discipline !== d) return err(409, "BRIEF_CLOSED");
        if (store.works().some((w) => w.userId === me && w.courseId === courseId && w.brief.id === b.id)) return err(409, "ALREADY_SHARED", { hint: "post a new version of your work instead" });
        brief = { id: b.id, kind: b.kind, title: b.title, prompt: b.prompt, constraint: b.constraint, twist: b.twist };
      }
    }
    if (!ctx.isEnrolled(me, courseId)) return err(403, "NOT_ENROLLED");
    const title = clean(body.title, MAX_TITLE), text = clean(body.text, MAX_TEXT), processNote = clean(body.processNote, MAX_NOTE), changeNote = clean(body.changeNote, MAX_NOTE);
    const link = safeLink(body.link);
    if (!title) return err(400, "TITLE_REQUIRED");
    if (body.link && !link) return err(400, "BAD_LINK", { hint: "an https:// link to your work" });
    if (!link && !text) return err(400, "WORK_REQUIRED", { hint: "a link to the work or the text itself" });
    if (!processNote) return err(400, "PROCESS_NOTE_REQUIRED", { hint: "what you tried and what you would do next" });
    if (reviseOf && !changeNote) return err(400, "CHANGE_NOTE_REQUIRED", { hint: "what you changed in answer to the critique" });
    const lensIds = disciplineInfo(disc).lenses.map((l) => l.id);
    const askLens = typeof body.askLens === "string" && body.askLens ? body.askLens : null;
    if (askLens && !lensIds.includes(askLens)) return err(400, "BAD_ASK_LENS");
    const askText = clean(body.askText, 200);
    if (askText) {
      // the author's question is read by classmates: it follows the same rules as a written critique
      if (!ctx.peerText(me)) return err(403, "TEXT_NOT_ALLOWED", { hint: "choose the lens you want eyes on" });
      const askFlags = prefilter(askText);
      if (askFlags.length) return err(422, "TEXT_FLAGGED", { flags: askFlags });
    }
    let self: Record<string, number> | null = null;
    if (body.self && typeof body.self === "object") {
      self = {};
      for (const lid of lensIds) {
        const v = Number((body.self as Record<string, unknown>)[lid]);
        if (!Number.isInteger(v) || v < 1 || v > 4) return err(400, "SELF_LENS_REQUIRED", { lens: lid });
        self[lid] = v;
      }
    }
    const flags = workFlags(title, text, processNote, changeNote);
    const id = uuid();
    const w: Work = {
      id, userId: me, courseId, discipline: disc, brief, title, link, text: text || null, processNote, changeNote: reviseOf ? changeNote : "",
      askLens, askText, self,
      version: reviseOf ? reviseOf.version + 1 : 1, rootId: reviseOf ? reviseOf.rootId : id, previousId: reviseOf?.id ?? null,
      createdAt: now, flags, held: flags.length > 0, hiddenAt: null, spotlight: false,
    };
    store.putWork(w);
    let xp = 0;
    if (brief.kind === "free") xp = 0;
    else if (!reviseOf) { ctx.earn(me, "work_shared", w.rootId); xp = STUDIO_XP.work_shared; }
    else if (w.version <= 1 + PAID_REVISIONS) { ctx.earn(me, "work_revised", w.id); xp = STUDIO_XP.work_revised; }
    return { status: 201, body: { work: view(w), xp, held: w.held } };
  }

  // ---- the teacher's own briefs ----
  if (method === "POST" && path === "/studio/briefs") {
    const course = ctx.course(String(body.courseId ?? ""));
    if (!course || !ctx.isCourseTeacher(me, course.id)) return err(403, "FORBIDDEN");
    if (!disciplineOfCourse(course)) return err(409, "NO_STUDIO_FOR_COURSE");
    const title = clean(body.title, MAX_TITLE), prompt = clean(body.prompt, 400);
    if (!title) return err(400, "TITLE_REQUIRED");
    if (!prompt) return err(400, "PROMPT_REQUIRED", { hint: "what the learners should make" });
    const days = Number(body.days ?? 7);
    if (!Number.isInteger(days) || days < 1 || days > BRIEF_MAX_DAYS) return err(400, "BAD_DAYS", { hint: `1 to ${BRIEF_MAX_DAYS} days` });
    // a wall of open briefs is no brief at all
    if (store.briefs().filter((b) => b.courseId === course.id && briefIsOpen(b, now)).length >= OPEN_BRIEFS_PER_COURSE) return err(409, "TOO_MANY_OPEN_BRIEFS", { hint: "close one first" });
    const b: ClassBrief = {
      id: uuid(), courseId: course.id, authorId: me, title, prompt,
      constraint: clean(body.constraint, 200) || null, twist: clean(body.twist, 200) || null,
      deliverable: clean(body.deliverable, 300) || "Your work, with a note on what you tried.",
      createdAt: now, closesAt: now + days * 86_400_000, closedAt: null,
    };
    store.putBrief(b);
    return { status: 201, body: { brief: b } };
  }
  const briefClose = /^\/studio\/briefs\/([^/]+)\/close$/.exec(path);
  if (briefClose && method === "POST") {
    const b = store.brief(briefClose[1]!);
    if (!b || !ctx.isCourseTeacher(me, b.courseId)) return err(404, "NO_BRIEF");
    // works already shared stay on the wall and can still be critiqued and revised
    if (briefIsOpen(b, now)) store.putBrief({ ...b, closedAt: now });
    return { status: 200, body: { brief: store.brief(b.id) } };
  }

  const workRoute = /^\/studio\/works\/([^/]+)(?:\/(critiques|hide|spotlight|approve))?$/.exec(path);
  if (workRoute) {
    const w = store.work(workRoute[1]!);
    if (!w || !mayOpen(w)) return err(404, "NO_WORK");
    const action = workRoute[2];
    const teacher = ctx.isCourseTeacher(me, w.courseId);

    // ---- GET /studio/works/:id ----
    if (method === "GET" && !action) {
      const cs = critsOf(w.id).sort((a, b) => a.createdAt - b.createdAt);
      const full = w.userId === me || teacher;
      const lenses = disciplineInfo(w.discipline).lenses;
      return { status: 200, body: {
        work: view(w), lenses, levels: LENS_LEVELS,
        // the author and the teacher read every critique; a classmate reads their own
        critiques: cs.filter((c) => full || c.reviewerId === me).map((c) => critView(c, w)),
        ...(full && cs.length ? { summary: summarize(cs, lenses, w.self) } : {}),
        versions: versionsOf(w.rootId).filter((v) => v.id === w.id || mayOpen(v)).map((v) => ({ id: v.id, version: v.version, createdAt: v.createdAt, changeNote: v.changeNote })),
      } };
    }

    // ---- POST /studio/works/:id/critiques ----
    if (method === "POST" && action === "critiques") {
      if (w.userId === me) return err(403, "OWN_WORK");
      if (!visible(w) && !teacher) return err(404, "NO_WORK");
      if (!teacher && !ctx.isEnrolled(me, w.courseId)) return err(403, "NOT_ENROLLED");
      if (critsOf(w.id).some((c) => c.reviewerId === me)) return err(409, "ALREADY_CRITIQUED");
      const lensIds = disciplineInfo(w.discipline).lenses.map((l) => l.id);
      const raw = (body.lenses && typeof body.lenses === "object" ? body.lenses : {}) as Record<string, unknown>;
      const lenses: Record<string, number> = {};
      for (const id of lensIds) {
        const v = Number(raw[id]);
        if (!Number.isInteger(v) || v < 1 || v > 4) return err(400, "LENS_REQUIRED", { lens: id });
        lenses[id] = v;
      }
      const strongest = String(body.strongest ?? ""), focus = String(body.focus ?? "");
      if (!lensIds.includes(strongest) || !lensIds.includes(focus)) return err(400, "STRONGEST_AND_FOCUS_REQUIRED");
      if (strongest === focus) return err(400, "STRONGEST_IS_FOCUS", { hint: "name one thing that works and a different one to work on" });
      const like = clean(body.like, MAX_CRIT), wish = clean(body.wish, MAX_CRIT), whatIf = clean(body.whatIf, MAX_CRIT);
      if (like || wish || whatIf) {
        if (!freeTextBetween(me, w)) return err(403, "TEXT_NOT_ALLOWED", { hint: "use the lenses; written comments between classmates are switched off" });
        const flags = [...new Set([like, wish, whatIf].flatMap((t) => prefilter(t)))];
        if (flags.length) return err(422, "TEXT_FLAGGED", { flags, hint: "talk about the work, kindly, without links or personal details" });
      }
      const paid = paidCritiquesToday(me) < CRITIQUE_XP_PER_DAY;
      const c: Critique = { id: uuid(), workId: w.id, reviewerId: me, kind: teacher ? "teacher" : "peer", lenses, strongest, focus, like, wish, whatIf, helpful: false, xp: paid, createdAt: now };
      store.putCritique(c);
      if (paid) ctx.earn(me, "critique_given", c.id);
      return { status: 201, body: { critique: critView(c, w), xp: paid ? STUDIO_XP.critique_given : 0 } };
    }

    // ---- moderation ----
    if (method === "POST" && action === "hide") {
      // the author may withdraw their own work; only the teacher brings one back
      const hidden = body.hidden !== false;
      if (!teacher && !(w.userId === me && hidden)) return err(403, "FORBIDDEN");
      store.putWork({ ...w, hiddenAt: hidden ? now : null, spotlight: hidden ? false : w.spotlight });
      return { status: 200, body: { work: view(store.work(w.id)!) } };
    }
    if (method === "POST" && (action === "spotlight" || action === "approve")) {
      if (!teacher) return err(403, "FORBIDDEN");
      if (action === "approve") store.putWork({ ...w, held: false });
      else {
        if (!visible(w)) return err(409, "WORK_NOT_VISIBLE");
        store.putWork({ ...w, spotlight: body.on !== false });
      }
      return { status: 200, body: { work: view(store.work(w.id)!) } };
    }
    return err(405, "METHOD_NOT_ALLOWED");
  }

  // ---- POST /studio/critiques/:id/helpful ----
  const helpful = /^\/studio\/critiques\/([^/]+)\/helpful$/.exec(path);
  if (helpful && method === "POST") {
    const c = store.critique(helpful[1]!);
    const w = c && store.work(c.workId);
    if (!c || !w || w.userId !== me) return err(404, "NO_CRITIQUE");
    if (c.helpful) return { status: 200, body: { critique: critView(c, w) } };
    const next = { ...c, helpful: true };
    store.putCritique(next);
    ctx.earn(c.reviewerId, "critique_helpful", c.id);
    return { status: 200, body: { critique: critView(next, w) } };
  }
  return err(404, "NO_ROUTE");
}

/** What the critiques agree on, for the author: the average level of each lens and the most named strength and focus. */
export function summarize(cs: Critique[], lenses: CritiqueLens[], self: Record<string, number> | null = null) {
  const top = (key: "strongest" | "focus") => {
    const n = new Map<string, number>();
    for (const c of cs) n.set(c[key], (n.get(c[key]) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1] || lenses.findIndex((l) => l.id === a[0]) - lenses.findIndex((l) => l.id === b[0]))[0]?.[0] ?? null;
  };
  return {
    count: cs.length,
    // `self` beside `avg`: where the author's eye and the critics' differ is what to look at next
    lenses: lenses.map((l) => ({ id: l.id, label: l.label, avg: Math.round((cs.reduce((a, c) => a + (c.lenses[l.id] ?? 0), 0) / cs.length) * 10) / 10, self: self?.[l.id] ?? null })),
    strongest: top("strongest"), focus: top("focus"),
  };
}

export type { DisciplineInfo };
