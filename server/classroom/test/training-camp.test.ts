import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { makeStores, apiFor } from "../src/boot";
import { register, issueSession } from "../src/auth";
import { serverIdentity } from "../src/classerver";
import { playQuiz, type Call } from "./quiz-helper";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memPackageStore } from "../src/teacher";
import {
  calculateEducationalDps,
  evaluateTop100SponsorTier,
  memTrainingCampStore,
} from "../src/training-camp";
import { hydrate, wireWriteThrough, PgWriter, type Q } from "../src/pg";

describe("Training Camp, Skill Mastery Constellation & Knowledge Duels (unit)", () => {
  it("calculates Educational DPS and Top-100 Sponsor Prize Tier qualification accurately", () => {
    const dpsHigh = calculateEducationalDps(96, 8, 2.1);
    const dpsLow = calculateEducationalDps(70, 1, 6.0);
    expect(dpsHigh).toBeGreaterThan(dpsLow);
    expect(dpsHigh).toBeGreaterThan(800);

    const top3 = evaluateTop100SponsorTier(95, 2.2, 12);
    expect(top3.qualifiedTierRank).toBe("top3");
    expect(top3.sponsorName).toContain("Яндекс");
    expect(top3.requirementsMet.qualityOk).toBe(true);
    expect(top3.requirementsMet.speedOk).toBe(true);
    expect(top3.requirementsMet.volumeOk).toBe(true);

    const top10 = evaluateTop100SponsorTier(90, 3.8, 7);
    expect(top10.qualifiedTierRank).toBe("top10");
    expect(top10.sponsorName).toContain("Сбер");
  });

  it("completes target dummy and boss rehearsal drills, granting combat stances and pet XP", () => {
    const camp = memTrainingCampStore();
    const out = camp.completeDrill({
      studentId: "student-alpha",
      courseId: "course-math-5",
      mode: "boss_rehearsal",
      mechanicType: "explorable",
      scorePct: 98,
      avgResponseSec: 2.3,
      comboMax: 9,
      questionsAnswered: 6,
      stance: "boss_slayer",
    });

    expect(out.session.mode).toBe("boss_rehearsal");
    expect(out.session.dpsRating).toBeGreaterThan(700);
    expect(out.stance.activeStance).toBe("boss_slayer");
    expect(out.stance.bonusPct).toBe(15);
    expect(out.petXpAdded).toBeGreaterThan(0);

    const ov = camp.getOverview("student-alpha", "course-math-5");
    expect(ov.stance.activeStance).toBe("boss_slayer");
    expect(ov.stats.totalDrills).toBeGreaterThanOrEqual(1);
    expect(ov.drills.length).toBe(5);
    expect(ov.bossBlueprints.length).toBeGreaterThanOrEqual(2);
  });

  it("builds Skill Mastery Constellation graph and boosts fading/in-progress stars to golden mastery", () => {
    const camp = memTrainingCampStore();
    const graphBefore = camp.buildConstellation("student-constellation", "course-math-5");
    expect(graphBefore.nodes.length).toBe(10);
    expect(graphBefore.edges.length).toBeGreaterThan(8);
    expect(graphBefore.summary.masteredCount).toBeGreaterThanOrEqual(2);
    expect(graphBefore.summary.fadingCount).toBeGreaterThanOrEqual(1);

    const fadingNode = graphBefore.nodes.find((n) => n.status === "fading_review_due")!;
    expect(fadingNode).toBeDefined();

    const boosted = camp.boostConstellationNode({
      studentId: "student-constellation",
      courseId: "course-math-5",
      nodeId: fadingNode.id,
      scorePct: 100,
      avgResponseSec: 2.0,
    });

    expect(boosted.boostedNode.status).toBe("mastered");
    expect(boosted.boostedNode.masteryPct).toBeGreaterThanOrEqual(92);
    expect(boosted.graph.summary.masteredCount).toBeGreaterThan(graphBefore.summary.masteredCount);
  });

  it("creates and plays 1v1 and Squad Clash knowledge duels with leaderboard updates", () => {
    const camp = memTrainingCampStore();
    const created = camp.createDuel({
      courseId: "course-math-5",
      topicTitle: "Блиц по дробям и уравнениям",
      duelType: "squad_clash",
      challengerId: "hero-1",
      challengerName: "Алия Соколова",
      challengerSquad: "Орден Мудрой Совы",
      opponentId: "hero-2",
      opponentName: "Тимур Громов",
      opponentSquad: "Легион Кибер-Барса",
    });

    expect(created.status).toBe("open");
    expect(created.duelType).toBe("squad_clash");
    expect(created.questions.length).toBe(5);

    const played = camp.playDuel({
      duelId: created.id,
      playerId: "hero-2",
      playerName: "Тимур Громов",
      playerSquad: "Легион Кибер-Барса",
      answers: created.questions.map((q) => q.correctIndex),
      elapsedSec: 11.4,
    });

    expect(played.duel.status).toBe("completed");
    expect(played.playerScore).toBe(5);
    expect(played.tokensEarned).toBeGreaterThanOrEqual(15);

    const lb = camp.duelLeaderboard();
    expect(lb.length).toBeGreaterThan(0);
    expect(lb[0]!.totalTokens).toBeGreaterThan(0);
  });
});

describe("Training Camp, Constellation & Duels HTTP API + PG Write-Through", () => {
  let srv: Server;
  let baseUrl = "";
  const stores = makeStores();
  let tok = "";
  const call: Call = async (method, path, body) => {
    const r = await fetch(`${baseUrl}${path}`, { method, headers: { "content-type": "application/json", ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, body: (await r.json()) as any };
  };
  const keysIn = (v: unknown) => /"(correctIndex|correct|explanationRu)"/.test(JSON.stringify(v));

  beforeAll(async () => {
    const st = register(stores.store, { region: "in", email: "camp-s@example.com", displayName: "Ivan", password: "pw-123456", birthYear: 2000 });
    tok = issueSession(stores.store, st, "in", stores.schools).token;
    const api = apiFor(stores, {}, serverIdentity());
    srv = await new Promise<Server>((resolve) => {
      const s = api.listen(0, "127.0.0.1", () => resolve(s));
    });
    const addr = srv.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  });

  it("overview has no answer keys; a drill is graded by the server, not by the browser", async () => {
    const ov = await call("GET", "/training-camp/overview?courseId=course-math-5");
    expect(ov.status).toBe(200);
    expect(ov.body.drills.length).toBe(5);
    expect(ov.body.stanceSpecs.length).toBe(4);
    expect(keysIn(ov.body)).toBe(false);

    // the old "here is my score" endpoint is gone
    const old = await call("POST", "/training-camp/complete-drill", { scorePct: 100, comboMax: 99, questionsAnswered: 50 });
    expect(old.status).toBe(410);
    expect(old.body.error).toBe("USE_QUIZ_SESSION");

    const drillId = ov.body.drills[0].id;
    const run = await playQuiz(call, stores.quizzes, { kind: "drill", ref: drillId, courseId: "course-math-5" });
    expect(keysIn(run.start.body)).toBe(false);
    expect(run.answers.every((a) => a.correct === true)).toBe(true);
    expect(run.finish!.status).toBe(200);
    expect(run.finish!.body.stats.scorePct).toBe(100);
    expect(run.finish!.body.session.scorePct).toBe(100);

    // half wrong → the server's score, whatever the browser would claim
    const half = await playQuiz(call, stores.quizzes, { kind: "drill", ref: drillId, courseId: "course-math-5" }, 1);
    expect(half.finish!.body.stats.scorePct).toBeLessThan(50);
    expect(half.finish!.body.session.scorePct).toBe(half.finish!.body.stats.scorePct);
  });

  it("answers faster than a human can read do not count; sessions are per learner and single-use", async () => {
    const ov = await call("GET", "/training-camp/overview");
    const s = await call("POST", "/quiz/start", { kind: "drill", ref: ov.body.drills[1].id });
    const id = s.body.sessionId;
    const sess = stores.quizzes.get(id)! as any;
    for (const q of s.body.questions) {
      const it = sess.items.find((x: any) => x.id === q.id);
      await call("POST", `/quiz/${id}/answer`, { questionId: q.id, index: it.perm.indexOf(it.correctIndex) });
    }
    expect((await call("POST", `/quiz/${id}/answer`, { questionId: s.body.questions[0].id, index: 0 })).body.error).toBe("ALREADY_ANSWERED");
    const fin = await call("POST", `/quiz/${id}/finish`);
    expect(fin.body.stats.tooFast).toBe(s.body.questions.length);
    expect(fin.body.stats.scorePct).toBe(0);
    expect((await call("POST", `/quiz/${id}/finish`)).status).toBe(409);
    // another learner cannot touch it; no sign-in, no quiz
    const saved = tok; tok = "";
    expect((await call("POST", `/quiz/${id}/finish`)).status).toBe(401);
    expect((await call("POST", "/quiz/start", { kind: "drill", ref: ov.body.drills[1].id })).status).toBe(401);
    tok = saved;
    expect((await call("POST", "/quiz/start", { kind: "nope", ref: "x" })).status).toBe(400);
    expect((await call("POST", "/quiz/start", { kind: "drill", ref: "no-such-drill" })).status).toBe(404);
  });

  it("options are reshuffled per session, so a copied key (\"it's B\") does not carry over", async () => {
    const ov = await call("GET", "/training-camp/overview");
    const orders = new Set<string>();
    for (let i = 0; i < 8; i++) {
      const s = await call("POST", "/quiz/start", { kind: "boss_shadow", ref: ov.body.bossBlueprints[0].id });
      orders.add(JSON.stringify(s.body.questions.map((q: any) => q.options)));
    }
    expect(orders.size).toBeGreaterThan(1);
  });

  it("sprint questions are picked by the server; boss rehearsal is scored, not a fixed 96%", async () => {
    const sprint = await playQuiz(call, stores.quizzes, { kind: "sprint", ref: "sprint" }, 5);
    expect(sprint.start.body.questions.length).toBe(10);
    expect(sprint.finish!.body.stats.scorePct).toBe(50);
    expect(sprint.finish!.body.session.mode).toBe("top100_blitz");
    const ov = await call("GET", "/training-camp/overview");
    const boss = await playQuiz(call, stores.quizzes, { kind: "boss_shadow", ref: ov.body.bossBlueprints[0].id }, 0);
    expect(boss.finish!.body.session.mode).toBe("boss_rehearsal");
    expect(boss.finish!.body.session.scorePct).toBe(0);
  });

  it("constellation has no keys; a star is mastered only by answering well", async () => {
    const g = await call("GET", "/training-camp/constellation?courseId=course-math-5");
    expect(g.status).toBe(200);
    expect(g.body.nodes.length).toBe(10);
    expect(keysIn(g.body)).toBe(false);
    expect((await call("POST", "/training-camp/constellation/boost", { nodeId: "star-fractions-add", scorePct: 100 })).status).toBe(410);

    const target = g.body.nodes.find((n: any) => n.status !== "mastered");
    const bad = await playQuiz(call, stores.quizzes, { kind: "constellation_boost", ref: target.id, courseId: "course-math-5" }, 0);
    expect(bad.finish!.body.boostedNode.status).not.toBe("mastered");
    expect(bad.finish!.body.boostedNode.masteryPct).toBeLessThan(92);

    const good = await playQuiz(call, stores.quizzes, { kind: "constellation_boost", ref: target.id, courseId: "course-math-5" });
    expect(good.finish!.body.boostedNode.status).toBe("mastered");
    expect(good.finish!.body.boostedNode.masteryPct).toBeGreaterThanOrEqual(92);
    expect(keysIn({ ...good.finish!.body, stats: null })).toBe(false);
  });

  it("test-out: preview has no keys, posting answers is gone, a failed try waits, one learner's pass is not everyone's", async () => {
    const pv = await call("GET", "/me/constellation/course-math-5/test-out?nodeId=star-linear-eq");
    expect(pv.status).toBe(200);
    expect(pv.body.passed).toBe(false);
    expect(pv.body.quizQuestions.length).toBeGreaterThan(0);
    expect(keysIn(pv.body)).toBe(false);
    expect((await call("POST", "/me/constellation/course-math-5/test-out", { nodeId: "star-linear-eq", scorePct: 100 })).status).toBe(410);
    expect((await call("POST", "/me/constellation/course-math-5/test-out", { nodeId: "star-linear-eq" })).status).toBe(410);

    const fail = await playQuiz(call, stores.quizzes, { kind: "constellation_test_out", ref: "star-linear-eq", courseId: "course-math-5" }, 0);
    expect(fail.finish!.body.passed).toBe(false);
    const again = await call("POST", "/quiz/start", { kind: "constellation_test_out", ref: "star-linear-eq", courseId: "course-math-5" });
    expect(again.status).toBe(429);
    expect(again.body.retryInSec).toBeGreaterThan(0);

    // after the cooldown (the failed try "ended" long ago), a real pass
    stores.quizzes.get(fail.start.body.sessionId)!.finishedAt = Date.now() - 6 * 60_000;
    const pass = await playQuiz(call, stores.quizzes, { kind: "constellation_test_out", ref: "star-linear-eq", courseId: "course-math-5" });
    expect(pass.finish!.body.passed).toBe(true);
    expect(pass.finish!.body.unlockedNodeIds).toContain("star-linear-eq");

    // a classmate's map is untouched
    const other = stores.trainingCamp.buildConstellation("someone-else", "course-math-5");
    const before = memTrainingCampStore().buildConstellation("someone-else", "course-math-5");
    expect(other.nodes.find((n) => n.id === "star-linear-eq")!.status).toBe(before.nodes.find((n) => n.id === "star-linear-eq")!.status);
  });

  it("duels: no keys in the list, the creator is the signed-in learner, play is graded by the server", async () => {
    const list = await call("GET", "/training-camp/duels");
    expect(list.status).toBe(200);
    expect(Array.isArray(list.body.duels)).toBe(true);
    expect(Array.isArray(list.body.leaderboard)).toBe(true);
    expect(keysIn(list.body)).toBe(false);

    const created = await call("POST", "/training-camp/duels/create", { courseId: "course-math-5", topicTitle: "Percent blitz", duelType: "1v1", challengerId: "someone-else", opponentName: "Darya" });
    expect(created.status).toBe(201);
    expect(created.body.duel.challengerId).not.toBe("someone-else");
    expect(keysIn(created.body)).toBe(false);
    const duelId = created.body.duel.id;
    expect((await call("POST", `/training-camp/duels/${duelId}/play`, { answers: [1, 1, 2, 1, 1] })).status).toBe(410);

    const run = await playQuiz(call, stores.quizzes, { kind: "duel", ref: duelId, courseId: "course-math-5" });
    expect(run.finish!.body.duel.status).toBe("completed");
    expect(run.finish!.body.playerScore).toBe(5);
    expect(run.finish!.body.playerTimeSec).toBeGreaterThanOrEqual(7);
    // a finished duel cannot be replayed
    expect((await call("POST", "/quiz/start", { kind: "duel", ref: duelId })).body.error).toBe("DUEL_CLOSED");
  });

  it("hydrates and persists Training Camp sessions, stances, and duels via pg write-through", async () => {
    const queries: { sql: string; params?: readonly unknown[] | undefined }[] = [];
    const fakeQ: Q = {
      async query(sql: string, params?: readonly unknown[]) {
        queries.push({ sql, params });
        if (sql.includes("from training_camp_sessions")) {
          return {
            rows: [
              {
                id: "tc-ses-pg-1",
                student_id: "stu-pg",
                course_id: "course-math-5",
                mode: "target_dummy",
                mechanic_type: "matching",
                score_pct: 94,
                dps_rating: 680,
                avg_response_sec: 2.4,
                combo_max: 6,
                questions_answered: 5,
                xp_awarded: 65,
                buff_granted: "crit_precision",
                created_at: 1775000000000,
              },
            ],
          };
        }
        if (sql.includes("from student_combat_stances")) {
          return {
            rows: [
              {
                student_id: "stu-pg",
                active_stance: "crit_precision",
                bonus_pct: 12,
                sparring_streak: 4,
                pet_xp_earned: 80,
                expires_at: 1775086400000,
                updated_at: 1775000000000,
              },
            ],
          };
        }
        if (sql.includes("from knowledge_duels")) {
          return { rows: [] };
        }
        return { rows: [] };
      },
    };

    const s = memStore();
    const cs = memCourseStore();
    const ps = memProgressStore();
    const pk = memPackageStore();
    const camp = memTrainingCampStore();

    await hydrate(
      fakeQ,
      s,
      cs,
      ps,
      pk,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      camp,
    );

    const ov = camp.getOverview("stu-pg", "course-math-5");
    expect(ov.stance.activeStance).toBe("crit_precision");

    const writer = new PgWriter(fakeQ);
    wireWriteThrough(
      writer,
      s,
      cs,
      ps,
      pk,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      camp,
    );

    camp.completeDrill({
      studentId: "stu-pg",
      courseId: "course-math-5",
      mode: "target_dummy",
      mechanicType: "order",
      scorePct: 100,
      avgResponseSec: 2.0,
      comboMax: 5,
      questionsAnswered: 5,
      stance: "boss_slayer",
    });

    await writer.drain();
    expect(queries.some((q) => q.sql.includes("insert into training_camp_sessions"))).toBe(true);
    expect(queries.some((q) => q.sql.includes("insert into student_combat_stances"))).toBe(true);
  });
});
