import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, createCourse, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memGamifyStore } from "../src/gamify";
import { itemsOf } from "../src/items";
import { memHeroStore } from "../src/hero";
import { memPackageStore } from "../src/teacher";
import { memTeamQuestStore } from "../src/teamquests";
import { hydrate, wireWriteThrough, PgWriter } from "../src/pg";

const store = memStore();
const courses = memCourseStore();
const progress = memProgressStore();
const schools = memSchoolStore();
const gamify = memGamifyStore();
const heroes = memHeroStore();
const teamQuests = memTeamQuestStore();

process.env.RATE_LIMIT_PER_MIN = "5000";
let srv: Server, port: number;

beforeAll(async () => {
  srv = makeApi(
    store,
    courses,
    progress,
    undefined,
    undefined,
    gamify, // 6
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
    schools, // 27
    undefined,
    undefined,
    heroes, // 30
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    teamQuests, // 37
  ).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});

afterAll(() => srv.close());

const req = async (method: string, p: string, b?: object, t?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method,
    headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });

const reg = async (email: string) => {
  const u = (await (await req("POST", "/auth/register", { region: "in", email, displayName: "Adult", password: "pw-123456", birthYear: 1990 })).json()) as any;
  const l = (await (await req("POST", "/auth/login", { region: "in", email, password: "pw-123456" })).json()) as any;
  return { token: l.token as string, userId: u.user.id as string };
};

let seq = 0;
const mkWorld = async () => {
  const n = ++seq;
  const admin = await reg(`coopadmin${n}@x.in`);
  store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
  const school = (await (await req("POST", "/schools", { name: "Sunrise Co-op", region: "in" }, admin.token)).json()).school;
  const teacher = await reg(`coopteach${n}@x.in`);
  store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId: school.id } });

  const c = createCourse(courses, teacher.userId, { title: "Maths 7", region: "in", curriculumTags: { subject: "maths" } });
  publishCourse(courses, c, [
    { title: "Fractions", durationSec: 300, packageUri: "demo://1" },
    { title: "Ratios", durationSec: 300, packageUri: "demo://2" },
  ]);
  const course = courses.courseById(c.id)!;

  const cls = (await (await req("POST", `/schools/${school.id}/classes`, { name: "7A", teacherIds: [teacher.userId], courseIds: [course.id] }, admin.token)).json()).class;
  const clsB = (await (await req("POST", `/schools/${school.id}/classes`, { name: "7B", teacherIds: [teacher.userId], courseIds: [course.id] }, admin.token)).json()).class;

  const mkStu = async (alias: string, classId: string) => {
    const st = (await (await req("POST", `/schools/${school.id}/roster`, { students: [{ alias, ageBand: 13, classId }] }, admin.token)).json()).students[0];
    await req("POST", `/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token);
    await req("POST", "/auth/activate", { code: st.code, password: "pw-123456" });
    const l = (await (await req("POST", "/auth/login", { region: "in", email: `st-${st.userId}@school.local`, password: "pw-123456" })).json()) as any;
    await req("POST", `/courses/${course.id}/enroll`, {}, l.token);
    return { userId: st.userId as string, token: l.token as string };
  };

  const asha = await mkStu("Asha", cls.id);
  const ravi = await mkStu("Ravi", cls.id);
  const outsider = await mkStu("Meera", clsB.id);

  await req("POST", `/schools/${school.id}/classes/${cls.id}/teams`, { name: "Solar Falcons", memberUserIds: [asha.userId, ravi.userId] }, teacher.token);

  return { admin, school, teacher, course, cls, clsB, asha, ravi, outsider };
};

describe("Proposal #5: Co-op Social RPG (Role Skill Trees, Squad SOS Beacon, Class Community Goals)", () => {
  it("manages JRPG role specialization and enforces tier prerequisites & skill points", async () => {
    const { asha, course } = await mkWorld();

    // Initial state: 0 XP -> 1 starter SP, default role 'sage'
    const initRes = await req("GET", "/hero/skills", undefined, asha.token);
    expect(initRes.status).toBe(200);
    const init = (await initRes.json()) as any;
    expect(init.roleId).toBe("sage");
    expect(init.totalPoints).toBe(1);
    expect(init.availablePoints).toBe(1);
    expect(init.nodes.length).toBe(12);

    // Switch role to healer
    const swRes = await req("POST", "/hero/skills/role", { roleId: "healer" }, asha.token);
    expect(swRes.status).toBe(200);
    const sw = (await swRes.json()) as any;
    expect(sw.roleId).toBe("healer");

    // Invalid role rejected
    const badRole = await req("POST", "/hero/skills/role", { roleId: "necromancer" }, asha.token);
    expect(badRole.status).toBe(400);

    // Cannot unlock tier 2 (healer_2) before tier 1 (healer_1)
    const preRes = await req("POST", "/hero/skills/unlock", { nodeId: "healer_2" }, asha.token);
    expect(preRes.status).toBe(400);
    expect(((await preRes.json()) as any).error).toBe("PREREQUISITE_LOCKED");

    // Unlock tier 1 (healer_1) -> succeeds, spends 1 SP, grants potion item
    const u1Res = await req("POST", "/hero/skills/unlock", { nodeId: "healer_1" }, asha.token);
    expect(u1Res.status).toBe(200);
    const u1 = (await u1Res.json()) as any;
    expect(u1.unlocked).toBe("healer_1");
    expect(u1.availablePoints).toBe(0);
    expect(u1.unlockedNodes).toContain("healer_1");

    const ashaItems = itemsOf(gamify, asha.userId, course.id);
    expect(ashaItems.some((i) => i.kind === "potion" && i.sourceId === "skill:healer_1")).toBe(true);

    // Cannot unlock healer_2 without SP
    const noSpRes = await req("POST", "/hero/skills/unlock", { nodeId: "healer_2" }, asha.token);
    expect(noSpRes.status).toBe(400);
    expect(((await noSpRes.json()) as any).error).toBe("NO_SKILL_POINTS");

    // Grant 250 XP -> totalPoints becomes 3, availablePoints becomes 2
    gamify.xpEvents.push({ id: "xp-test-1", userId: asha.userId, kind: "lesson_pass", xp: 250, at: Date.now() });
    const u2Res = await req("POST", "/hero/skills/unlock", { nodeId: "healer_2" }, asha.token);
    expect(u2Res.status).toBe(200);
    const u2 = (await u2Res.json()) as any;
    expect(u2.unlockedNodes).toEqual(["healer_1", "healer_2"]);
    expect(u2.availablePoints).toBe(1);
  });

  it("handles Squad SOS Beacons, prevents self-assist, grants helper XP (+healer bonus) and requester battle items", async () => {
    const { asha, ravi, outsider, course, cls } = await mkWorld();

    // Give Asha healer_1 and healer_2 so she earns the Beacon Responder bonus (+15 XP on top of +20 XP)
    gamify.xpEvents.push({ id: "xp-asha-prep", userId: asha.userId, kind: "lesson_pass", xp: 200, at: Date.now() });
    await req("POST", "/hero/skills/role", { roleId: "healer" }, asha.token);
    await req("POST", "/hero/skills/unlock", { nodeId: "healer_1" }, asha.token);
    await req("POST", "/hero/skills/unlock", { nodeId: "healer_2" }, asha.token);

    // Invalid topic rejected
    const badSos = await req("POST", "/squads/sos", { courseId: course.id, topic: "free_chat_text" }, ravi.token);
    expect(badSos.status).toBe(400);

    // Ravi lights a structured SOS beacon
    const createRes = await req("POST", "/squads/sos", {
      courseId: course.id,
      lessonId: course.lessons[1]!.id,
      topic: "stuck_concept",
    }, ravi.token);
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as any;
    expect(created.beacon.status).toBe("open");
    expect(created.beacon.requesterName).toBe("Ravi");
    expect(created.beacon.teamName).toBe("Solar Falcons");

    // Ravi cannot assist his own beacon
    const selfAssist = await req("POST", `/squads/sos/${created.beacon.id}/assist`, { assistCardCode: "card_step_by_step" }, ravi.token);
    expect(selfAssist.status).toBe(400);
    expect(((await selfAssist.json()) as any).error).toBe("SELF_ASSIST_FORBIDDEN");

    // Outsider in another class (7B) cannot assist a 7A beacon
    const outAssist = await req("POST", `/squads/sos/${created.beacon.id}/assist`, { assistCardCode: "card_step_by_step" }, outsider.token);
    expect(outAssist.status).toBe(403);

    // Asha lists class beacons and sees Ravi's open flare with canAssist=true
    const listRes = await req("GET", "/squads/sos", undefined, asha.token);
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as any;
    const found = listed.beacons.find((b: any) => b.id === created.beacon.id);
    expect(found).toBeTruthy();
    expect(found.canAssist).toBe(true);

    // Asha assists Ravi's beacon with card_step_by_step
    const assistRes = await req("POST", `/squads/sos/${created.beacon.id}/assist`, { assistCardCode: "card_step_by_step" }, asha.token);
    expect(assistRes.status).toBe(200);
    const assisted = (await assistRes.json()) as any;
    expect(assisted.beacon.status).toBe("assisted");
    expect(assisted.beacon.helperName).toBe("Asha");
    expect(assisted.xpAwarded).toBe(35); // 20 base + 15 healer_2 bonus
    expect(assisted.healerBonus).toBe(15);
    expect(assisted.grantedItem.kind).toBe("insight");

    // Ravi received the 'insight' item in his inventory
    const raviItems = itemsOf(gamify, ravi.userId, course.id);
    expect(raviItems.some((i) => i.kind === "insight" && i.sourceId === `sos:${created.beacon.id}`)).toBe(true);

    // Second assist on the same beacon returns 409 ALREADY_ASSISTED
    const dupAssist = await req("POST", `/squads/sos/${created.beacon.id}/assist`, { assistCardCode: "card_step_by_step" }, asha.token);
    expect(dupAssist.status).toBe(409);

    // Class Community Goal was automatically incremented by Asha's squad
    const goalRes = await req("GET", `/classes/${cls.id}/community-goal`, undefined, asha.token);
    expect(goalRes.status).toBe(200);
    const goalBody = (await goalRes.json()) as any;
    expect(goalBody.goal.currentXp).toBeGreaterThanOrEqual(35);
    expect(goalBody.goal.contributions["Solar Falcons"]).toBeGreaterThanOrEqual(35);
  });

  it("tracks Class Community Goal contributions and marks goal completed at target XP", async () => {
    const { asha, outsider, cls } = await mkWorld();

    // Outsider cannot view 7A community goal
    const forbiddenGoal = await req("GET", `/classes/${cls.id}/community-goal`, undefined, outsider.token);
    expect(forbiddenGoal.status).toBe(403);

    // Contribute in chunks up to 2500 XP
    for (let i = 0; i < 5; i++) {
      const cRes = await req("POST", `/classes/${cls.id}/community-goal/contribute`, { xp: 500, squadName: "Solar Falcons" }, asha.token);
      expect(cRes.status).toBe(200);
    }

    const doneRes = await req("GET", `/classes/${cls.id}/community-goal`, undefined, asha.token);
    expect(doneRes.status).toBe(200);
    const doneBody = (await doneRes.json()) as any;
    expect(doneBody.goal.currentXp).toBe(2500);
    expect(doneBody.goal.status).toBe("completed");
    expect(doneBody.progressPct).toBe(100);
  });

  it("persists skill trees, SOS beacons, and community goals via Postgres write-through and hydrate", async () => {
    const sqlLog: { text: string; params: unknown[] }[] = [];
    const fakeQ = {
      query: async (text: string, params: unknown[] = []) => {
        sqlLog.push({ text, params });
        return { rows: [] };
      },
    };
    const w = new PgWriter(fakeQ);
    const h1 = memHeroStore();
    wireWriteThrough(
      w,
      memStore(),
      memCourseStore(),
      memProgressStore(),
      memPackageStore(),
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
      h1,
    );

    h1.coop.putSkillTree({ userId: "u1", region: "in", roleId: "scout", unlockedNodes: ["scout_1"], updatedAt: 1700000000000 });
    h1.coop.putBeacon({
      id: "b1",
      region: "in",
      schoolId: "s1",
      classId: "c1",
      teamId: "t1",
      requesterId: "u1",
      courseId: "co1",
      lessonId: "l1",
      topic: "stuck_concept",
      status: "open",
      helperId: null,
      assistCardCode: null,
      assistNote: null,
      createdAt: 1700000000000,
      assistedAt: null,
    });
    h1.coop.putGoal({
      id: "g1",
      region: "in",
      schoolId: "s1",
      classId: "c1",
      title: "Goal 1",
      targetXp: 2500,
      currentXp: 500,
      rewardTitle: "Banner",
      contributions: { Falcons: 500 },
      status: "active",
      createdAt: 1700000000000,
    });
    await w.drain();

    expect(sqlLog.some((s) => s.text.includes("insert into hero_skill_trees"))).toBe(true);
    expect(sqlLog.some((s) => s.text.includes("insert into squad_sos_beacons"))).toBe(true);
    expect(sqlLog.some((s) => s.text.includes("insert into class_community_goals"))).toBe(true);

    const h2 = memHeroStore();
    const hydrateQ = {
      query: async (text: string) => {
        if (text.includes("from hero_skill_trees")) {
          return { rows: [{ user_id: "u1", region: "in", role_id: "scout", unlocked_nodes: ["scout_1"], updated_at: "1700000000000" }] };
        }
        if (text.includes("from squad_sos_beacons")) {
          return {
            rows: [{
              id: "b1", region: "in", school_id: "s1", class_id: "c1", team_id: "t1", requester_id: "u1",
              course_id: "co1", lesson_id: "l1", topic: "stuck_concept", status: "open", helper_id: null,
              assist_card_code: null, assist_note: null, created_at: "1700000000000", assisted_at: null,
            }],
          };
        }
        if (text.includes("from class_community_goals")) {
          return {
            rows: [{
              id: "g1", region: "in", school_id: "s1", class_id: "c1", title: "Goal 1",
              target_xp: 2500, current_xp: 500, reward_title: "Banner", contributions: { Falcons: 500 },
              status: "active", created_at: "1700000000000",
            }],
          };
        }
        return { rows: [] };
      },
    };
    await hydrate(
      hydrateQ,
      memStore(),
      memCourseStore(),
      memProgressStore(),
      memPackageStore(),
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
      h2,
    );

    expect(h2.coop.getSkillTree("u1", "in").roleId).toBe("scout");
    expect(h2.coop.getSkillTree("u1", "in").unlockedNodes).toEqual(["scout_1"]);
    expect(h2.coop.beaconById("b1")?.topic).toBe("stuck_concept");
    expect(h2.coop.goalById("g1")?.currentXp).toBe(500);
  });
});
