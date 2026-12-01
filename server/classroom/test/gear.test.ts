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
import { memHeroStore } from "../src/hero";
import { creatureById } from "../src/creatures";
import { equip, earned, GEAR, GEAR_BANNED, gearById, grantEarned, isoWeek, memGearStore, SLOTS, type GearFacts } from "../src/gear";

// V-12 «Мой герой — снаряжение» — synthetic data only.
const F = (o: Partial<GearFacts> = {}): GearFacts => ({ prologueDone: false, lessonsDone: 0, coursesDone: 0, hwDoneTimes: [], bestStreak: 0,
  examPassed: false, bossesWon: [], supports: { healer: 0, guardian: 0, scout: 0, sage: 0 }, ...o });
const D = 86400_000;

describe("gear catalog + rules (pure)", () => {
  it("🔴 guard: 30 items, valid slots, roster bosses only, no religious / marital / faith / real-weapon / revealing words", () => {
    expect(GEAR).toHaveLength(30);
    expect(new Set(GEAR.map((g) => g.id)).size).toBe(30);
    for (const g of GEAR) {
      expect(SLOTS).toContain(g.slot);
      const toks = [g.id, g.visual, g.titleKey ?? ""].join(" ").toLowerCase().split(/[^a-z]+/);
      for (const b of GEAR_BANNED) expect(toks, `${g.id} uses «${b}»`).not.toContain(b);
      if (g.rule.kind === "boss" && g.rule.creatureId !== "*") expect(creatureById(g.rule.creatureId), g.id).toBeTruthy();
    }
  });
  it("every rule kind is earned only by its fact", () => {
    const by = (id: string) => gearById(id)!;
    expect(earned(by("tunic_plain"), F())).toBe("starter");
    expect(earned(by("cloak_traveler"), F())).toBeNull();
    expect(earned(by("cloak_traveler"), F({ prologueDone: true }))).toBe("prologue");
    expect(earned(by("compass_explorer"), F({ lessonsDone: 9 }))).toBeNull();
    expect(earned(by("compass_explorer"), F({ lessonsDone: 10 }))).toBe("lessons:10");
    expect(earned(by("hood_pathfinder"), F({ coursesDone: 1 }))).toBeNull();
    expect(earned(by("hood_pathfinder"), F({ coursesDone: 2 }))).toBe("courses:2");
    // 5 homeworks inside 7 days — spread over 10 days is not enough
    expect(earned(by("ring_focus"), F({ hwDoneTimes: [0, 2 * D, 4 * D, 8 * D, 10 * D] }))).toBeNull();
    expect(earned(by("ring_focus"), F({ hwDoneTimes: [0, D, 2 * D, 3 * D, 6.5 * D] }))).toBe("hwWeek:5");
    expect(earned(by("ring_insight"), F({ hwDoneTimes: Array.from({ length: 10 }, (_, i) => i * 3 * D) }))).toBe("hwTotal:10");
    expect(earned(by("bracelet_streak"), F({ bestStreak: 7 }))).toBe("streak:7");
    expect(earned(by("bow_scout"), F({ supports: { healer: 9, guardian: 0, scout: 4, sage: 0 } }))).toBeNull();
    expect(earned(by("bow_scout"), F({ supports: { healer: 0, guardian: 0, scout: 5, sage: 0 } }))).toBe("role:scout:5");
    expect(earned(by("amulet_victor"), F({ examPassed: true }))).toBe("exam");
    expect(earned(by("crest_manticore"), F({ bossesWon: ["crocotta"] }))).toBeNull();
    expect(earned(by("crest_manticore"), F({ bossesWon: ["manticore"] }))).toBe("boss:manticore");
    // the generic trophy is only for bosses without their own set
    expect(earned(by("amulet_trophy"), F({ bossesWon: ["manticore"] }))).toBeNull();
    expect(earned(by("amulet_trophy"), F({ bossesWon: ["rumblefoot"] }))).toBe("boss:rumblefoot");
  });
  it("grant is idempotent; equip checks ownership and slot; two rings; one ring can't sit on both hands", () => {
    const gs = memGearStore();
    expect(grantEarned(gs, "u", F()).sort()).toEqual(["headband_cloth", "staff_wooden", "tunic_plain"]);
    expect(grantEarned(gs, "u", F())).toEqual([]);
    expect(equip(gs, "u", "ring1", "ring_focus")).toEqual({ error: "NOT_OWNED", code: 403 });
    grantEarned(gs, "u", F({ hwDoneTimes: Array.from({ length: 10 }, (_, i) => i * 0.5 * D) }));
    expect(equip(gs, "u", "head", "ring_focus")).toEqual({ error: "BAD_SLOT", code: 400 });
    expect(equip(gs, "u", "pocket", "ring_focus")).toEqual({ error: "BAD_SLOT", code: 400 });
    equip(gs, "u", "ring1", "ring_focus"); const l = equip(gs, "u", "ring2", "ring_insight") as any;
    expect([l.slots.ring1, l.slots.ring2]).toEqual(["ring_focus", "ring_insight"]);
    const moved = equip(gs, "u", "ring2", "ring_focus") as any;
    expect([moved.slots.ring1, moved.slots.ring2]).toEqual([null, "ring_focus"]);
    expect(isoWeek(Date.UTC(2026, 9, 23))).toBe("2026-W43");
  });
});

// ---- API ---------------------------------------------------------------------
const store = memStore(), courses = memCourseStore(), progress = memProgressStore(), schools = memSchoolStore();
const teamQuests = memTeamQuestStore(), gamify = memGamifyStore(), dungeons = memDungeonStore(), heroes = memHeroStore();
process.env.RATE_LIMIT_PER_MIN = "5000";
let srv: Server, port: number;
beforeAll(async () => {
  const a: any[] = Array(41).fill(undefined);
  a[0] = store; a[1] = courses; a[2] = progress; a[5] = gamify; a[26] = schools; a[29] = heroes; a[36] = teamQuests; a[40] = dungeons;
  srv = (makeApi as any)(...a).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());
const req = async (method: string, p: string, b?: object, t?: string) => {
  const r = await fetch(`http://localhost:${port}${p}`, { method, headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) }, ...(b ? { body: JSON.stringify(b) } : {}) });
  return { status: r.status, body: (await r.json()) as any };
};
const reg = async (email: string) => {
  const u = (await req("POST", "/auth/register", { region: "in", email, displayName: "Adult", password: "pw-123456", birthYear: 1990 })).body;
  const l = (await req("POST", "/auth/login", { region: "in", email, password: "pw-123456" })).body;
  return { token: l.token as string, userId: u.user.id as string };
};
let seq = 0;
const mkWorld = async () => {
  const n = ++seq;
  const admin = await reg(`ga${n}@x.in`); store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
  const school = (await req("POST", "/schools", { name: "S", region: "in" }, admin.token)).body.school;
  const teacher = await reg(`gt${n}@x.in`); store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId: school.id } });
  const c = createCourse(courses, teacher.userId, { title: "Fractions", region: "in" });
  publishCourse(courses, c, [{ title: "L1", durationSec: 60, packageUri: "p" }, { title: "L2", durationSec: 60, packageUri: "p" }]);
  const cls = (await req("POST", `/schools/${school.id}/classes`, { name: "7A", teacherIds: [teacher.userId], courseIds: [c.id] }, admin.token)).body.class;
  const cls2 = (await req("POST", `/schools/${school.id}/classes`, { name: "7B", teacherIds: [teacher.userId], courseIds: [c.id] }, admin.token)).body.class;
  const mkStu = async (alias: string, classId: string) => {
    const st = (await req("POST", `/schools/${school.id}/roster`, { students: [{ alias, ageBand: 13, classId }] }, admin.token)).body.students[0];
    await req("POST", `/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token);
    await req("POST", "/auth/activate", { code: st.code, password: "pw-123456" });
    const l = (await req("POST", "/auth/login", { region: "in", email: `st-${st.userId}@school.local`, password: "pw-123456" })).body;
    return { userId: st.userId as string, token: l.token as string };
  };
  const s1 = await mkStu("Asha", cls.id), s2 = await mkStu("Ravi", cls.id), s3 = await mkStu("Meera", cls2.id);
  await req("POST", `/schools/${school.id}/classes/${cls.id}/teams`, { name: "Tigers", memberUserIds: [s1.userId, s2.userId] }, teacher.token);
  const raid = (await req("POST", `/schools/${school.id}/classes/${cls.id}/raids`, { courseId: c.id, creatureId: "manticore", usePool: false,
    questions: [{ prompt: "1+1", options: ["1", "2", "3"], correct: 1 }, { prompt: "2+2", options: ["4", "5"], correct: 0 }] }, teacher.token)).body.raid;
  return { school, cls, teacher, s1, s2, s3, course: c, raid };
};

describe("V-12 gear API", () => {
  it("starter kit on first read; facts grant more; idempotent; «за что» is stored", async () => {
    const w = await mkWorld();
    let g = (await req("GET", "/me/hero/gear", undefined, w.s1.token)).body;
    expect(g.owned.map((o: any) => o.id).sort()).toEqual(["headband_cloth", "staff_wooden", "tunic_plain"]);
    expect(g.loadout.slots).toMatchObject({ armor: "tunic_plain", main: "staff_wooden", head: "headband_cloth" });
    expect(g.locked).toHaveLength(27);
    // a finished course (server badge) → the Pathfinder jerkin + its title
    progress.addBadge({ id: "b1", userId: w.s1.userId, kind: "course_complete", courseId: w.course.id, earnedAt: 1 });
    g = (await req("GET", "/me/hero/gear", undefined, w.s1.token)).body;
    expect(g.fresh).toEqual(["armor_pathfinder"]);
    expect(g.owned.find((o: any) => o.id === "armor_pathfinder")).toMatchObject({ reasonKey: "courses", source: "courses:1" });
    expect(g.titles).toContain("pathfinder");
    expect((await req("GET", "/me/hero/gear", undefined, w.s1.token)).body.fresh).toEqual([]);
    // a won boss the student took part in → the boss set item
    const party = dungeons.raids.partiesOf(w.raid.id)[0] ?? { raidId: w.raid.id, partyKey: "x", hpMax: 12, hp: 0, wonAt: null, rewardedUserIds: [] };
    dungeons.raids.putParty({ ...party, hp: 0, wonAt: Date.now(), rewardedUserIds: [w.s1.userId] });
    expect((await req("GET", "/me/hero/gear", undefined, w.s1.token)).body.fresh).toEqual(["crest_manticore"]);
    expect((await req("GET", "/me/hero/gear", undefined, w.s2.token)).body.owned.map((o: any) => o.id)).not.toContain("crest_manticore"); // didn't take part
  });

  it("equip via API: not owned 403, wrong slot 400; titles only if earned", async () => {
    const w = await mkWorld();
    await req("GET", "/me/hero/gear", undefined, w.s1.token);
    expect((await req("PUT", "/me/hero/gear", { slot: "ring1", itemId: "ring_focus" }, w.s1.token)).status).toBe(403);
    expect((await req("PUT", "/me/hero/gear", { slot: "head", itemId: "tunic_plain" }, w.s1.token)).status).toBe(400);
    expect((await req("PUT", "/me/hero/gear", { slot: "armor", itemId: null }, w.s1.token)).body.loadout.slots.armor).toBeNull();
    expect((await req("PUT", "/me/hero/gear", { title: "exam_victor" }, w.s1.token)).status).toBe(403);
  });

  it("role mastery counts correct support answers in the boss battle", async () => {
    const w = await mkWorld();
    const lo = heroes.gear.loadout(w.s1.userId);
    heroes.gear.putLoadout({ ...lo, supports: { ...lo.supports, scout: 4 } });
    await req("POST", `/me/raids/${w.raid.id}/role`, { role: "scout" }, w.s1.token);
    await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s2.token); // Ravi joins
    const st = (await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s1.token)).body;
    const ravi = st.party.mates.find((m: any) => !m.me).handle;
    const q = (await req("POST", `/me/raids/${w.raid.id}/question`, { action: "support", target: ravi }, w.s1.token)).body.question;
    const r = dungeons.raids.raidById(w.raid.id)!;
    const { correctIndex } = await import("../src/raid");
    await req("POST", `/me/raids/${w.raid.id}/answer`, { qid: q.id, answer: correctIndex(r.id, r.questions.find((x) => x.id === q.id)!) }, w.s1.token);
    expect(heroes.gear.loadout(w.s1.userId).supports.scout).toBe(5);
    expect((await req("GET", "/me/hero/gear", undefined, w.s1.token)).body.fresh).toContain("bow_scout");
  });

  it("weekly perk: only while worn, one battle item a week", async () => {
    const w = await mkWorld();
    heroes.gear.grant({ userId: w.s1.userId, itemId: "ring_insight", reasonKey: "hwTotal", source: "hwTotal:10", grantedAt: 1 });
    const insights = async () => (await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s1.token)).body.items.insight;
    expect(await insights()).toBe(0); // owned but not worn
    await req("PUT", "/me/hero/gear", { slot: "ring1", itemId: "ring_insight" }, w.s1.token);
    expect(await insights()).toBe(1);
    expect(await insights()).toBe(1); // same week — still one
    expect(gamify.items.filter((x) => x.userId === w.s1.userId && x.sourceId.startsWith("gear:ring_insight:"))).toHaveLength(1);
  });

  it("🔴 teammates see looks only (no item ids, names, perks); another class sees nothing", async () => {
    const w = await mkWorld();
    heroes.gear.grant({ userId: w.s2.userId, itemId: "ring_insight", reasonKey: "hwTotal", source: "x", grantedAt: 1 });
    await req("PUT", "/me/hero/gear", { slot: "ring1", itemId: "ring_insight" }, w.s2.token);
    await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s2.token);
    const st = (await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s1.token)).body;
    const ravi = st.party.mates.find((m: any) => !m.me);
    expect(ravi.gear).toMatchObject({ ring1: "ring:marigold", armor: "tunic:sand" });
    const blob = JSON.stringify(st.party);
    expect(blob).not.toContain("ring_insight"); expect(blob).not.toContain("insight_weekly"); expect(blob).not.toContain(w.s2.userId);
    expect((await req("GET", `/me/raids/${w.raid.id}`, undefined, w.s3.token)).status).toBe(404);
  });
});
