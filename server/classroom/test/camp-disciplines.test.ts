import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Server } from "node:http";
import { apiFor, makeStores } from "../src/boot";
import { issueSession, register } from "../src/auth";
import { serverIdentity } from "../src/classerver";
import { createCourse, enroll, publishCourse } from "../src/courses";
import { hydrateCampStars, hydrateStudio, PgWriter, wireCampStars, wireStudio, type Q } from "../src/pg";
import { memTrainingCampStore, recallAfter } from "../src/training-camp";
import { memStudioStore } from "../src/studio";
import { playQuiz, type Call } from "./quiz-helper";

const DAY = 86_400_000;

describe("the Camp, the Skill map and the Studio follow the course's creative discipline (HTTP)", () => {
  let srv: Server, baseUrl = "", tok = "", courseId = "";
  const stores = makeStores();
  const tokens: Record<string, string> = {};
  const call: Call = async (method, path, body) => {
    const r = await fetch(`${baseUrl}${path}`, { method, headers: { "content-type": "application/json", ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, body: (await r.json()) as any };
  };
  const as = (who: string) => { tok = tokens[who]!; };

  beforeAll(async () => {
    const mk = (name: string) => {
      const u = register(stores.store, { region: "in", email: `${name}@example.com`, displayName: name, password: "pw-123456", birthYear: 2000 });
      tokens[name] = issueSession(stores.store, u, "in", stores.schools).token;
      return u;
    };
    const teacher = mk("teacher"), mira = mk("mira"), noor = mk("noor");
    stores.store.putRole({ userId: teacher.id, kind: "teacher", scope: {} });
    mk("loner");
    const c = createCourse(stores.courses, teacher.id, { title: "Animation 1", region: "in", curriculumTags: { subject: "animation" } });
    publishCourse(stores.courses, c, [{ title: "Bouncing ball", durationSec: 300, packageUri: "demo://anim/1" }]);
    courseId = c.id;
    enroll(stores.courses, mira.id, c.id, "in");
    enroll(stores.courses, noor.id, c.id, "in");
    const api = apiFor(stores, {}, serverIdentity());
    srv = await new Promise<Server>((resolve) => { const s = api.listen(0, "127.0.0.1", () => resolve(s)); });
    const addr = srv.address();
    baseUrl = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
  });
  afterAll(async () => { await new Promise<void>((resolve) => srv.close(() => resolve())); });

  it("with no course in the request the server picks the learner's course and its discipline", async () => {
    as("mira");
    const ov = await call("GET", "/training-camp/overview");
    expect(ov.status).toBe(200);
    expect(ov.body.courseId).toBe(courseId);
    expect(ov.body.discipline.id).toBe("animation");
    expect(ov.body.drills.map((d: any) => d.id)).toContain("animation:dummy-match");
    expect(ov.body.bossBlueprints[0].bossNameRu).toBe("Призрак невесомости");
    expect(JSON.stringify(ov.body)).not.toMatch(/"(correctIndex|correct|explanationRu)"/);
    // the legacy default the old client sent means "my course" too
    expect((await call("GET", "/training-camp/overview?courseId=course-math-5")).body.discipline.id).toBe("animation");
    expect((await call("GET", "/training-camp/duels")).body.duels).toEqual([]);
    expect((await call("GET", "/disciplines")).body.disciplines).toHaveLength(7);
  });

  it("a learner with no creative course keeps the old content", async () => {
    as("loner");
    const ov = await call("GET", "/training-camp/overview");
    expect(ov.body.courseId).toBe("course-math-5");
    expect(ov.body.discipline).toBeUndefined();
    expect((await call("GET", "/studio")).body.discipline).toBeNull();
  });

  it("the teacher of the course sees the same discipline", async () => {
    as("teacher");
    expect((await call("GET", "/training-camp/constellation")).body.discipline.id).toBe("animation");
    expect((await call("GET", "/studio")).body).toMatchObject({ role: "teacher", courseId });
  });

  it("a drill of the discipline is graded by the server", async () => {
    as("mira");
    const run = await playQuiz(call, stores.quizzes, { kind: "drill", ref: "animation:dummy-whatif" });
    expect(run.finish!.status).toBe(200);
    expect(run.finish!.body.stats.scorePct).toBe(100);
    const sprint = await call("POST", "/quiz/start", { kind: "sprint", ref: "sprint" });
    expect(sprint.body.questions).toHaveLength(10);
    const boss = await call("POST", "/quiz/start", { kind: "boss_shadow", ref: "animation:shadow" });
    expect(boss.body.questions).toHaveLength(3);
  });

  it("the map starts honest, a mastered star opens the next ones, and it dims when it is due", async () => {
    as("mira");
    const start = (await call("GET", "/training-camp/constellation")).body;
    expect(start.constellationTitleRu).toBe("Созвездие аниматора");
    expect(start.summary).toMatchObject({ totalStars: 8, masteredCount: 0, inProgressCount: 1, lockedCount: 7, overallHarmonyPct: 0 });
    const root = start.nodes.find((n: any) => n.prereqIds.length === 0);

    // two of three right is not mastery
    const weak = await playQuiz(call, stores.quizzes, { kind: "constellation_boost", ref: root.id }, 2);
    expect(weak.finish!.status).toBe(200);
    let g = (await call("GET", "/training-camp/constellation")).body;
    expect(g.nodes.find((n: any) => n.id === root.id).status).toBe("in_progress");
    expect(g.summary.lockedCount).toBe(7);

    const ok = await playQuiz(call, stores.quizzes, { kind: "constellation_boost", ref: root.id });
    expect(ok.finish!.status).toBe(200);
    g = (await call("GET", "/training-camp/constellation")).body;
    const rootNow = g.nodes.find((n: any) => n.id === root.id);
    expect(rootNow).toMatchObject({ status: "mastered", lastReviewedDaysAgo: 0 });
    expect(rootNow.masteryPct).toBeGreaterThanOrEqual(92);
    expect(g.nodes.filter((n: any) => n.status === "in_progress").map((n: any) => n.id).sort()).toEqual([...root.unlocksIds].sort());
    // another learner's map is untouched
    as("noor");
    expect((await call("GET", "/training-camp/constellation")).body.summary.masteredCount).toBe(0);

    as("mira");
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + (rootNow.fsrsStabilityDays + 10) * DAY + 3600e3); // + the seconds the quiz helper spent
      const later = (await call("GET", "/training-camp/constellation")).body;
      const faded = later.nodes.find((n: any) => n.id === root.id);
      expect(faded.status).toBe("fading_review_due");
      expect(faded.masteryPct).toBeLessThan(rootNow.masteryPct);
      expect(faded.lastReviewedDaysAgo).toBe(rootNow.fsrsStabilityDays + 10);
      // what it opened stays open
      expect(later.summary.lockedCount).toBe(g.summary.lockedCount);
    } finally { vi.useRealTimers(); }
  });

  it("studio over HTTP: sharing and critique pay XP through the same ledger as the rest", async () => {
    as("mira");
    const xp0 = (await call("GET", "/gamify")).body.xp;
    const home = (await call("GET", "/studio")).body;
    expect(home.discipline.id).toBe("animation");
    const shared = await call("POST", "/studio/works", { briefId: home.briefs[0].id, title: "Heavy ball", link: "https://example.org/ball.mp4", processNote: "Spacing chart first, then the squash frame." });
    expect(shared.status).toBe(201);
    const after = (await call("GET", "/gamify")).body;
    expect(after.xp - xp0).toBe(30);
    expect(after.streak.current).toBeGreaterThanOrEqual(1);

    as("noor");
    const queue = (await call("GET", "/studio")).body.critQueue;
    expect(queue.map((w: any) => w.title)).toEqual(["Heavy ball"]);
    const nx0 = (await call("GET", "/gamify")).body.xp;
    const crit = await call("POST", `/studio/works/${queue[0].id}/critiques`, { lenses: { readability: 4, weight: 2, appeal: 3, polish: 3 }, strongest: "readability", focus: "weight", wish: "I wish the ball stayed longer at the top." });
    expect(crit.status).toBe(201);
    expect((await call("GET", "/gamify")).body.xp - nx0).toBe(15);

    as("mira");
    const detail = (await call("GET", `/studio/works/${shared.body.work.id}`)).body;
    expect(detail.summary).toMatchObject({ count: 1, strongest: "readability", focus: "weight" });
    await call("POST", `/studio/critiques/${detail.critiques[0].id}/helpful`);
    as("noor");
    expect((await call("GET", "/gamify")).body.xp - nx0).toBe(25);
    // adults registered outside a school may write to each other; the same text with an insult is refused
    as("loner");
    expect((await call("GET", `/studio/works/${shared.body.work.id}`)).status).toBe(404);
  });
  it("the teacher sees the class's practice: who is waiting, who is quiet, which skills are missing", async () => {
    as("noor");
    const home = (await call("GET", "/studio")).body;
    const waiting = (await call("POST", "/studio/works", { briefId: home.briefs[0].id, title: "Sad flour sack", text: "Four poses of a flour sack.", processNote: "Thumbnails first." })).body.work;
    await call("POST", "/studio/works", { briefId: "free", title: "My number", text: "Call me on 9876543210", processNote: "oops" });
    const wb = (await call("POST", "/workbench/rounds", { instrument: "easing-match" })).body;
    await call("POST", `/workbench/rounds/${wb.roundId}/attempt`, { values: wb.target });

    as("mira");
    expect((await call("GET", `/courses/${courseId}/studio-overview`)).status).toBe(403);
    as("loner");
    expect((await call("GET", `/courses/${courseId}/studio-overview`)).status).toBe(403);

    as("teacher");
    const ov = (await call("GET", `/courses/${courseId}/studio-overview`)).body;
    expect(ov.discipline).toEqual({ id: "animation", title: "Анимация" });
    expect(ov.totals).toMatchObject({ learners: 2, works: 2, critiques: 1, sharedThisWeek: 2 });
    // rows in name order, never by score
    expect(ov.learners.map((l: any) => l.name)).toEqual(["mira", "noor"]);
    const [mira, noor] = ov.learners;
    expect(mira).toMatchObject({ works: 1, critiquesReceived: 1, critiquesGiven: 0, waiting: 0, skillsMastered: 1, quiet: false });
    expect(noor).toMatchObject({ works: 2, critiquesGiven: 1, waiting: 1, workbenchRounds: 1, skillsMastered: 0 });
    expect(ov.attention.waiting.map((w: any) => w.id)).toEqual([waiting.id]);
    expect(ov.attention.held.map((w: any) => w.title)).toEqual(["My number"]);
    expect(ov.attention.held[0].flags).toContain("pii");
    expect(ov.attention.quiet).toEqual([]);
    // the skill map of the class: one of two holds the first skill, nobody the second
    expect(ov.skills).toHaveLength(8);
    expect(ov.skills[0]).toMatchObject({ id: "timing-spacing", mastered: 1, notStarted: 1 });
    expect(ov.skills[1]).toMatchObject({ mastered: 0 });
    expect(ov.reteach).toBe(ov.skills[1].id);
    expect(ov.workbench.find((x: any) => x.id === "easing-match")).toMatchObject({ tried: 1, medianBest: 100 });
    expect(ov.workbench.map((x: any) => x.id)).not.toContain("pitch-ear");

    // the teacher's own brief: who answered it, and who has not yet
    const cb = (await call("POST", "/studio/briefs", { courseId, title: "Heavy and light", prompt: "Two balls of different weight in one shot.", days: 5 })).body.brief;
    as("mira");
    await call("POST", "/studio/works", { briefId: `class:${cb.id}`, title: "Two balls", link: "https://example.org/two.mp4", processNote: "Spacing charts for both." });
    as("teacher");
    const withBrief = (await call("GET", `/courses/${courseId}/studio-overview`)).body;
    expect(withBrief.briefs).toEqual([expect.objectContaining({ id: cb.id, title: "Heavy and light", open: true, shared: 1, notYet: ["noor"] })]);

    // a hidden work can be found again and restored
    await call("POST", `/studio/works/${waiting.id}/hide`, { hidden: true });
    const after = (await call("GET", `/courses/${courseId}/studio-overview`)).body;
    expect(after.attention.hidden.map((w: any) => w.id)).toEqual([waiting.id]);
    expect(after.attention.waiting.map((w: any) => w.title)).toEqual(["Two balls"]); // the hidden one is gone from the list
    await call("POST", `/studio/works/${waiting.id}/hide`, { hidden: false });
    expect((await call("GET", `/courses/${courseId}/studio-overview`)).body.attention.hidden).toEqual([]);

    // nobody active for more than a week is "quiet"
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + 9 * DAY);
      expect((await call("GET", `/courses/${courseId}/studio-overview`)).body.attention.quiet.map((l: any) => l.name)).toEqual(["mira", "noor"]);
    } finally { vi.useRealTimers(); }
  });

  it("the course's discipline is one field the owner can set without losing the other tags", async () => {
    as("teacher");
    stores.courses.courseById(courseId)!.curriculumTags = { subject: "animation", board: "CBSE", grade: "7" };
    const dash = (await call("GET", "/teacher/dashboard")).body;
    expect(dash.courses.find((c: any) => c.courseId === courseId).discipline).toBe("animation");
    const set = await call("PUT", `/courses/${courseId}/discipline`, { discipline: "sound-design" });
    expect(set.body).toMatchObject({ discipline: "sound-design", curriculumTags: { subject: "animation", board: "CBSE", grade: "7", discipline: "sound-design" } });
    expect((await call("GET", "/studio")).body.discipline.id).toBe("sound-design");
    expect((await call("PUT", `/courses/${courseId}/discipline`, { discipline: "cooking" })).body.error).toBe("BAD_DISCIPLINE");
    as("mira");
    expect((await call("PUT", `/courses/${courseId}/discipline`, { discipline: "3d-art" })).status).toBe(403);
    as("teacher");
    // clearing it falls back to the subject tag
    expect((await call("PUT", `/courses/${courseId}/discipline`, { discipline: null })).body).toMatchObject({ discipline: "animation", curriculumTags: { subject: "animation", board: "CBSE", grade: "7" } });
  });
});

describe("recall curve", () => {
  it("is 90% at the stability and falls slowly after it", () => {
    expect(recallAfter(0, 14)).toBe(1);
    expect(recallAfter(14, 14)).toBeCloseTo(0.9, 5);
    expect(recallAfter(28, 14)).toBeCloseTo(0.818, 2);
    expect(recallAfter(5, 0)).toBe(0);
  });
});

describe("postgres write-through for stars and studio", () => {
  const fake = (): Q & { calls: { sql: string; params: unknown[] }[]; rows: Record<string, unknown[]> } => {
    const calls: { sql: string; params: unknown[] }[] = [];
    return {
      calls, rows: {},
      async query(sql: string, params: unknown[] = []) {
        calls.push({ sql, params });
        const key = Object.keys(this.rows).find((k) => sql.includes(k));
        return { rows: (key ? this.rows[key] : []) ?? [] };
      },
    };
  };

  it("writes a star boost, a work and a critique, and reads them back on boot", async () => {
    const q = fake();
    const camp = memTrainingCampStore({ seedDefaults: false }), studio = memStudioStore();
    const writer = new PgWriter(q);
    wireCampStars(writer, camp);
    wireStudio(writer, studio);
    const boost = { key: "u|c|animation:arcs", masteryPct: 95, fsrsStabilityDays: 14, status: "mastered" as const, at: 5 };
    camp.putStarBoost(boost);
    const work = { id: "w1", courseId: "c", userId: "u" } as never;
    const crit = { id: "k1", workId: "w1", reviewerId: "v" } as never;
    const classBrief = { id: "b1", courseId: "c", authorId: "t", title: "Brief" } as never;
    studio.putBrief(classBrief);
    studio.putWork(work);
    studio.putCritique(crit);
    await writer.drain();
    expect(q.calls.map((c) => c.sql.split(" ").slice(0, 3).join(" "))).toEqual(["insert into camp_star_boosts", "insert into studio_briefs", "insert into studio_works", "insert into studio_critiques"]);
    expect(q.calls[0]!.params).toEqual([boost.key, JSON.stringify(boost)]);
    expect(q.calls[2]!.params.slice(0, 3)).toEqual(["w1", "c", "u"]);

    const q2 = fake();
    q2.rows = { camp_star_boosts: [{ doc: JSON.stringify(boost) }], studio_works: [{ doc: work }], studio_critiques: [{ doc: crit }], studio_briefs: [{ doc: classBrief }] };
    const camp2 = memTrainingCampStore({ seedDefaults: false }), studio2 = memStudioStore();
    await hydrateCampStars(q2, camp2);
    await hydrateStudio(q2, studio2);
    expect(camp2.starBoosts()).toEqual([boost]);
    expect(studio2.work("w1")).toEqual(work);
    expect(studio2.critiques()).toEqual([crit]);
    expect(studio2.briefs()).toEqual([classBrief]);
  });
});
