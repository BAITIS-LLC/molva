import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { createCourse, memCourseStore, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memTeamQuestStore } from "../src/teamquests";
import { memGamifyStore } from "../src/gamify";
import { memDungeonStore } from "../src/dungeons";
import { grantItem } from "../src/items";
import {
  applyAnswer, correctIndex, makeRaid, newMember, phaseOf, pickQuestion, refill, wrongOptionToHide, MAX_STAMINA, type RaidParty,
} from "../src/raid";

// V-10 «Битва с боссом курса» — synthetic data only.
const Q3 = (p: string, correct = 1) => ({ prompt: p, options: ["a", "b", "c"], correct });

describe("raid model (pure)", () => {
  const base = { id: "R1", schoolId: "s", classId: "c", courseId: "k", creatureId: "crocotta", title: "", opensAt: 0, closesAt: 10_000, createdByUserId: "t", now: 1 };
  const qs = [{ id: "q1", ...Q3("one"), source: "teacher" as const, lessonOrdinal: 1 }, { id: "q2", ...Q3("two", 2), hard: true, source: "teacher" as const, lessonOrdinal: 3 }];
  it("validates creature / window / questions; stores only a MAC of the answer", () => {
    expect(makeRaid({ ...base, creatureId: "ravana" }, qs)).toEqual({ error: "BAD_CREATURE" });
    expect(makeRaid({ ...base, closesAt: 0 }, qs)).toEqual({ error: "BAD_WINDOW" });
    expect(makeRaid(base, [{ id: "x", prompt: "p", options: ["a"], correct: 0, source: "teacher" }])).toEqual({ error: "NO_QUESTIONS" });
    const r = makeRaid(base, qs);
    if ("error" in r) throw new Error(r.error);
    expect(JSON.stringify(r)).not.toMatch(/"correct"/);
    expect(correctIndex(r.id, r.questions[1]!)).toBe(2);
    expect(r.bossName).toBe("Крокотта");
  });
  it("daily refill, shield, stamina, phases, scout never hides the answer", () => {
    const r = makeRaid(base, qs) as Exclude<ReturnType<typeof makeRaid>, { error: string }>;
    const p: RaidParty = { raidId: "R1", partyKey: "T", hpMax: 12, hp: 12, wonAt: null, rewardedUserIds: [] };
    const m = newMember("R1", "u", "T", "2026-10-23");
    m.stamina = 0; refill(m, "2026-10-23"); expect(m.stamina).toBe(0);
    refill(m, "2026-10-24"); expect(m.stamina).toBe(MAX_STAMINA);
    m.shield = true; m.open = { qid: "q1", action: "attack", target: null, hidden: null, hintLessonId: null, at: 0 };
    let o = applyAnswer(r, p, m, null, r.questions[0]!, 0, 5);
    expect(o).toMatchObject({ correct: false, shieldUsed: true, staminaLost: false }); expect(m.stamina).toBe(3);
    m.open = { qid: "q2", action: "attack", target: null, hidden: null, hintLessonId: null, at: 0 };
    o = applyAnswer(r, p, m, null, r.questions[1]!, 2, 6);
    expect(o).toMatchObject({ correct: true, damage: 2 }); expect(p.hp).toBe(10);
    p.hp = 7; expect(phaseOf(p)).toBe(2); p.hp = 4; expect(phaseOf(p)).toBe(3);
    for (let i = 0; i < 20; i++) { const h = wrongOptionToHide(r, r.questions[1]!, Math.random); expect(h).not.toBe(2); expect(h).not.toBeNull(); }
    const two = makeRaid(base, [{ id: "z", prompt: "p", options: ["a", "b"], correct: 0, source: "teacher" }]) as any;
    expect(wrongOptionToHide(two, two.questions[0], Math.random)).toBeNull(); // never leave only the answer
    // phase 3 prefers the last third of the course
    expect(pickQuestion(r, { ...p, hp: 2 }, newMember("R1", "v", "T", "d"), 3, () => 0).id).toBe("q2");
  });
});

const store = memStore(), courses = memCourseStore(), progress = memProgressStore(), schools = memSchoolStore();
const teamQuests = memTeamQuestStore(), gamify = memGamifyStore(), dungeons = memDungeonStore();
process.env.RATE_LIMIT_PER_MIN = "5000";
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(store, courses, progress, undefined, undefined, gamify,
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    schools, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    teamQuests, undefined, undefined, undefined, dungeons).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());
const req = async (method: string, p: string, b?: object, t?: string) => {
  const r = await fetch(`http://localhost:${port}${p}`, { method, headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) });
  return { status: r.status, body: (await r.json()) as any };
};
const reg = async (email: string) => {
  const registered = await req("POST", "/auth/register", { region: "in", email, displayName: "Adult", password: "pw-123456", birthYear: 1990 });
  expect(registered.status, registered.body.error).toBe(201);
  const u = registered.body;
  const l = (await req("POST", "/auth/login", { region: "in", email, password: "pw-123456" })).body;
  return { token: l.token as string, userId: u.user.id as string };
};
let seq = 0;
const mkWorld = async () => {
  const n = ++seq;
  const admin = await reg(`ra-${n}@x.in`); store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
  const school = (await req("POST", "/schools", { name: "S", region: "in" }, admin.token)).body.school;
  const teacher = await reg(`rt-${n}@x.in`); store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId: school.id } });
  const teacher2 = await reg(`rt2-${n}@x.in`); store.putRole({ userId: teacher2.userId, kind: "teacher", scope: { schoolId: school.id } });
  const c = createCourse(courses, teacher.userId, { title: "Fractions", region: "in" });
  publishCourse(courses, c, [{ title: "L1", durationSec: 60, packageUri: "p" }, { title: "L2", durationSec: 60, packageUri: "p" }, { title: "L3", durationSec: 60, packageUri: "p" }]);
  const cls = (await req("POST", `/schools/${school.id}/classes`, { name: "7A", teacherIds: [teacher.userId], courseIds: [c.id] }, admin.token)).body.class;
  const cls2 = (await req("POST", `/schools/${school.id}/classes`, { name: "7B", teacherIds: [teacher2.userId], courseIds: [c.id] }, admin.token)).body.class;
  const mkStu = async (alias: string, classId: string) => {
    const st = (await req("POST", `/schools/${school.id}/roster`, { students: [{ alias, ageBand: 13, classId }] }, admin.token)).body.students[0];
    await req("POST", `/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token);
    await req("POST", "/auth/activate", { code: st.code, password: "pw-123456" });
    const l = (await req("POST", "/auth/login", { region: "in", email: `st-${st.userId}@school.local`, password: "pw-123456" })).body;
    return { userId: st.userId as string, token: l.token as string };
  };
  const s1 = await mkStu("Asha", cls.id), s2 = await mkStu("Ravi", cls.id), s3 = await mkStu("Meera", cls2.id), s4 = await mkStu("Zoya", cls.id);
  await req("POST", `/schools/${school.id}/classes/${cls.id}/teams`, { name: "Tigers", memberUserIds: [s1.userId, s2.userId] }, teacher.token);
  const url = `/schools/${school.id}/classes/${cls.id}/raids`;
  const created = await req("POST", url, { courseId: c.id, creatureId: "manticore", title: "The Fraction Manticore", usePool: false,
    questions: [Q3("1/2 + 1/4 = ?", 1), Q3("3/4 of 8 = ?", 2), { ...Q3("2/3 vs 3/4 — bigger?", 0), hard: true }] }, teacher.token);
  return { school, cls, cls2, teacher, teacher2, s1, s2, s3, s4, course: c, url, raid: created.body.raid, created };
};
const right = (raidId: string, qid: string) => correctIndex(raidId, dungeons.raids.raidById(raidId)!.questions.find((q) => q.id === qid)!);

describe("V-10 raid API", () => {
  it('creates custom crawler levels, validates reachability and enforces their walls',async()=>{
    const w=await mkWorld();const crawlerLevel={rows:['#######','#S#..B#','#.#...#','#.....#','#######'],facing:1};
    const body={courseId:w.course.id,creatureId:'manticore',battleMode:'dungeon-crawler',crawlerLevel,usePool:false,questions:[Q3('custom')]};
    const created=await req('POST',w.url,body,w.teacher.token);expect(created.status).toBe(201);
    const path=`/me/raids/${created.body.raid.id}`;
    expect((await req('GET',path,undefined,w.s1.token)).body.crawler).toMatchObject({level:crawlerLevel,position:{x:1,y:1}});
    expect((await req('POST',path+'/move',{x:2,y:1},w.s1.token)).body.error).toBe('INVALID_MOVE');
    expect((await req('POST',path+'/move',{x:1,y:2},w.s1.token)).body.crawler.position).toEqual({x:1,y:2});
    const invalid=await req('POST',w.url,{...body,crawlerLevel:{rows:['#####','#S#B#','#####','#...#','#####'],facing:0}},w.teacher.token);
    expect(invalid.body.error).toBe('BAD_CRAWLER_LEVEL');
  });
  it('tower state is shared, private and revision-checked; class boundaries and floor gates hold',async()=>{
    const w=await mkWorld(),path=`/me/raids/${w.raid.id}`;
    await req('PUT',`${w.url}/${w.raid.id}/mode`,{battleMode:'roguelike'},w.teacher.token);
    let state=(await req('GET',path,undefined,w.s1.token)).body;
    expect(state.tower.tiles).toHaveLength(9);
    expect((await req('POST',path+'/question',{action:'attack'},w.s1.token)).body.error).toBe('TOWER_CLIMB_FIRST');
    expect((await req('POST',path+'/tower',{action:'select',tile:0,revision:0},w.s3.token)).status).toBe(404);
    const tile=state.tower.tiles.findIndex((t:any)=>t.kind==='coins');
    state=(await req('POST',path+'/tower',{action:'select',tile,revision:0},w.s1.token)).body;
    expect(state.tower.coins).toBe(2);
    expect((await req('POST',path+'/tower',{action:'select',tile,revision:0},w.s2.token)).body.error).toBe('TOWER_STALE');
    expect((await req('GET',path,undefined,w.s2.token)).body.tower).toEqual(state.tower);
    const enemy=state.tower.tiles.findIndex((t:any)=>t.kind==='enemy');
    state=(await req('POST',path+'/tower',{action:'select',tile:enemy,revision:state.tower.revision},w.s1.token)).body;
    expect(state.tower.encounter.question).not.toHaveProperty('mac');
    const qid=state.tower.encounter.question.id;
    const response=await req('POST',path+'/tower',{action:'answer',qid,answer:right(w.raid.id,qid),revision:state.tower.revision},w.s2.token);
    expect(response.status).toBe(200);expect(response.body.tower.tiles[enemy].kind).toBe('empty');
    expect((await req('GET',path,undefined,w.s1.token)).body.tower).toEqual(response.body.tower);
  });
  it('teacher selects all four views; another teacher or a student cannot change them; entering locks the choice',async()=>{
    const w=await mkWorld();
    for(const battleMode of ['roguelike','jrpg','fighting','dungeon-crawler','card-battler']){
      const selected=await req('PUT',`${w.url}/${w.raid.id}/mode`,{battleMode},w.teacher.token);
      expect(selected).toMatchObject({status:200,body:{battleMode}});
    }
    expect((await req('PUT',`${w.url}/${w.raid.id}/mode`,{battleMode:'invalid'},w.teacher.token)).body.error).toBe('BAD_BATTLE_MODE');
    for(const token of [w.teacher2.token,w.s1.token])expect((await req('PUT',`${w.url}/${w.raid.id}/mode`,{battleMode:'jrpg'},token)).status).toBe(403);
    expect((await req('GET',`/me/raids/${w.raid.id}`,undefined,w.s1.token)).body.raid.battleMode).toBe('card-battler');
    expect((await req('PUT',`${w.url}/${w.raid.id}/mode`,{battleMode:'jrpg'},w.teacher.token)).body.error).toBe('BATTLE_MODE_LOCKED');
    const invalid=await req('POST',w.url,{courseId:w.course.id,creatureId:'manticore',battleMode:'invalid',usePool:false,questions:[Q3('q')]},w.teacher.token);
    expect(invalid.body.error).toBe('BAD_BATTLE_MODE');
  });
  it('crawler movement is shared and cannot cross walls or teleport; damage needs boss proximity',async()=>{
    const w=await mkWorld(),path=`/me/raids/${w.raid.id}`;
    await req('PUT',`${w.url}/${w.raid.id}/mode`,{battleMode:'dungeon-crawler'},w.teacher.token);
    expect((await req('GET',path,undefined,w.s1.token)).body.crawler).toMatchObject({position:{x:1,y:3},canFight:false});
    expect((await req('POST',path+'/question',{action:'attack'},w.s1.token)).body.error).toBe('BOSS_OUT_OF_REACH');
    for(const target of [{x:0,y:3},{x:3,y:3},{x:2,y:2},{x:'2',y:3}])expect((await req('POST',path+'/move',target,w.s1.token)).body.error).toBe('INVALID_MOVE');
    for(const target of [{x:2,y:3},{x:3,y:3},{x:3,y:2},{x:3,y:1}])expect((await req('POST',path+'/move',target,w.s1.token)).status).toBe(200);
    const teammate=(await req('GET',path,undefined,w.s2.token)).body;
    expect(teammate.crawler).toMatchObject({position:{x:3,y:1},canFight:true});
    const opened=(await req('POST',path+'/question',{action:'attack'},w.s1.token)).body;
    expect(opened.question.action).toBe('attack');
    expect((await req('POST',path+'/move',{x:3,y:2},w.s2.token)).body.error).toBe('FINISH_ENCOUNTER');
    const answered=await req('POST',path+'/answer',{qid:opened.question.id,answer:right(w.raid.id,opened.question.id)},w.s1.token);
    expect(answered.body.correct).toBe(true);
    expect(answered.body.boss.hp).toBeLessThan(teammate.boss.hp);
  });
  it('boss cards require a server-checked answer before another card or study attack',async()=>{
    const w=await mkWorld(),path=`/me/raids/${w.raid.id}`;
    await req('PUT',`${w.url}/${w.raid.id}/mode`,{battleMode:'card-battler'},w.teacher.token);
    await req('GET',path,undefined,w.s1.token);
    const member=dungeons.raids.member(w.raid.id,w.s1.userId)!;member.bossDue=true;dungeons.raids.putMember(member);
    expect((await req('POST',path+'/study',{},w.s1.token)).body.error).toBe('BOSS_CARD_PENDING');
    expect((await req('POST',path+'/card/anything/answer',{},w.s1.token)).body.error).toBe('BOSS_CARD_PENDING');
    const opened=(await req('POST',path+'/question',{action:'attack'},w.s1.token)).body;
    expect(opened.question.action).toBe('boss');
    expect(JSON.stringify(opened.question)).not.toMatch(/"correct"|"mac"/);
    const answered=(await req('POST',path+'/answer',{qid:opened.question.id,answer:right(w.raid.id,opened.question.id)},w.s1.token)).body;
    expect(answered.correct).toBe(true);expect(answered.me.bossDue).toBe(false);
    const own=(await req('POST',path+'/question',{action:'attack'},w.s1.token)).body;
    expect(own.question.action).toBe('attack');
    await req('POST',path+'/answer',{qid:own.question.id,answer:right(w.raid.id,own.question.id)},w.s1.token);
    const again=dungeons.raids.member(w.raid.id,w.s1.userId)!;again.bossDue=true;again.shield=false;dungeons.raids.putMember(again);
    const next=(await req('POST',path+'/question',{action:'attack'},w.s1.token)).body;
    const missed=(await req('POST',path+'/answer',{qid:next.question.id,answer:(right(w.raid.id,next.question.id)+1)%next.question.options.length},w.s1.token)).body;
    expect(missed).toMatchObject({correct:false,staminaLost:true,me:{bossDue:false}});
  });
  it('finishes an already opened study strike if a teammate triggers a boss card while reading',async()=>{
    const w=await mkWorld(),path=`/me/raids/${w.raid.id}`;
    await req('PUT',`${w.url}/${w.raid.id}/mode`,{battleMode:'card-battler'},w.teacher.token);
    const {setGlossary}=await import('../src/courses');
    setGlossary(courses,courses.courseById(w.course.id)!,[{term:'Numerator',definition:'the top number of a fraction, how many parts are taken'},{term:'Denominator',definition:'the bottom number of a fraction, how many equal parts make a whole'},{term:'Equivalent fractions',definition:'fractions that name the same amount, like 1/2 and 2/4'}]);
    const opened=await req('POST',path+'/study',{},w.s1.token);expect(opened.status).toBe(200);
    const member=dungeons.raids.member(w.raid.id,w.s1.userId)!;member.bossDue=true;member.study!.openedAt-=20_000;dungeons.raids.putMember(member);
    const answered=await req('POST',path+'/study/answer',{studyId:member.study!.id,answer:member.study!.correct},w.s1.token);
    expect(answered.status).toBe(200);expect(answered.body).toMatchObject({correct:true,me:{bossDue:true},study:{open:null}});
  });
  it("teacher creates; other class's teacher / student 403; course must be the class's; roster creature only", async () => {
    const w = await mkWorld();
    expect(w.created.status).toBe(201);
    expect(w.raid.questions).toBe(3);
    expect((await req("POST", w.url, { courseId: w.course.id, creatureId: "manticore", questions: [Q3("x")] }, w.teacher2.token)).status).toBe(403);
    expect((await req("POST", w.url, { courseId: w.course.id, creatureId: "manticore", questions: [Q3("x")] }, w.s1.token)).status).toBe(403);
    expect((await req("POST", w.url, { courseId: "nope", creatureId: "manticore", questions: [Q3("x")] }, w.teacher.token)).body.error).toBe("COURSE_NOT_IN_CLASS");
    expect((await req("POST", w.url, { courseId: w.course.id, creatureId: "kali", questions: [Q3("x")] }, w.teacher.token)).body.error).toBe("BAD_CREATURE");
    const list = (await req("GET", w.url, undefined, w.teacher.token)).body.raids;
    expect(list).toHaveLength(1);
  });

  it("🔴 other class can't see it; the answer never leaks; one open question; wrong qid 409", async () => {
    const w = await mkWorld();
    expect((await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s3.token)).status).toBe(404);
    expect((await req("GET", "/me/raids", undefined, w.s3.token)).body.raids).toEqual([]);
    const st = await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s1.token);
    expect(st.status).toBe(200);
    expect(st.body.boss).toMatchObject({ hp: 12, hpMax: 12, phase: 1 });
    expect(st.body.party.mates.map((m: any) => m.name).sort()).toEqual(["Asha", "Ravi"]);
    expect(JSON.stringify(st.body)).not.toContain(w.s2.userId); // handles, never classmates' ids
    const q = await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s1.token);
    expect(q.status).toBe(200);
    expect(JSON.stringify(q.body)).not.toMatch(/"mac"|"correct"/);
    expect((await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s1.token)).status).toBe(409);
    expect((await req("POST", `/me/raids/${w.raid.id}/answer`, { qid: "t:999", answer: 0 }, w.s1.token)).status).toBe(409);
    const qid = q.body.question.id;
    const a = await req("POST", `/me/raids/${w.raid.id}/answer`, { qid, answer: right(w.raid.id, qid) }, w.s1.token);
    expect(a.body.correct).toBe(true);
    expect(a.body.boss.hp).toBeLessThan(12);
    expect((await req("POST", `/me/raids/${w.raid.id}/answer`, { qid, answer: 0 }, w.s1.token)).status).toBe(409); // already answered
    const log = (await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s2.token)).body.log;
    expect(log.at(-1)).toMatchObject({ kind: "hit", actor: "Asha" });
    expect(JSON.stringify(log)).not.toMatch(/damage|\d+ hp/i);
  });

  it("stamina: misses cost stamina (0 → 409), a new school day refills", async () => {
    const w = await mkWorld();
    for (let i = 0; i < 3; i++) {
      const q = (await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s1.token)).body.question;
      const wrong = (right(w.raid.id, q.id) + 1) % 3;
      expect((await req("POST", `/me/raids/${w.raid.id}/answer`, { qid: q.id, answer: wrong }, w.s1.token)).body.staminaLost).toBe(true);
    }
    expect((await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s1.token)).body.error).toBe("NO_STAMINA");
    dungeons.raids.member(w.raid.id, w.s1.userId)!.staminaDay = "2000-01-01"; // a day passed
    expect((await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s1.token)).body.me.stamina).toBe(3);
  });

  it("support through a correct answer: guardian shields, scout hides one WRONG option; role once a day", async () => {
    const w = await mkWorld();
    const ravi = (await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s2.token)).body;
    const ashaH = ravi.party.mates.find((m: any) => m.name === "Asha").handle;
    expect((await req("POST", `/me/raids/${w.raid.id}/role`, { role: "guardian" }, w.s2.token)).status).toBe(200);
    expect((await req("POST", `/me/raids/${w.raid.id}/role`, { role: "scout" }, w.s2.token)).body.error).toBe("ROLE_ONCE_A_DAY");
    expect((await req("POST", `/me/raids/${w.raid.id}/question`, { action: "support", target: "nope" }, w.s2.token)).body.error).toBe("BAD_TARGET");
    let q = (await req("POST", `/me/raids/${w.raid.id}/question`, { action: "support", target: ashaH }, w.s2.token)).body.question;
    let a = await req("POST", `/me/raids/${w.raid.id}/answer`, { qid: q.id, answer: right(w.raid.id, q.id) }, w.s2.token);
    expect(a.body.log.at(-1)).toMatchObject({ kind: "shield", actor: "Ravi", target: "Asha" });
    q = (await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s1.token)).body.question;
    a = await req("POST", `/me/raids/${w.raid.id}/answer`, { qid: q.id, answer: (right(w.raid.id, q.id) + 1) % 3 }, w.s1.token);
    expect(a.body).toMatchObject({ correct: false, shieldUsed: true, staminaLost: false });
    expect(a.body.me.stamina).toBe(3);
    // next day Ravi becomes a scout
    dungeons.raids.member(w.raid.id, w.s2.userId)!.roleDay = "2000-01-01";
    await req("POST", `/me/raids/${w.raid.id}/role`, { role: "scout" }, w.s2.token);
    q = (await req("POST", `/me/raids/${w.raid.id}/question`, { action: "support", target: ashaH }, w.s2.token)).body.question;
    await req("POST", `/me/raids/${w.raid.id}/answer`, { qid: q.id, answer: right(w.raid.id, q.id) }, w.s2.token);
    const mine = (await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s1.token)).body.question;
    expect(mine.hidden).not.toBeNull();
    expect(mine.hidden).not.toBe(right(w.raid.id, mine.id));
  });

  it("items from homework: granted once, spent once; potion needs missing stamina", async () => {
    const w = await mkWorld();
    expect(grantItem(gamify, { userId: w.s1.userId, courseId: w.course.id, kind: "potion", sourceId: "hw:1" })).not.toBeNull();
    expect(grantItem(gamify, { userId: w.s1.userId, courseId: w.course.id, kind: "potion", sourceId: "hw:1" })).toBeNull();
    const st = (await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s1.token)).body;
    expect(st.items.potion).toBe(1);
    expect((await req("POST", `/me/raids/${w.raid.id}/item`, { kind: "potion" }, w.s1.token)).body.error).toBe("STAMINA_FULL");
    dungeons.raids.member(w.raid.id, w.s1.userId)!.stamina = 1;
    const u = await req("POST", `/me/raids/${w.raid.id}/item`, { kind: "potion" }, w.s1.token);
    expect(u.body.me.stamina).toBe(2);
    expect(u.body.items.potion).toBe(0);
    expect((await req("POST", `/me/raids/${w.raid.id}/item`, { kind: "potion" }, w.s1.token)).body.error).toBe("NO_ITEM");
  });

  it("victory rewards every member who acted — exactly once; then the raid is won", async () => {
    const w = await mkWorld();
    // Ravi acts once (a miss still counts as taking part)
    let q = (await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s2.token)).body.question;
    await req("POST", `/me/raids/${w.raid.id}/answer`, { qid: q.id, answer: (right(w.raid.id, q.id) + 1) % 3 }, w.s2.token);
    const team = dungeons.raids.partiesOf(w.raid.id)[0]!; team.hp = 1;
    q = (await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s1.token)).body.question;
    const a = await req("POST", `/me/raids/${w.raid.id}/answer`, { qid: q.id, answer: right(w.raid.id, q.id) }, w.s1.token);
    expect(a.body.victory).toBe(true);
    expect(a.body.rewards).toMatchObject({ xp: 40, card: "manticore" });
    const xpOf = (u: string) => gamify.xpEvents.filter((e) => e.userId === u && e.kind === "boss_down").length;
    expect(xpOf(w.s1.userId)).toBe(1); expect(xpOf(w.s2.userId)).toBe(1);
    // the boss joins each winner's collection as an epic trophy — once
    const trophies = async (t: string) => ((await req("GET", "/me/collection", undefined, t)).body.cards as any[]).filter((c) => c.unitId === "boss:manticore");
    expect((await trophies(w.s1.token)).map((c) => c.rarity)).toEqual(["epic"]);
    expect(await trophies(w.s2.token)).toHaveLength(1);
    // personal trophy: Asha dealt all the damage; Ravi only missed, so he gets the team trophy alone
    expect(a.body.rewards.personal).toEqual([{ userId: w.s1.userId, kind: "breaker" }]);
    const personal = async (t: string) => ((await req("GET", "/me/collection", undefined, t)).body.cards as any[]).filter((c) => c.unitId === "boss:manticore:breaker");
    expect((await personal(w.s1.token)).map((c) => c.rarity)).toEqual(["rare"]);
    expect(await personal(w.s2.token)).toHaveLength(0);
    expect((await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s2.token)).body.error).toBe("RAID_WON");
    expect(xpOf(w.s2.userId)).toBe(1);
  });

  it("closed window: boss retreats (409), teacher reopens; solo student fights with labelled AI companions", async () => {
    const w = await mkWorld();
    dungeons.raids.putRaid({ ...dungeons.raids.raidById(w.raid.id)!, closesAt: Date.now() - 1000 });
    expect((await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s1.token)).body.error).toBe("RAID_CLOSED");
    expect((await req("POST", `${w.url}/${w.raid.id}/reopen`, { closesAt: Date.now() + 86400e3 }, w.teacher.token)).status).toBe(200);
    expect((await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s1.token)).status).toBe(200);
    const teamHp = () => dungeons.raids.partiesOf(w.raid.id).find((p) => !p.partyKey.startsWith("solo:"))!.hp;
    const before = teamHp();
    const solo = (await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s4.token)).body;
    expect(solo.party.solo).toBe(true);
    expect(solo.party.companions.every((c: any) => c.tag === "ai")).toBe(true);
    const q = (await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s4.token)).body.question;
    const a = await req("POST", `/me/raids/${w.raid.id}/answer`, { qid: q.id, answer: right(w.raid.id, q.id) }, w.s4.token);
    expect(a.body.log.some((e: any) => e.kind === "companion" && e.detail === "ai_companion")).toBe(true);
    // the team's boss is untouched by the solo student's fight
    expect(teamHp()).toBe(before);
    expect(a.body.boss.hpMax).toBe(12);
  });

  it("teacher signals: hint for the class, one ward per member including late joiners", async () => {
    const w = await mkWorld();
    expect((await req("POST", `${w.url}/${w.raid.id}/signal`, { kind: "hint" }, w.teacher2.token)).status).toBe(403);
    expect((await req("POST", `${w.url}/${w.raid.id}/signal`, { kind: "hint" }, w.teacher.token)).status).toBe(200);
    expect((await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s1.token)).body.log.at(-1)).toMatchObject({ kind: "sage", actor: "Teacher", detail: "teacher_hint" });
    expect((await req("POST", `${w.url}/${w.raid.id}/signal`, { kind: "ward" }, w.teacher.token)).status).toBe(200);
    expect((await req("POST", `${w.url}/${w.raid.id}/signal`, { kind: "ward" }, w.teacher.token)).status).toBe(409);
    expect((await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s1.token)).body.me.shield).toBe(true);
    expect((await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s4.token)).body.me.shield).toBe(true);
    const q = (await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s1.token)).body.question;
    await req("POST", `/me/raids/${w.raid.id}/answer`, { qid: q.id, answer: (right(w.raid.id, q.id) + 1) % 3 }, w.s1.token);
    expect((await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s1.token)).body.me.shield).toBe(false);
  });

  it("teacher challenge: later questions are hard, attacks stay at 1 damage and misses cost only 1 stamina", async () => {
    const w = await mkWorld();
    expect((await req("POST", `${w.url}/${w.raid.id}/signal`, { kind: "challenge" }, w.teacher2.token)).status).toBe(403);
    expect((await req("POST", `${w.url}/${w.raid.id}/signal`, { kind: "challenge" }, w.teacher.token)).status).toBe(200);
    expect((await req("POST", `${w.url}/${w.raid.id}/signal`, { kind: "challenge" }, w.teacher.token)).status).toBe(409);
    const late = await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s4.token);
    expect(late.body.raid.challenge).toBe(true);
    expect(late.body.log.at(-1)).toMatchObject({ kind: "phase", actor: "Teacher", detail: "teacher_challenge" });
    const q = (await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s1.token)).body.question;
    expect(q.challenge).toBe(true);
    expect(q.hard).toBe(true);
    const a = await req("POST", `/me/raids/${w.raid.id}/answer`, { qid: q.id, answer: right(w.raid.id, q.id) }, w.s1.token);
    expect(a.body.correct).toBe(true);
    expect(a.body.boss.hp).toBe(11);
    const q2 = (await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s1.token)).body.question;
    const wrong = await req("POST", `/me/raids/${w.raid.id}/answer`, { qid: q2.id, answer: (right(w.raid.id, q2.id) + 1) % 3 }, w.s1.token);
    expect(wrong.body).toMatchObject({ correct: false, staminaLost: true });
    expect(wrong.body.me.stamina).toBe(2);
  });
});

describe("instant battle updates (server-sent events)", () => {
  /** Open a stream and collect events until `ms` passes. */
  const listen = async (raidId: string, token: string, ms: number) => {
    const ctrl = new AbortController();
    const r = await fetch(`http://localhost:${port}/me/raids/${raidId}/events`, { headers: { authorization: `Bearer ${token}` }, signal: ctrl.signal });
    const events: string[] = [];
    let text = "";
    const done = (async () => {
      if (!r.body) return;
      const reader = r.body.getReader(); const dec = new TextDecoder();
      try { for (;;) { const { value, done } = await reader.read(); if (done) break; text += dec.decode(value); } } catch { /* aborted */ }
    })();
    const stop = async () => { await new Promise((res) => setTimeout(res, ms)); ctrl.abort(); await done; for (const m of text.matchAll(/event: (\w+)/g)) events.push(m[1]!); return { status: r.status, events, text }; };
    return { status: r.status, stop };
  };

  it("a teammate hears a hit at once; another party and another class do not; no game data in the stream", async () => {
    const w = await mkWorld();
    const mate = await listen(w.raid.id, w.s2.token, 900);           // Ravi, same team as Asha
    const solo = await listen(w.raid.id, w.s4.token, 900);           // Zoya, same class, own party
    expect(mate.status).toBe(200);
    expect((await fetch(`http://localhost:${port}/me/raids/${w.raid.id}/events`, { headers: { authorization: `Bearer ${w.s3.token}` } })).status).toBe(404); // other class
    const q = await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s1.token);
    await req("POST", `/me/raids/${w.raid.id}/answer`, { qid: q.body.question.id, answer: right(w.raid.id, q.body.question.id) }, w.s1.token);
    const heard = await mate.stop(), quiet = await solo.stop();
    expect(heard.events[0]).toBe("hello");
    expect(heard.events).toContain("changed");
    expect(quiet.events).toEqual(["hello"]);
    expect(heard.text).not.toMatch(/hp|Asha|question|correct/i); // a signal only — state comes from the authorised GET
  });

  it("caps open streams per learner", async () => {
    const w = await mkWorld();
    const open = await Promise.all([0, 1, 2].map(() => listen(w.raid.id, w.s1.token, 300)));
    expect(open.every((o) => o.status === 200)).toBe(true);
    expect((await fetch(`http://localhost:${port}/me/raids/${w.raid.id}/events`, { headers: { authorization: `Bearer ${w.s1.token}` } })).status).toBe(429);
    await Promise.all(open.map((o) => o.stop()));
  });
});

describe("study strike: tap to unlock a passage, read it, answer about it", () => {
  const study = (raidId: string, t: string, body: object = {}) => req("POST", `/me/raids/${raidId}/study`, body, t);
  const age = (raidId: string, userId: string, ms = 20_000) => { const m = dungeons.raids.member(raidId, userId)!; m.study!.openedAt -= ms; dungeons.raids.putMember(m); };
  const withGlossary = async () => {
    const w = await mkWorld();
    const { setGlossary } = await import("../src/courses");
    setGlossary(courses, courses.courseById(w.course.id)!, [
      { term: "Numerator", definition: "the top number of a fraction, how many parts are taken" },
      { term: "Denominator", definition: "the bottom number of a fraction, how many equal parts make a whole" },
      { term: "Equivalent fractions", definition: "fractions that name the same amount, like 1/2 and 2/4" },
    ]);
    return w;
  };

  it("needs something to read; the right option never leaves the server; too fast does not count", async () => {
    const bare = await mkWorld();
    expect((await req("GET", `/me/raids/${bare.raid.id}`, undefined, bare.s1.token)).body.study).toMatchObject({ available: false, ready: false });
    expect((await study(bare.raid.id, bare.s1.token)).body.error).toBe("NOTHING_TO_READ");
    const w = await withGlossary();
    const v = (await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s1.token)).body;
    expect(v.study).toMatchObject({ available: true, ready: true, open: null });
    const o = await study(w.raid.id, w.s1.token);
    expect(o.status).toBe(200);
    const s = o.body.study.open;
    expect(s.passage.length).toBeGreaterThan(20);
    expect(s.options).toHaveLength(3);
    expect(s.taps).toBeGreaterThan(0);
    expect(JSON.stringify(o.body.study)).not.toMatch(/"correct"|explanation|quote/);
    // reopening resumes the same text and the same clock (no re-rolling for an easier question)
    expect((await study(w.raid.id, w.s1.token)).body.study.open.id).toBe(s.id);
    const fast = await req("POST", `/me/raids/${w.raid.id}/study/answer`, { studyId: s.id, answer: 0 }, w.s1.token);
    expect(fast).toMatchObject({ status: 409, body: { error: "TOO_FAST" } });
    // a regular question cannot be opened while the text is open
    expect((await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s1.token)).body.error).toBe("OPEN_STUDY");
  });

  it("a right answer after reading is an extra hit; then the strike waits for three own actions", async () => {
    const w = await withGlossary();
    const s = (await study(w.raid.id, w.s1.token)).body.study.open;
    age(w.raid.id, w.s1.userId);
    const right = dungeons.raids.member(w.raid.id, w.s1.userId)!.study!.correct;
    const a = await req("POST", `/me/raids/${w.raid.id}/study/answer`, { studyId: s.id, answer: right }, w.s1.token);
    expect(a.body).toMatchObject({ correct: true, damage: 1 });
    expect(a.body.boss.hp).toBe(11);
    expect(a.body.log.some((e: any) => e.kind === "study")).toBe(true);
    expect(a.body.study).toMatchObject({ ready: false, inActions: 3 });
    expect((await study(w.raid.id, w.s1.token)).body.error).toBe("STUDY_NOT_READY");
    // three own battle actions bring it back
    for (let i = 0; i < 3; i++) {
      const q = await req("POST", `/me/raids/${w.raid.id}/question`, { action: "attack" }, w.s1.token);
      if (q.body.error === "NO_STAMINA") break;
      await req("POST", `/me/raids/${w.raid.id}/answer`, { qid: q.body.question.id, answer: rightIdx(w.raid.id, q.body.question.id) }, w.s1.token);
    }
    expect((await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s1.token)).body.study.ready).toBe(true);
  });

  it("a wrong answer costs nothing but the bonus and shows where the answer was; giving up uses the turn", async () => {
    const w = await withGlossary();
    const before = (await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s2.token)).body.me.stamina;
    const s = (await study(w.raid.id, w.s2.token)).body.study.open;
    age(w.raid.id, w.s2.userId);
    const right = dungeons.raids.member(w.raid.id, w.s2.userId)!.study!.correct;
    const a = await req("POST", `/me/raids/${w.raid.id}/study/answer`, { studyId: s.id, answer: (right + 1) % 3 }, w.s2.token);
    expect(a.body).toMatchObject({ correct: false, damage: 0, rightIndex: right });
    expect(a.body.quote.length).toBeGreaterThan(5);
    expect(a.body.boss.hp).toBe(12);
    expect(a.body.me.stamina).toBe(before);
    // still a miss for the battle record: no "flawless" trophy after a wrong reading answer
    expect(dungeons.raids.member(w.raid.id, w.s2.userId)!.stats).toMatchObject({ misses: 1 });
    // giving up: no damage, and the strike is used
    const w2 = await withGlossary();
    await study(w2.raid.id, w2.s1.token);
    const c = await study(w2.raid.id, w2.s1.token, { cancel: true });
    expect(c.body.study).toMatchObject({ open: null, ready: false });
    // leaving a text open past its time also uses the strike: no fresh text without three actions
    const w3 = await withGlossary();
    await study(w3.raid.id, w3.s1.token);
    age(w3.raid.id, w3.s1.userId, 11 * 60_000);
    expect((await req("GET", `/me/raids/${w3.raid.id}`, undefined, w3.s1.token)).body.study).toMatchObject({ open: null, ready: false, inActions: 3 });
    expect((await study(w3.raid.id, w3.s1.token)).body.error).toBe("STUDY_NOT_READY");
  });

  it("the study strike can land the last hit: victory and rewards come back with it", async () => {
    const w = await withGlossary();
    const s = (await study(w.raid.id, w.s1.token)).body.study.open;
    age(w.raid.id, w.s1.userId);
    const key = dungeons.raids.member(w.raid.id, w.s1.userId)!.partyKey;
    const p = dungeons.raids.party(w.raid.id, key)!; p.hp = 1; dungeons.raids.putParty(p);
    const right = dungeons.raids.member(w.raid.id, w.s1.userId)!.study!.correct;
    const a = await req("POST", `/me/raids/${w.raid.id}/study/answer`, { studyId: s.id, answer: right }, w.s1.token);
    expect(a.body).toMatchObject({ correct: true, victory: true });
    expect(a.body.rewards).toBeTruthy();
  });
});
const rightIdx = (raidId: string, qid: string) => correctIndex(raidId, dungeons.raids.raidById(raidId)!.questions.find((q) => q.id === qid)!);

describe("study strike sources (pure)", () => {
  it("falls back to a lesson summary with its own quiz, then to unit summaries; never invents", async () => {
    const { buildStudy, studyAvailable } = await import("../src/raid-study");
    const none = { glossary: [], lessons: [{ lessonId: "l1", title: "L1", quiz: [] }] };
    expect(studyAvailable(none)).toBe(false);
    expect(buildStudy(none, null, 0)).toBeNull();
    // the lesson's own question is used only when the shown text holds the answer
    const unrelated = { glossary: [], lessons: [{ lessonId: "l1", title: "Fractions", summary: "A fraction names a part of a whole.", quiz: [{ prompt: "3/4 + 1/4 = ?", options: ["1", "2"], correct: 0 }] }] };
    expect(studyAvailable(unrelated)).toBe(false);
    expect(buildStudy(unrelated, null, 0)).toBeNull();
    // an answer that sits beyond the shown (clipped) part of a long summary does not count
    const long = { glossary: [], lessons: [{ lessonId: "l1", title: "Long", summary: "Background. ".repeat(70) + "The answer is seven.", quiz: [{ prompt: "Which?", options: ["seven", "nine"], correct: 0 }] }] };
    expect(studyAvailable(long)).toBe(false);
    expect(buildStudy(long, null, 0)).toBeNull();
    const quiz = { glossary: [], lessons: [{ lessonId: "l1", title: "Halves", summary: "To halve a number, split it into two equal parts: half of 8 is 4.", quiz: [{ prompt: "Half of 8?", options: ["2", "4", "6"], correct: 1 }] }] };
    const a = buildStudy(quiz, null, 0, () => 0.3)!;
    expect(a.prompt).toBe("Half of 8?");
    expect(a.options[a.correct]).toBe("4");
    expect(a.minReadMs).toBeGreaterThanOrEqual(3000);
    const units = { glossary: [], lessons: [], units: ["Volcanoes", "Rivers", "Deserts"].map((t) => ({ lessonId: null, title: t, summary: `${t} are described here in enough words to make a real paragraph.` })) };
    expect(studyAvailable(units)).toBe(true);
    const u = buildStudy(units, null, 0, () => 0.1)!;
    expect(u.prompt).toBe("О чём в основном этот текст?");
    expect(u.passage).toContain(u.options[u.correct]!);
  });
});
