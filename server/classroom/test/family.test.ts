import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeStores, apiFor } from "../src/boot";
import { serverIdentity } from "../src/classerver";
import { register } from "../src/auth";
import { ageModeOf, capPolicy, inQuietHours, messagingAllows, quietForStudent } from "../src/family";
import { memSchoolStore } from "../src/schools";

const stores = makeStores();
let srv: Server;
let port = 0;
const req = (method: string, path: string, body?: unknown, token?: string) =>
  fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
const json = async (r: Response) => r.json() as Promise<Record<string, any>>;

let adminTok = "";
let teacherTok = "";
let teacherId = "";
let parentTok = "";

beforeAll(async () => {
  process.env.RATE_LIMIT_PER_MIN = "5000";
  const admin = register(stores.store, { region: "in", email: "fam-admin@example.com", displayName: "Fam Admin", password: "password123", birthYear: 1980 });
  stores.store.putRole({ userId: admin.id, kind: "platform_admin", scope: {} });
  const teacher = register(stores.store, { region: "in", email: "fam-teacher@example.com", displayName: "Fam Teacher", password: "password123", birthYear: 1985, roles: ["teacher"] });
  teacherId = teacher.id;
  register(stores.store, { region: "in", email: "fam-parent@example.com", displayName: "Fam Parent", password: "password123", birthYear: 1982, roles: ["parent"] });
  srv = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
  const login = async (email: string) => (await json(await req("POST", "/auth/login", { region: "in", email, password: "password123" }))).token as string;
  adminTok = await login("fam-admin@example.com");
  teacherTok = await login("fam-teacher@example.com");
  parentTok = await login("fam-parent@example.com");
});
afterAll(() => srv?.close());

describe("age modes", () => {
  it("maps a roster band and refuses to loosen a minor", () => {
    expect(ageModeOf({ ageBand: 10 })).toBe("under13");
    expect(ageModeOf({ ageBand: 15 })).toBe("teen");
    expect(ageModeOf({ ageBand: 18 })).toBe("adult");
    expect(ageModeOf({ birthYear: 1990 }, Date.UTC(2026, 0, 1))).toBe("adult");
    const capped = capPolicy("under13", { studentUserId: "s", messaging: "class", aiTutor: true, screenMinutes: 400, quietFrom: "22:00", quietTo: "05:00" });
    expect(capped.messaging).toBe("teacher");
    expect(capped.avatarsSocial).toBe(false);
    expect(capped.screenMinutes).toBe(45);
    expect(capped.quietFrom).toBe("19:00");
    expect(inQuietHours("19:00", "08:00", new Date("2026-01-01T20:00:00Z"), "UTC")).toBe(true);
    expect(inQuietHours("19:00", "08:00", new Date("2026-01-01T12:00:00Z"), "UTC")).toBe(false);
    // 14:00 UTC is 19:30 in Kolkata (quiet) and 17:00 in Moscow (not yet).
    const afternoon = new Date("2026-01-15T14:00:00Z");
    expect(inQuietHours("19:00", "08:00", afternoon, "Asia/Kolkata")).toBe(true);
    expect(inQuietHours("19:00", "08:00", afternoon, "Europe/Moscow")).toBe(false);
    expect(inQuietHours("19:00", "08:00", afternoon, "UTC")).toBe(false);
  });

  it("a roster child's quiet hours follow the school region", () => {
    const schools = memSchoolStore();
    const child = { userId: "c", schoolId: "s", classId: "k", ageBand: 10, firstLoginCodeHash: null, firstLoginExpiresAt: null };
    schools.putSchoolStudent(child);
    const at = new Date("2026-01-15T14:00:00Z");
    schools.putSchool({ id: "s", name: "S", region: "in", contractFlags: {}, createdAt: 0 });
    expect(quietForStudent(schools, "c", at)).toBe(true);
    schools.putSchool({ id: "s", name: "S", region: "ru", contractFlags: {}, createdAt: 0 });
    expect(quietForStudent(schools, "c", at)).toBe(false);
  });
});

describe("parent links and minor defaults", () => {
  it("LES-007 a parent is a real role and a minor still cannot self-register", async () => {
    const me = await json(await req("GET", "/me", undefined, parentTok));
    expect(me.roles.map((r: { kind: string }) => r.kind)).toContain("parent");
    expect(me.roles.map((r: { kind: string }) => r.kind)).not.toContain("student");
    const child = await req("POST", "/auth/register", { region: "in", email: "kid@example.com", displayName: "Kid", password: "password123", birthYear: 2016 });
    expect(child.status).toBe(400);
    expect((await json(child)).error).toBe("AGE_RESTRICTED");
    const unknown = await req("POST", "/auth/register", { region: "in", email: "x@example.com", displayName: "X", password: "password123", birthYear: 1990, roles: ["wizard"] });
    expect((await json(unknown)).error).toBe("ROLE_UNKNOWN");
  });

  it("LES-UI-010 a parent approves messaging and the AI tutor; under-13 stays off until then", async () => {
    const school = (await json(await req("POST", "/schools", { name: "Family School", region: "in" }, adminTok))).school;
    await req("PUT", `/schools/${school.id}/flags`, { flags: { messaging: true } }, adminTok);
    stores.store.putRole({ userId: teacherId, kind: "teacher", scope: { schoolId: school.id } });
    const cls = (await json(await req("POST", `/schools/${school.id}/classes`, { name: "4A", teacherIds: [teacherId] }, teacherTok))).class;
    const roster = await json(await req("POST", `/schools/${school.id}/roster`, {
      students: [{ alias: "Mina", ageBand: 10, classId: cls.id, parentEmail: "fam-parent@example.com" }],
    }, adminTok));
    const childId = roster.students[0].userId as string;
    const kids = await json(await req("GET", "/me/children", undefined, parentTok));
    expect(kids.children[0].ageMode).toBe("under13");
    expect(kids.children[0].userId).toBe(childId);

    await req("POST", `/schools/${school.id}/consents`, { studentId: childId, kind: "base", formReceived: true }, adminTok);
    await req("POST", `/schools/${school.id}/consents`, { studentId: childId, kind: "messaging", formReceived: true }, adminTok);
    const blocked = await req("POST", "/msg/dm", { userId: childId }, teacherTok);
    expect((await json(blocked)).error).toBe("AGE_MESSAGING");
    const activated = await json(await req("POST", "/auth/activate", { code: roster.students[0].code, password: "password123" }));
    const childTok = activated.token as string;
    const before = await req("POST", "/assistant/chat", { message: "Что такое дробь?" }, childTok);
    expect(before.status).toBe(403);
    expect((await json(before)).error).toBe("AI_TUTOR_OFF");

    const saved = await json(await req("PUT", `/me/children/${childId}/controls`, { messaging: "class", aiTutor: true }, parentTok));
    expect(saved.policy.messaging).toBe("teacher");
    expect(saved.policy.aiTutor).toBe(true);
    const opened = await req("POST", "/msg/dm", { userId: childId }, teacherTok);
    expect(opened.status).toBe(201);
    const after = await req("POST", "/assistant/chat", { message: "Что такое дробь?" }, childTok);
    expect(after.status).toBe(200);

    const progress = await json(await req("GET", `/me/children/${childId}/progress`, undefined, parentTok));
    expect(progress.ageMode).toBe("under13");
    expect(progress.progress).toEqual([]);
  });

  it("classmates can message only when the school and both parents allow a teen", async () => {
    const school = (await json(await req("POST", "/schools", { name: "Peers", region: "in" }, adminTok))).school;
    await req("PUT", `/schools/${school.id}/flags`, { flags: { messaging: true, peerMessaging: true } }, adminTok);
    stores.store.putRole({ userId: teacherId, kind: "teacher", scope: { schoolId: school.id } });
    const cls = (await json(await req("POST", `/schools/${school.id}/classes`, { name: "8B", teacherIds: [teacherId] }, teacherTok))).class;
    const roster = await json(await req("POST", `/schools/${school.id}/roster`, {
      students: [
        { alias: "Asha", ageBand: 14, classId: cls.id },
        { alias: "Ravi", ageBand: 15, classId: cls.id },
      ],
    }, adminTok));
    const [a, b] = roster.students;
    const invite = await json(await req("POST", `/schools/${school.id}/guardians`, { studentId: a.userId }, adminTok));
    expect(invite.code).toMatch(/^[A-Z2-9]{8}$/);
    const redeemed = await req("POST", "/me/guardian/redeem", { code: invite.code }, parentTok);
    expect(redeemed.status).toBe(200);
    await req("POST", `/schools/${school.id}/guardians`, { studentId: b.userId, email: "fam-parent@example.com" }, adminTok);
    expect(messagingAllows(stores.schools, a.userId, "peer").ok).toBe(false);
    for (const id of [a.userId, b.userId]) {
      await req("PUT", `/me/children/${id}/controls`, { messaging: "class" }, parentTok);
    }
    expect(messagingAllows(stores.schools, a.userId, "peer").ok).toBe(true);
    expect(messagingAllows(stores.schools, b.userId, "peer").ok).toBe(true);
  });
});
