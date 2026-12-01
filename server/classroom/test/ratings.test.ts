import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import {
  BASELINE_N, courseRatings, difficultyForLevel, growthOf, learnerView, memRatingsStore, missionScoreOf,
  MISSIONS_PER_DAY, RAPID_GUESS_MS, sponsorView, teamRatings, type AssessmentEvent, type MissionResult,
} from "../src/ratings";
import { makeStores, apiFor } from "../src/boot";
import { register, issueSession } from "../src/auth";
import { createCourse } from "../src/courses";
import { serverIdentity } from "../src/classerver";

const ev = (userId: string, i: number, level: number, correct: boolean, responseMs: number | null = 8_000, independent = true): AssessmentEvent => ({
  userId, courseId: "c1", itemId: `u${i}:L${level}`, difficulty: difficultyForLevel(level), correct, responseMs, independent, at: 1_000_000 + i * 60_000,
});

describe("growth: honest baseline", () => {
  it("collects until enough independent, non-rushed answers", () => {
    const g = growthOf([ev("a", 1, 3, true), ev("a", 2, 3, true)]);
    expect(g.status).toBe("collecting");
    expect(g.growth).toBeNull();
  });

  it("an honest learner who improves shows positive growth", () => {
    const evs = [
      ...Array.from({ length: BASELINE_N }, (_, i) => ev("a", i, 4, i % 2 === 0)),            // ~50% at L4
      ...Array.from({ length: 12 }, (_, i) => ev("a", 100 + i, 6, true)),                       // then solves L6
    ];
    const g = growthOf(evs);
    expect(g.status).toBe("ready");
    expect(g.growth!).toBeGreaterThan(0.5);
    expect(g.reliable).toBe(true);
  });

  it("sandbagging with rushed wrong answers does not lower the baseline", () => {
    const rushed = Array.from({ length: 10 }, (_, i) => ev("s", i, 1, false, 600));          // 0.6 s "answers"
    const real = Array.from({ length: 14 }, (_, i) => ev("s", 50 + i, 6, true));
    const g = growthOf([...rushed, ...real]);
    expect(g.rapidGuessRate).toBeGreaterThan(0.3);
    expect(g.flags).toContain("frequent_rapid_guessing");
    // the rushed answers carried no information: the baseline comes from real work
    const honest = growthOf(real);
    expect(g.baseline).toBe(honest.baseline);
    expect(g.growth).toBe(honest.growth);
  });

  it("an answer with no served question (client skipped the stopwatch) does not count", () => {
    const g = growthOf(Array.from({ length: BASELINE_N }, (_, i) => ev("x", i, 5, true, null)));
    expect(g.status).toBe("collecting");
  });

  it("solving hard items early floors the baseline (fail-easy, pass-hard is caught)", () => {
    const evs = [
      ev("f", 0, 1, false), ev("f", 1, 1, false), ev("f", 2, 2, false), ev("f", 3, 1, false),
      ev("f", 4, 9, true), ev("f", 5, 1, false),
      ...Array.from({ length: 10 }, (_, i) => ev("f", 20 + i, 9, true)),
    ];
    const g = growthOf(evs);
    expect(g.flags).toContain("baseline_raised_by_hard_correct");
    expect(g.baseline!).toBeGreaterThanOrEqual(difficultyForLevel(9) - 1 - 1e-9);
  });

  it(`rapid-guess threshold is ${RAPID_GUESS_MS} ms`, () => {
    expect(growthOf(Array.from({ length: BASELINE_N }, (_, i) => ev("t", i, 5, true, RAPID_GUESS_MS))).status).toBe("ready");
    expect(growthOf(Array.from({ length: BASELINE_N }, (_, i) => ev("t", i, 5, true, RAPID_GUESS_MS - 1))).status).toBe("collecting");
  });
});

const mr = (userId: string, missionId: string, quality: number, day: number, teamKey: string | null = null): MissionResult => ({
  userId, courseId: "c1", missionId, teamKey, quality, at: Date.UTC(2026, 10, day, 12), source: "raid",
});

describe("missions and teams", () => {
  it("best attempt per mission, at most MISSIONS_PER_DAY per day", () => {
    const now = Date.UTC(2026, 10, 1, 13);
    const grind = Array.from({ length: 20 }, (_, i) => mr("g", `m${i}`, 100, 1));
    expect(missionScoreOf(grind, now).missionsCounted).toBe(MISSIONS_PER_DAY);
    const retries = [mr("r", "m1", 40, 1), mr("r", "m1", 90, 1), mr("r", "m1", 60, 1)];
    expect(missionScoreOf(retries, now).score).toBe(90);
  });

  it("a team scores its weakest member — one strong player cannot carry it", () => {
    const t = teamRatings([
      mr("a", "m1", 100, 1, "T1"), mr("b", "m1", 20, 1, "T1"),
      mr("c", "m1", 70, 1, "T2"), mr("d", "m1", 70, 1, "T2"),
    ]);
    expect(t.find((x) => x.teamKey === "T1")!.score).toBe(20);
    expect(t[0]!.teamKey).toBe("T2");
  });

  it("a member who joins later does not zero the team's earlier missions", () => {
    const t = teamRatings([
      mr("a", "m1", 90, 1, "T"), mr("b", "m1", 90, 1, "T"),
      mr("a", "m2", 80, 2, "T"), mr("b", "m2", 80, 2, "T"), mr("c", "m2", 80, 2, "T"),
    ]);
    expect(t[0]!.score).toBe(85);
  });
});

describe("visibility", () => {
  it("learner view has no other learner's identity; sponsors see names only for opted-in adults", () => {
    const store = memRatingsStore();
    for (const u of ["kid", "adult"]) for (let i = 0; i < 12; i++) store.addAssessment({ ...ev(u, i, 5, i > 3), courseId: "c1" });
    store.addMission(mr("kid", "m1", 80, 1, "T1"));
    store.addMission(mr("adult", "m1", 60, 1, "T1"));
    store.setTalentOptIn("adult", true);
    const cr = courseRatings(store, "c1");
    const mine = learnerView(cr, "kid");
    expect(JSON.stringify(mine)).not.toContain("adult");
    expect(mine.teams[0]).toMatchObject({ teamKey: "T1", score: 60 });
    const sp = sponsorView(cr, (u) => ({ name: u.toUpperCase(), adult: u === "adult", optIn: store.talentOptIn(u) }));
    expect(sp.talentPool.map((x) => x.name)).toEqual(["ADULT"]);
    expect(JSON.stringify(sp)).not.toContain("KID");
  });
});

describe("ratings API", () => {
  const stores = makeStores();
  let server: Server;
  let base = "";
  let teacherTok = "", kidTok = "", adultTok = "", sponsorTok = "", adminTok = "";
  let kidId = "", adultId = "", sponsorId = "", courseId = "";

  beforeAll(async () => {
    const mk = (email: string, name: string, birthYear: number) => register(stores.store, { region: "us", email, displayName: name, password: "pw-123456", birthYear });
    const teacher = mk("r-teacher@example.com", "Teacher", 1985);
    const adult = mk("r-adult@example.com", "Ravi", 2000);
    const sponsor = mk("r-sponsor@example.com", "Fund", 1975);
    const admin = mk("r-admin@example.com", "Admin", 1980);
    // a minor exists in the roster (created by the school, not self-registered)
    const kid = { ...adult, id: "kid-1", email: "kid@example.com", displayName: "Asha", birthYear: 2013 };
    stores.store.putUser(kid);
    kidId = kid.id; adultId = adult.id; sponsorId = sponsor.id;
    stores.store.putRole({ userId: teacher.id, kind: "teacher", scope: {} });
    stores.store.putRole({ userId: admin.id, kind: "platform_admin", scope: {} });
    const tok = (u: typeof teacher) => issueSession(stores.store, u, "us", stores.schools).token;
    teacherTok = tok(teacher); adultTok = tok(adult); sponsorTok = tok(sponsor); adminTok = tok(admin);
    kidTok = issueSession(stores.store, kid, "us", undefined as never).token;
    courseId = createCourse(stores.courses, teacher.id, { title: "Unreal Basics", region: "us" }).id;
    for (const u of [kidId, adultId]) for (let i = 0; i < 12; i++) stores.ratings.addAssessment({ ...ev(u, i, 5, i > 3), courseId });
    server = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
    await new Promise<void>((r) => server.once("listening", () => r()));
    const a = server.address();
    base = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
  });
  afterAll(async () => { await new Promise<void>((r) => server.close(() => r())); });

  const call = async (method: string, path: string, token?: string, body?: unknown) => {
    const r = await fetch(`${base}${path}`, {
      method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: r.status, body: await r.json() as any };
  };

  it("learner sees own growth; teacher view is staff-only", async () => {
    const me = await call("GET", `/ratings/${courseId}/me`, kidTok);
    expect(me.status).toBe(200);
    expect(me.body.growth.status).toBe("ready");
    expect((await call("GET", `/ratings/${courseId}/teacher`, kidTok)).status).toBe(403);
    const t = await call("GET", `/ratings/${courseId}/teacher`, teacherTok);
    expect(t.body.learners.map((l: any) => l.name).sort()).toEqual(["Asha", "Ravi"]);
  });

  it("minors cannot join the talent pool; sponsors see only opted-in adults by name", async () => {
    expect((await call("PUT", "/me/talent-pool", kidTok, { optIn: true })).status).toBe(403);
    expect((await call("PUT", "/me/talent-pool", adultTok, { optIn: true })).status).toBe(200);
    expect((await call("GET", `/ratings/${courseId}/sponsor`, sponsorTok)).status).toBe(403); // not yet a sponsor
    expect((await call("POST", "/admin/sponsors", teacherTok, { userId: sponsorId })).status).toBe(403);
    expect((await call("POST", "/admin/sponsors", adminTok, { userId: kidId })).status).toBe(400);
    expect((await call("POST", "/admin/sponsors", adminTok, { userId: sponsorId })).status).toBe(200);
    const sp = await call("GET", `/ratings/${courseId}/sponsor`, sponsorTok);
    expect(sp.status).toBe(200);
    expect(sp.body.talentPool.map((x: any) => x.name)).toEqual(["Ravi"]);
    expect(JSON.stringify(sp.body)).not.toContain("Asha");
  });

  it("only course staff record mission results", async () => {
    expect((await call("POST", `/ratings/${courseId}/missions`, kidTok, { userId: kidId, missionId: "defence", quality: 100 })).status).toBe(403);
    expect((await call("POST", `/ratings/${courseId}/missions`, teacherTok, { userId: kidId, missionId: "defence", quality: 101 })).status).toBe(400);
    expect((await call("POST", `/ratings/${courseId}/missions`, teacherTok, { userId: kidId, missionId: "defence", quality: 85, teamKey: "T1" })).status).toBe(201);
    expect((await call("GET", `/ratings/${courseId}/me`, kidTok)).body.missions.missionsCounted).toBe(1);
  });
});

describe("percentiles need a group", () => {
  it("no percentile below MIN_GROUP_FOR_PERCENTILE learners (noise, and it reveals classmates)", () => {
    const store = memRatingsStore();
    store.addMission(mr("solo", "m1", 90, 1));
    expect(learnerView(courseRatings(store, "c1"), "solo").missions.percentile).toBeNull();
    for (const u of ["a", "b", "c", "d"]) store.addMission(mr(u, "m1", 50, 1));
    expect(learnerView(courseRatings(store, "c1"), "solo").missions.percentile).toBe(100);
  });
});
