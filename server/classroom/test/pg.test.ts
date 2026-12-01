import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hydrate, migrate, PgWriter, wireWriteThrough, type Q } from "../src/pg";
import { memStore } from "../src/store";
import { memSchoolStore } from "../src/schools";
import { memTutorStore } from "../src/tutor";
import { memClassServerStore } from "../src/classerver";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memPackageStore } from "../src/teacher";
import { memGamifyStore, awardXp, streakOf, touchStreak, bumpQuest, newReviewCard, review } from "../src/gamify";
import { memProjectStore, createProject, submit, reviewSubmission } from "../src/projects";
import { register } from "../src/auth";
import { createCourse, enroll, publishCourse } from "../src/courses";
import { Rating } from "ts-fsrs";

const fake = (): Q & { calls: { sql: string; params: unknown[] }[]; rows: Record<string, any[]> } => {
  const calls: { sql: string; params: unknown[] }[] = [];
  return {
    calls,
    rows: {},
    async query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      const key = Object.keys(this.rows).find((k) => sql.includes(k));
      return { rows: (key ? this.rows[key] : []) ?? [] };
    },
  };
};

describe("pg write-through", () => {
  it('writes and restores the selected raid view and shared crawler position',async()=>{
    const {makeStores,attachPg}=await import('../src/boot');
    const {towerFloor}=await import('../src/raid-tower');
    const tower=towerFloor();
    const crawlerLevel={rows:['#####','#..B#','#.#.#','#S..#','#####'],facing:1 as const};
    const dir=mkdtempSync(join(tmpdir(),'boss-view-pg-'));writeFileSync(join(dir,'0001_fixture.sql'),'-- fixture');
    try{
      const q=fake(),s=makeStores(),{writer}=await attachPg(q,s,dir);
      const raid={id:'raid-view',schoolId:'school',classId:'class',courseId:'course',creatureId:'manticore',bossName:'Manticore',title:'Fixture',opensAt:1,closesAt:999999,questions:[],createdByUserId:'teacher',createdAt:1,battleMode:'jrpg' as const};
      s.dungeons.raids.putRaid(raid);
      s.dungeons.raids.putRaid({...raid,battleMode:'dungeon-crawler',crawlerLevel});
      s.dungeons.raids.putParty({raidId:raid.id,partyKey:'team',hpMax:12,hp:11,wonAt:null,rewardedUserIds:[],crawlerPosition:{x:3,y:1},tower});
      await writer.drain();
      const writes=q.calls.filter(call=>call.sql.startsWith('insert into raids'));
      expect(writes[0]!.params[12]).toBe('jrpg');expect(writes[1]!.params[12]).toBe('dungeon-crawler');
      expect(writes[1]!.sql).toContain('battle_mode=$13');
      expect(JSON.parse(writes[1]!.params[13] as string)).toEqual(crawlerLevel);
      const party=q.calls.find(call=>call.sql.startsWith('insert into raid_parties'))!;
      expect(JSON.parse(party.params[6] as string).crawlerPosition).toEqual({x:3,y:1});
      const q2=fake();q2.rows['from raids']=[{id:raid.id,school_id:'school',class_id:'class',course_id:'course',creature_id:'manticore',boss_name:'Manticore',title:'Fixture',opens_at:new Date(1),closes_at:new Date(999999),questions:[],created_by_user_id:'teacher',created_at:new Date(1),battle_mode:'dungeon-crawler',crawler_level:crawlerLevel},{id:'legacy',created_at:new Date(1),opens_at:new Date(1),closes_at:new Date(999999)}];
      q2.rows['from raid_parties']=[{raid_id:raid.id,party_key:'team',hp_max:12,hp:11,won_at:null,rewarded:[],state:JSON.parse(party.params[6] as string)}];
      const restored=makeStores();await attachPg(q2,restored,dir);
      expect(restored.dungeons.raids.raidById(raid.id)?.battleMode).toBe('dungeon-crawler');
      expect(restored.dungeons.raids.raidById(raid.id)?.crawlerLevel).toEqual(crawlerLevel);
      expect(restored.dungeons.raids.raidById('legacy')?.battleMode).toBe('fighting');
      expect(restored.dungeons.raids.party(raid.id,'team')?.crawlerPosition).toEqual({x:3,y:1});
      expect(restored.dungeons.raids.party(raid.id,'team')?.tower).toEqual(tower);
    }finally{rmSync(dir,{recursive:true,force:true});}
  });
  it("register → insert into users; enroll → insert into enrollments; serialized order", async () => {
    const q = fake(), store = memStore(), courses = memCourseStore(),
      progress = memProgressStore(), packages = memPackageStore(),
      gamify = memGamifyStore(), projects = memProjectStore();
    const w = new PgWriter(q);
    wireWriteThrough(w, store, courses, progress, packages, gamify, projects);
    const t = register(store, { region: "us", email: "t@x.c", displayName: "T", password: "pw123456", birthYear: 1990, roles: ["teacher"] });
    const c = createCourse(courses, t.id, { title: "C", region: "us" });
    publishCourse(courses, c, [{ title: "L1", durationSec: 60, packageUri: "p" }]);
    enroll(courses, t.id, c.id, "us");
    await w.drain();
    const sqls = q.calls.map((x) => x.sql);
    expect(sqls.some((s) => s.startsWith("insert into users"))).toBe(true);
    expect(sqls.some((s) => s.startsWith("insert into roles"))).toBe(true);
    expect(sqls.some((s) => s.startsWith("insert into courses"))).toBe(true);
    expect(sqls.some((s) => s.startsWith("insert into lessons"))).toBe(true);
    expect(sqls.some((s) => s.startsWith("insert into enrollments"))).toBe(true);
    // user's params carry its id and region
    const u = q.calls.find((x) => x.sql.startsWith("insert into users"))!;
    expect(u.params[0]).toBe(t.id);
    expect(u.params[1]).toBe("us");
    expect(w.errors).toBe(0);
  });

  it("gamify: xp/streak/quest/card writes emit SQL, field mutations update", async () => {
    const q = fake(), gamify = memGamifyStore(), projects = memProjectStore();
    const w = new PgWriter(q);
    wireWriteThrough(w, memStore(), memCourseStore(), memProgressStore(), memPackageStore(), gamify, projects);
    awardXp(gamify, "u1", "lesson_watched");
    touchStreak(streakOf(gamify, "u1"));
    gamify.quests.push({ id: "q1", userId: "u1", kind: "watch_3_lessons", goal: 3, count: 0, doneAt: null });
    bumpQuest(gamify.quests[0]!);
    const rc = newReviewCard("u1", "c1", "l1");
    gamify.cards.push(rc);
    review(gamify.cards.find((c) => c.id === rc.id)!, Rating.Good, new Date());
    await w.drain();
    const sqls = q.calls.map((x) => x.sql);
    expect(sqls.some((s) => s.startsWith("insert into xp_events"))).toBe(true);
    expect(sqls.some((s) => s.startsWith("insert into streaks"))).toBe(true);
    expect(sqls.some((s) => s.startsWith("insert into quests"))).toBe(true);
    expect(sqls.some((s) => s.startsWith("update quests set"))).toBe(true);
    expect(sqls.some((s) => s.startsWith("insert into review_cards"))).toBe(true);
    expect(sqls.some((s) => s.startsWith("update review_cards set fsrs"))).toBe(true);
    expect(w.errors).toBe(0);
  });

  it("projects: create/submit/review emit inserts", async () => {
    const q = fake(), projects = memProjectStore();
    const w = new PgWriter(q);
    wireWriteThrough(w, memStore(), memCourseStore(), memProgressStore(), memPackageStore(), undefined, projects);
    const p = createProject(projects, "t1", "c1", { title: "P", brief: "B", rubric: [{ id: "r1", label: "q", max: 5 }] });
    const s = submit(projects, p.id, "u1", "ipfs://a", "n");
    reviewSubmission(projects, s.id, "t1", "teacher", { r1: 4 }, "ok");
    await w.drain();
    const sqls = q.calls.map((x) => x.sql);
    expect(sqls.some((s2) => s2.startsWith("insert into projects"))).toBe(true);
    expect(sqls.some((s2) => s2.startsWith("insert into submissions"))).toBe(true);
    expect(sqls.some((s2) => s2.startsWith("insert into reviews"))).toBe(true);
    expect(w.errors).toBe(0);
  });

  it("a failing write increments errors, calls onError, and doesn't kill the queue", async () => {
    const q = fake();
    (q as any).query = () => Promise.reject(new Error("boom"));
    const errs: string[] = [];
    const w = new PgWriter(q, (_e, sql) => errs.push(sql));
    const store = memStore();
    wireWriteThrough(w, store, memCourseStore(), memProgressStore(), memPackageStore());
    register(store, { region: "eu", email: "a@x.c", displayName: "A", password: "pw123456", birthYear: 1990 });
    await w.drain();
    expect(w.errors).toBeGreaterThan(0);
    expect(errs.length).toBe(w.errors);
  });
});

describe("hydrate", () => {
  it("maps PG rows into the mem stores", async () => {
    const q = fake();
    q.rows["users"] = [{
      id: "u1", region_code: "eu", email: "a@x.c", display_name: "A", birth_year: 1990,
      locale: "en", created_via: "email", password_hash: "h", status: "active", created_at: "2026-01-01T00:00:00Z",
    }];
    q.rows["roles"] = [{ user_id: "u1", kind: "teacher", scope: {} }];
    q.rows["enrollments"] = [{ user_id: "u1", course_id: "c1", region_code: "eu", enrolled_at: "2026-01-02T00:00:00Z", status: "active" }];
    const store = memStore(), courses = memCourseStore(), progress = memProgressStore(), packages = memPackageStore();
    await hydrate(q, store, courses, progress, packages);
    expect(store.userByEmail("eu", "a@x.c")?.id).toBe("u1");
    expect(store.rolesOf("u1")[0]?.kind).toBe("teacher");
    expect(courses.enrollmentsOf("u1")[0]?.courseId).toBe("c1");
  });
});

describe("pg write-through — schools (muse #79: PG is the class-server prod path)", () => {
  it("putSchoolStudent writes first_login_code_hash + ISO timestamptz expiry; hydrate reads the same", async () => {
    const q = fake(), schools = memSchoolStore();
    const w = new PgWriter(q);
    wireWriteThrough(w, memStore(), memCourseStore(), memProgressStore(), memPackageStore(),
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, schools);
    const exp = 1_800_000_000_000; // ms — written as ISO for timestamptz
    schools.putSchoolStudent({ userId: "u9", schoolId: "s1", classId: "c1", ageBand: 13, firstLoginCodeHash: "h".repeat(64), firstLoginExpiresAt: exp });
    await w.drain();
    const ins = q.calls.find((x) => x.sql.startsWith("insert into school_students"))!;
    expect(ins.sql).toContain("first_login_code_hash"); // renamed — never 'first_login_code'
    expect(ins.sql).not.toContain("first_login_code,");
    expect(ins.params[4]).toBe("h".repeat(64));
    expect(ins.params[5]).toMatch(/^\d{4}-\d{2}-\d{2}T/); // ISO → timestamptz-compatible
    // hydrate side: mem store fills from the same column names
    const schools2 = memSchoolStore();
    q.rows["school_students"] = [{ user_id: "u9", school_id: "s1", class_id: "c1", age_band: 13, first_login_code_hash: "h".repeat(64), first_login_expires_at: new Date(exp).toISOString() }];
    await hydrate(q, memStore(), memCourseStore(), memProgressStore(), memPackageStore(),
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, schools2);
    const st = schools2.schoolStudentByUserId("u9")!;
    expect(st.firstLoginCodeHash).toBe("h".repeat(64));
    expect(st.firstLoginExpiresAt).toBe(exp);
  });
});


describe("pg write-through — tutor_log + pairing_codes (muse #80/#82: timestamptz on every new table)", () => {
  it("tutor.add writes ISO at; pairing + sync rows ISO too", async () => {
    const q = fake(), tutor = memTutorStore(), cs = memClassServerStore();
    const w = new PgWriter(q);
    wireWriteThrough(w, memStore(), memCourseStore(), memProgressStore(), memPackageStore(),
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, cs, tutor);
    tutor.add({ id: "t1", studentId: "u1", courseId: "c1", question: "q", lang: "en", answer: null, source: null, aiMarked: false, flagged: true, flaggedReason: "danger", at: 1_800_000_000_000 });
    cs.putPairingCode({ codeHash: "x", byUserId: "u1", expiresAt: 1_800_000_000_000, usedAt: null });
    cs.addSyncEvent({ id: "e1", studentId: "u1", courseId: "c1", lessonId: "l1", kind: "progress", at: 1_800_000_000_000, deviceId: "d1" });
    await w.drain();
    const t = q.calls.find((x) => x.sql.startsWith("insert into tutor_log"))!;
    expect(t.params[10]).toMatch(/^\d{4}-\d{2}-\d{2}T/); // at as ISO, not bigint ms
    const pe = q.calls.find((x) => x.sql.startsWith("insert into pairing_codes"))!;
    expect(pe.params[2] as string).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const se = q.calls.find((x) => x.sql.startsWith("insert into sync_events"))!;
    expect(se.params[5]).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});

describe("migrate", () => {
  it("applies *.sql files in sorted order", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mig"));
    writeFileSync(join(dir, "0002_b.sql"), "select 2");
    writeFileSync(join(dir, "0001_a.sql"), "select 1");
    const q = fake();
    const applied = await migrate(q, dir);
    expect(applied).toEqual(["0001_a.sql", "0002_b.sql"]);
    const bodies = q.calls.map((c) => c.sql).filter((s) => s === "select 1" || s === "select 2");
    expect(bodies).toEqual(["select 1", "select 2"]);
    expect(q.calls.some((c) => c.sql.includes("insert into schema_migrations"))).toBe(true);
  });
});

describe("pg write-through — S-5..S-8 RPG stores (DEBT: survive class-server restart, mig 0039)", () => {
  it("quests/cards/reminders/deliveries/mechanics write SQL; hydrate maps rows back", async () => {
    const { memQuestStore, memCollectionStore, memReminderStore, memMechanicsStore } = await import("../src/rpg");
    const q = fake();
    const quests = memQuestStore(), collection = memCollectionStore(), reminders = memReminderStore(), mechanics = memMechanicsStore();
    const w = new PgWriter(q);
    wireWriteThrough(w, memStore(), memCourseStore(), memProgressStore(), memPackageStore(),
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, quests, collection, reminders, mechanics);
    quests.put({ userId: "u1", lessonId: "l1", steps: ["watch", "quiz", "boss"], done: ["watch"], xp: 10 });
    collection.add("u1", { id: "cd1", unitId: "un1", courseId: "c1", title: "Cells", rarity: "common", mastery: 0, stability: 1, lastReviewedAt: null, artSvg: "<svg/>", droppedFrom: "l1", activationLevel: 1, failureStreak: 0, restingUntil: null });
    collection.replace("u1", { id: "cd1", unitId: "un1", courseId: "c1", title: "Cells", rarity: "rare", mastery: 61, stability: 3, lastReviewedAt: 1_800_000_000_000, artSvg: "<svg/>", droppedFrom: "l1", activationLevel: 3, failureStreak: 0, restingUntil: null });
    reminders.put({ userId: "u1", days: [1, 3], timeLocal: "17:30", tzOffsetMin: 330, enabled: true, quietFrom: "21:00", quietTo: "07:00" });
    reminders.logDelivery("u1", 1_800_000_000_000);
    mechanics.put("u1", { lessonId: "l1", variant: "mechanics", results: { m1: { markId: "m1", done: true, hit: true, deltaMs: 40, taps: 1, answeredAtSec: 5 } }, finishedAtSec: 300 });
    await w.drain();
    const sqls = q.calls.map((x) => x.sql);
    expect(sqls.some((s) => s.startsWith("insert into lesson_quests"))).toBe(true);
    expect(sqls.some((s) => s.startsWith("insert into unit_cards"))).toBe(true);
    expect(sqls.some((s) => s.startsWith("insert into reminders"))).toBe(true);
    expect(sqls.some((s) => s.startsWith("insert into reminder_deliveries"))).toBe(true);
    expect(sqls.some((s) => s.startsWith("insert into mechanics_runs"))).toBe(true);
    const card = q.calls.filter((x) => x.sql.startsWith("insert into unit_cards")).at(-1)!;
    expect(card.params[8]).toMatch(/^\d{4}-\d{2}-\d{2}T/); // last_reviewed_at ISO → timestamptz
    const del = q.calls.find((x) => x.sql.startsWith("insert into reminder_deliveries"))!;
    expect(del.params[1]).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(w.errors).toBe(0);
    // hydrate side — fresh mem stores fill from the same columns
    const quests2 = memQuestStore(), collection2 = memCollectionStore(), reminders2 = memReminderStore(), mechanics2 = memMechanicsStore();
    q.rows["lesson_quests"] = [{ user_id: "u1", lesson_id: "l1", steps: ["watch", "quiz", "boss"], done: ["watch", "quiz"], xp: 40 }];
    q.rows["unit_cards"] = [{ user_id: "u1", unit_id: "un1", id: "cd1", course_id: "c1", title: "Cells", rarity: "rare", mastery: 61, stability: 3, last_reviewed_at: new Date(1_800_000_000_000).toISOString(), art_svg: "<svg/>", dropped_from: "l1" }];
    q.rows["reminders"] = [{ user_id: "u1", days: [1, 3], time_local: "17:30", tz_offset_min: 330, enabled: true, quiet_from: "21:00", quiet_to: "07:00" }];
    q.rows["reminder_deliveries"] = [{ user_id: "u1", at: new Date(1_800_000_000_000).toISOString() }];
    q.rows["mechanics_runs"] = [{ user_id: "u1", lesson_id: "l1", variant: "mechanics", results: { m1: { done: true, hit: true } }, finished_at_sec: 300 }];
    await hydrate(q, memStore(), memCourseStore(), memProgressStore(), memPackageStore(),
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, quests2, collection2, reminders2, mechanics2);
    expect(quests2.get("u1", "l1").xp).toBe(40);
    expect(collection2.byUnit("u1", "un1")?.rarity).toBe("rare");
    expect(collection2.byUnit("u1", "un1")?.lastReviewedAt).toBe(1_800_000_000_000);
    expect(reminders2.get("u1").enabled).toBe(true);
    expect(reminders2.deliveriesSince("u1", 0)).toBe(1);
    expect(mechanics2.get("u1", "l1")?.finishedAtSec).toBe(300);
  });
});

describe("🔴 pg write-through — messaging purge (legal hold freezes evidence in pg too)", () => {
  it("expired held message → delete from messages+reports; legalHold thread → no delete at all", async () => {
    const { memMessagingStore } = await import("../src/messaging");
    const q = fake(), messaging = memMessagingStore();
    const w = new PgWriter(q);
    wireWriteThrough(w, memStore(), memCourseStore(), memProgressStore(), memPackageStore(),
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, messaging);
    const now = Date.now();
    messaging.putThread({ id: "t1", kind: "lesson_thread", schoolId: "s", legalHold: false, locked: false, createdAt: 0 });
    messaging.putThread({ id: "t2", kind: "lesson_thread", schoolId: "s", legalHold: true, locked: false, createdAt: 0 });
    messaging.putMessage({ id: "old", threadId: "t1", authorUserId: "u", body: "x", status: "held", flags: [], createdAt: now - 91 * 86400_000 });
    messaging.putReport({ id: "r1", messageId: "old", byUserId: "t", reason: "spam", status: "resolved", createdAt: now - 91 * 86400_000 }); // resolved → anchor released, retention applies
    messaging.putMessage({ id: "ev", threadId: "t2", authorUserId: "u", body: "x", status: "held", flags: [], createdAt: now - 91 * 86400_000 }); // evidence under hold
    q.calls.length = 0;
    expect(messaging.purge(now)).toBe(1);
    await w.drain();
    const dels = q.calls.filter((x) => x.sql.startsWith("delete from"));
    expect(dels.some((x) => x.sql.startsWith("delete from messages") && (x.params[0] as string[]).includes("old"))).toBe(true);
    expect(dels.some((x) => x.sql.startsWith("delete from reports") && (x.params[0] as string[]).includes("old"))).toBe(true);
    expect(dels.every((x) => !(x.params[0] as string[]).includes("ev"))).toBe(true); // 🔴 legalHold row untouched
    expect(messaging.messageById("ev")).toBeDefined();
    expect(w.errors).toBe(0);
  });
});

describe("pg write-through — IN-2 team quests (mig 0043)", () => {
  it("putTeam/putQuest/contribute/deleteTeam replicate into pg; hydrate reads them back", async () => {
    const { memTeamQuestStore } = await import("../src/teamquests");
    const q = fake(), store = memStore(), courses = memCourseStore(), progress = memProgressStore(), packages = memPackageStore();
    const tq = memTeamQuestStore();
    const w = new PgWriter(q);
    wireWriteThrough(w, store, courses, progress, packages,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, tq); // 6..33 undefined, messaging=34 skipped → wait positional tail below
    tq.putTeam({ id: "t1", schoolId: "s1", classId: "c1", name: "Tigers", memberUserIds: ["u1", "u2"], createdAt: 1700000000000 });
    tq.putQuest({ id: "q1", schoolId: "s1", classId: "c1", title: "Q", metric: "review_cards", goal: 3, createdByUserId: "teach", createdAt: 1700000000000, doneAt: null });
    tq.contribute("q1", "u1", 1, 1700000001000);
    tq.contribute("q1", "u1", 2, 1700000002000); // count 1→3 upsert
    await w.drain();
    const ins = q.calls.find((x) => x.sql.startsWith("insert into class_teams"))!;
    expect(ins.params[4]).toBe(JSON.stringify(["u1", "u2"]));
    const cq = q.calls.filter((x) => x.sql.startsWith("insert into team_quest_contributions"));
    expect(cq.length).toBe(2);
    expect(cq[1]!.params[2]).toBe(3); // upsert carries the NEW total, not the delta
    expect(cq[1]!.params[3]).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    tq.deleteTeam("t1");
    await w.drain();
    expect(q.calls.some((x) => x.sql.startsWith("delete from class_teams"))).toBe(true);
    // hydrate: rows → mem store
    const q2 = fake(), tq2 = memTeamQuestStore();
    q2.rows["class_teams"] = [{ id: "t1", school_id: "s1", class_id: "c1", name: "Tigers", member_user_ids: ["u1"], created_at: "2023-11-14T22:13:20.000Z" }];
    q2.rows["team_quests"] = [{ id: "q1", school_id: "s1", class_id: "c1", title: "Q", metric: "review_cards", goal: 3, created_by_user_id: "teach", created_at: "2023-11-14T22:13:20.000Z", done_at: "2023-11-15T10:00:00.000Z" }];
    q2.rows["team_quest_contributions"] = [{ quest_id: "q1", user_id: "u1", count: 3, updated_at: "2023-11-14T22:13:21.000Z" }];
    await hydrate(q2, store, courses, progress, packages,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, tq2); // tails differ: hydrate teamQuests is last param
    expect(tq2.teamById("t1")!.name).toBe("Tigers");
    expect(tq2.questById("q1")!.doneAt).toBe(Date.parse("2023-11-15T10:00:00.000Z"));
    expect(tq2.contributionsOfQuest("q1")[0]!.count).toBe(3);
  });

  it("reshuffle persists the shrunken team too — moved student isn't revived on restart", async () => {
    const { memTeamQuestStore } = await import("../src/teamquests");
    const q = fake(), store = memStore(), courses = memCourseStore(), progress = memProgressStore(), packages = memPackageStore();
    const tq = memTeamQuestStore();
    const w = new PgWriter(q);
    wireWriteThrough(w, store, courses, progress, packages,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, tq);
    tq.putTeam({ id: "ta", schoolId: "s1", classId: "c1", name: "A", memberUserIds: ["u1", "u2"], createdAt: 1 });
    tq.putTeam({ id: "tb", schoolId: "s1", classId: "c1", name: "B", memberUserIds: ["u2"], createdAt: 2 });
    await w.drain();
    const teamInserts = q.calls.filter((x) => x.sql.startsWith("insert into class_teams"));
    // moved u2 out of ta → ta's row must be re-persisted as ["u1"], plus tb as ["u2"]
    const taUpdate = teamInserts.filter((x) => x.params[0] === "ta");
    expect(taUpdate.length).toBe(2); // initial insert + reshuffle re-persist
    expect(taUpdate[1]!.params[4]).toBe(JSON.stringify(["u1"]));
    expect(teamInserts.find((x) => x.params[0] === "tb")!.params[4]).toBe(JSON.stringify(["u2"]));
    expect(tq.teamOfStudent("c1", "u2")!.id).toBe("tb");
    // hydrate query is ordered — deterministic replay of reshuffles
    const q2 = fake(), tq2 = memTeamQuestStore();
    await hydrate(q2, store, courses, progress, packages,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, tq2);
    expect(q2.calls.some((x) => x.sql === "select * from class_teams order by class_id, created_at, id")).toBe(true);
  });
});

describe("pg write-through — IN-3 QR cards (mig 0044)", () => {
  it("putCard/putSolve replicate into pg; hydrate reads them back", async () => {
    const { memQrCardStore } = await import("../src/qrcards");
    const q = fake(), store = memStore(), courses = memCourseStore(), progress = memProgressStore(), packages = memPackageStore();
    const qc = memQrCardStore();
    const w = new PgWriter(q);
    wireWriteThrough(w, store, courses, progress, packages,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, qc); // qrCards=36 (wire: teamQuests=35)
    qc.putCard({ id: "qc1", schoolId: "s1", classId: "c1", title: "T", prompt: "P", answerMac: "mac", lessonId: "l1", questId: null, createdByUserId: "teach", createdAt: 1700000000000 });
    qc.putSolve({ cardId: "qc1", userId: "u1", solvedAt: 1700000001000 });
    await w.drain();
    expect(q.calls.some((x) => x.sql.startsWith("insert into qr_cards") && x.params[5] === "mac")).toBe(true);
    const sv = q.calls.find((x) => x.sql.startsWith("insert into qr_solves"))!;
    expect(sv.params).toEqual(["qc1", "u1", "2023-11-14T22:13:21.000Z"]);
    // hydrate
    const q2 = fake(), qc2 = memQrCardStore();
    q2.rows["qr_cards"] = [{ id: "qc1", school_id: "s1", class_id: "c1", title: "T", prompt: "P", answer_mac: "mac", lesson_id: "l1", quest_id: "q1", created_by_user_id: "teach", created_at: "2023-11-14T22:13:20.000Z" }];
    q2.rows["qr_solves"] = [{ card_id: "qc1", user_id: "u1", solved_at: "2023-11-14T22:13:21.000Z" }];
    await hydrate(q2, store, courses, progress, packages,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, qc2); // hydrate qrCards=36
    expect(qc2.cardById("qc1")!.answerMac).toBe("mac");
    expect(qc2.solveOf("qc1", "u1")!.solvedAt).toBe(Date.parse("2023-11-14T22:13:21.000Z"));
  });
});

describe("pg write-through — IN-3 QR cards (mig 0044)", () => {
  it("putCard/putSolve replicate into pg; hydrate reads them back", async () => {
    const { memQrCardStore } = await import("../src/qrcards");
    const q = fake(), store = memStore(), courses = memCourseStore(), progress = memProgressStore(), packages = memPackageStore();
    const qc = memQrCardStore();
    const w = new PgWriter(q);
    wireWriteThrough(w, store, courses, progress, packages,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, qc); // qrCards=36 (wire: teamQuests=35)
    qc.putCard({ id: "qc1", schoolId: "s1", classId: "c1", title: "T", prompt: "P", answerMac: "mac", lessonId: "l1", questId: null, createdByUserId: "teach", createdAt: 1700000000000 });
    qc.putSolve({ cardId: "qc1", userId: "u1", solvedAt: 1700000001000 });
    await w.drain();
    expect(q.calls.some((x) => x.sql.startsWith("insert into qr_cards") && x.params[5] === "mac")).toBe(true);
    const sv = q.calls.find((x) => x.sql.startsWith("insert into qr_solves"))!;
    expect(sv.params).toEqual(["qc1", "u1", "2023-11-14T22:13:21.000Z"]);
    // hydrate
    const q2 = fake(), qc2 = memQrCardStore();
    q2.rows["qr_cards"] = [{ id: "qc1", school_id: "s1", class_id: "c1", title: "T", prompt: "P", answer_mac: "mac", lesson_id: "l1", quest_id: "q1", created_by_user_id: "teach", created_at: "2023-11-14T22:13:20.000Z" }];
    q2.rows["qr_solves"] = [{ card_id: "qc1", user_id: "u1", solved_at: "2023-11-14T22:13:21.000Z" }];
    await hydrate(q2, store, courses, progress, packages,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, qc2); // hydrate qrCards=36
    expect(qc2.cardById("qc1")!.answerMac).toBe("mac");
    expect(qc2.solveOf("qc1", "u1")!.solvedAt).toBe(Date.parse("2023-11-14T22:13:21.000Z"));
  });
});

describe("pg write-through — IN-6 squad messages (mig 0046, 90d retention)", () => {
  it("putMsg replicates + hard-deletes >90d rows; hydrate reads only inside the window", async () => {
    const { memSquadStore } = await import("../src/squad");
    const q = fake(), store = memStore(), courses = memCourseStore(), progress = memProgressStore(), packages = memPackageStore();
    const sq = memSquadStore();
    const w = new PgWriter(q);
    wireWriteThrough(w, store, courses, progress, packages,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, sq); // squad=38
    sq.putMsg({ id: "m1", userId: "u1", direction: "in", companionId: "hoot", body: "tell me about rivers", flags: [], createdAt: 1700000000000 });
    await w.drain();
    const ins = q.calls.find((x) => x.sql.startsWith("insert into squad_messages"))!;
    expect(ins.params[3]).toBe("hoot");
    expect(q.calls.some((x) => x.sql.startsWith("delete from squad_messages") && x.sql.includes("90 days"))).toBe(true);
    // hydrate reads only >=90d window
    const q2 = fake(), sq2 = memSquadStore();
    q2.rows["squad_messages"] = [{ id: "m1", user_id: "u1", direction: "out", companion_id: "hoot", body: "From your book", flags: [], created_at: "2023-11-14T22:13:20.000Z" }];
    await hydrate(q2, store, courses, progress, packages,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, sq2); // hydrate squad=38
    expect(sq2.msgsOf("u1")[0]!.body).toBe("From your book");
    expect(q2.calls.some((x) => x.sql.includes("90 days"))).toBe(true);
  });
});

describe("pg write-through — IN-8 dungeons (mig 0047)", () => {
  it("putDungeon replicates dungeon+rooms; putSolve replicates; hydrate reads back", async () => {
    const { memDungeonStore, makeDungeon } = await import("../src/dungeons");
    const q = fake(), store = memStore(), courses = memCourseStore(), progress = memProgressStore(), packages = memPackageStore();
    const dg = memDungeonStore();
    const w = new PgWriter(q);
    wireWriteThrough(w, store, courses, progress, packages,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, dg); // dungeons=39
    const d = makeDungeon("d1", "s1", "c1", "The Fort", [{ title: "Gate", prompt: "P", answer: "a" }], { creatureId: "dustmoth", prompt: "bp", answer: "ba" }, "teach");
    if ("error" in d) throw new Error("makeDungeon failed");
    dg.putDungeon(d);
    dg.putSolve({ dungeonId: "d1", roomId: d.rooms[0]!.id, userId: "u1", at: 1700000000000 });
    await w.drain();
    expect(q.calls.some((x) => x.sql.startsWith("insert into dungeons"))).toBe(true);
    expect(q.calls.some((x) => x.sql.startsWith("insert into dungeon_rooms"))).toBe(true);
    expect(q.calls.some((x) => x.sql.startsWith("insert into dungeon_solves"))).toBe(true);
    const q2 = fake(), dg2 = memDungeonStore();
    q2.rows["dungeons"] = [{ id: "d1", school_id: "s1", class_id: "c1", title: "The Fort", boss: d.boss, created_by_user_id: "teach", created_at: "2023-11-14T22:13:20.000Z" }];
    q2.rows["dungeon_rooms"] = [{ id: d.rooms[0]!.id, dungeon_id: "d1", ordinal: 1, title: "Gate", prompt: "P", answer_mac: d.rooms[0]!.answerMac }];
    q2.rows["dungeon_solves"] = [{ dungeon_id: "d1", room_id: d.rooms[0]!.id, user_id: "u1", at: "2023-11-14T22:13:21.000Z" }];
    await hydrate(q2, store, courses, progress, packages,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, dg2); // dungeons=39
    expect(dg2.dungeonById("d1")!.rooms[0]!.title).toBe("Gate");
    expect(dg2.solvesOfDungeon("d1")[0]!.userId).toBe("u1");
  });
});

describe("pg write-through — IN-13 bestiary cards + bindings (mig 0050, muse #117 DEBT)", () => {
  it("putCard/putBinding replicate; hydrate reads back card + binding", async () => {
    const { memBestiaryStore } = await import("../src/bestiary");
    const q = fake(), store = memStore(), courses = memCourseStore(), progress = memProgressStore(), packages = memPackageStore();
    const bs = memBestiaryStore();
    const w = new PgWriter(q);
    wireWriteThrough(w, store, courses, progress, packages,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, bs); // bestiary=40
    bs.putCard({ id: "bc1", courseId: "c1", creatureId: "naale-baa", name: "Naale Baa", source: "Karnataka", mechanics: "condition on a door", attack: "solve the riddle", level: 3, specialization: "geo", kind: "named", imageNote: "ai-picture", createdByUserId: "teach", createdAt: 1700000000000 });
    bs.putBinding({ id: "bb1", cardId: "bc1", targetType: "exam", targetId: "e10", createdAt: 1700000000001 });
    await w.drain();
    expect(q.calls.some((x) => x.sql.startsWith("insert into bestiary_cards"))).toBe(true);
    const bi = q.calls.find((x) => x.sql.startsWith("insert into bestiary_bindings"))!;
    expect(bi.params[1]).toBe("bc1");
    // hydrate reads back
    const q2 = fake(), bs2 = memBestiaryStore();
    q2.rows["bestiary_cards"] = [{ id: "bc1", course_id: "c1", creature_id: "naale-baa", name: "Naale Baa", source: "Karnataka", mechanics: "m", attack: "a", level: 3, specialization: null, kind: "named", image_note: "ai-picture", created_by_user_id: "teach", created_at: "2023-11-14T22:13:20.000Z" }];
    q2.rows["bestiary_bindings"] = [{ id: "bb1", card_id: "bc1", target_type: "exam", target_id: "e10", created_at: "2023-11-14T22:13:21.000Z" }];
    await hydrate(q2, store, courses, progress, packages,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, bs2); // bestiary=40
    expect(bs2.cardById("bc1")!.kind).toBe("named");
    expect(bs2.bindingsOf("bc1")[0]!.targetId).toBe("e10");
  });
});

describe("pg write-through & hydrate — lesson summary, gate_task, criteria (mig 0059)", () => {
  it("publishCourse and updateLesson write summary, gate_task, criteria; hydrate restores them", async () => {
    const { updateLesson } = await import("../src/courses");
    const q = fake(), store = memStore(), courses = memCourseStore(), progress = memProgressStore(), packages = memPackageStore();
    const w = new PgWriter(q);
    wireWriteThrough(w, store, courses, progress, packages);
    const c = createCourse(courses, "t1", { title: "C", region: "in" });
    publishCourse(courses, c, [{
      title: "L1",
      durationSec: 120,
      packageUri: "pkg://1",
      summary: "Lesson summary text",
      gateTask: "Complete checkpoint",
      criteria: ["Criterion 1", "Criterion 2"],
    }]);
    const l1 = c.lessons[0]!;
    updateLesson(courses, c, l1.id, { summary: "Updated summary", gateTask: "Updated gate", criteria: ["Only one"] });
    await w.drain();

    const lessonInserts = q.calls.filter((x) => x.sql.startsWith("insert into lessons"));
    expect(lessonInserts.length).toBeGreaterThanOrEqual(2);
    expect(lessonInserts[0]!.params).toEqual([
      l1.id, c.id, 1, "L1", 120, "pkg://1", null, "{}",
      "Lesson summary text", "Complete checkpoint", JSON.stringify(["Criterion 1", "Criterion 2"]),
    ]);
    expect(lessonInserts[lessonInserts.length - 1]!.params).toEqual([
      l1.id, c.id, 1, "L1", 120, "pkg://1", null, "{}",
      "Updated summary", "Updated gate", JSON.stringify(["Only one"]),
    ]);
    expect(w.errors).toBe(0);

    // hydrate back into a fresh course store
    const q2 = fake(), courses2 = memCourseStore();
    q2.rows["courses"] = [{
      id: c.id, owner_user_id: "t1", region_code: "in", title: "C", description: "",
      curriculum_tags: {}, presenter_preset: "neutral", status: "published", created_at: "2026-01-01T00:00:00Z",
    }];
    q2.rows["lessons"] = [{
      id: l1.id, course_id: c.id, ordinal: 1, title: "L1", duration_sec: 120, package_uri: "pkg://1",
      section_id: null, curriculum_tags: {}, summary: "Updated summary", gate_task: "Updated gate", criteria: ["Only one"],
    }];
    await hydrate(q2, memStore(), courses2, memProgressStore(), memPackageStore());
    const hydratedLesson = courses2.courseById(c.id)!.lessons[0]!;
    expect(hydratedLesson.summary).toBe("Updated summary");
    expect(hydratedLesson.gateTask).toBe("Updated gate");
    expect(hydratedLesson.criteria).toEqual(["Only one"]);
  });
});

