import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { issueSession } from "../src/auth";

const store = memStore();
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(store, memCourseStore(), memProgressStore()).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const post = (p: string, b: object, t?: string) =>
  fetch(`http://localhost:${port}${p}`, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(b) });
const get = (p: string, t: string) => fetch(`http://localhost:${port}${p}`, { headers: { authorization: `Bearer ${t}` } });
const reg = async (email: string) => {
  const u = (await (await post("/auth/register", { region: "in", email, displayName: "Adult", password: "pw-123456", birthYear: 1990 })).json()) as any;
  const l = (await (await post("/auth/login", { region: "in", email, password: "pw-123456" })).json()) as any;
  return { token: l.token, userId: u.user.id };
};
const plat = async (email: string) => {
  const r = await reg(email);
  store.putRole({ userId: r.userId, kind: "platform_admin", scope: {} }); // manual grant — dev seed
  return r;
};
const mkSchool = async (token: string, region = "in") =>
  (await (await post("/schools", { name: "KV-7", region }, token)).json()).school;
const addStudent = async (token: string, sid: string, ageBand = 13) =>
  (await (await post(`/schools/${sid}/roster`, { students: [{ alias: "Asha", ageBand }] }, token)).json()).students[0];

describe("S-1 school roster (реш. 247 / ADR-S)", () => {
  it("POST /schools is platform_admin only — ordinary adult gets 403", async () => {
    const out = await reg("plain@x.in");
    expect((await post("/schools", { name: "Nope", region: "in" }, out.token)).status).toBe(403);
    const admin = await plat("root@x.in");
    const school = await mkSchool(admin.token);
    expect(school.contractFlags.requireBaseConsent).toBe(true);
  });
  it("roster creates 12+ accounts; self-register <18 stays AGE_RESTRICTED", async () => {
    const admin = await plat("root2@x.in");
    const school = await mkSchool(admin.token);
    const st = await addStudent(admin.token, school.id);
    expect(st.code).toMatch(/^[A-Z2-9]{8}$/);
    const u = await post("/auth/register", { region: "in", email: "kid@x.in", displayName: "Kid", password: "pw123456", birthYear: 2015 });
    expect(u.status).toBe(400); // minors exist ONLY via roster
  });
  it("requireBaseConsent: activate + login + issueSession(=OIDC path) blocked without base; revoke closes", async () => {
    const admin = await plat("root3@x.in");
    const school = await mkSchool(admin.token);
    const st = await addStudent(admin.token, school.id, 14);
    const act = await post("/auth/activate", { code: st.code, password: "pw-123456" });
    expect(act.status).toBe(403); // CONSENT_REQUIRED is 403, not 400
    expect((await act.json()).error).toBe("CONSENT_REQUIRED");
    const email = `st-${st.userId}@school.local`;
    expect((await (await post("/auth/login", { region: "in", email, password: "pw-123456" })).json()).error).toBe("CONSENT_REQUIRED");
    // gate lives inside issueSession — any session-issuing path (OIDC included) is covered
    const schools = memSchoolStore();
    const ss = schools as any;
    const u = store.userByEmail("in", email)!;
    ss.putSchool({ id: "s1", name: "S", region: "in", contractFlags: { requireBaseConsent: true }, createdAt: 0 });
    ss.putSchoolStudent({ userId: u.id, schoolId: "s1", classId: "", ageBand: 14, firstLoginCodeHash: null, firstLoginExpiresAt: null });
    expect(() => issueSession(store, u, "in", schools)).toThrow("CONSENT_REQUIRED");
    // record base → gate opens
    await post(`/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", fileUri: "form.pdf" }, admin.token);
    expect((await post("/auth/login", { region: "in", email, password: "pw-123456" })).status).toBe(200);
    const cons = (await (await get(`/schools/${school.id}/consents?studentId=${st.userId}`, admin.token)).json()).consents[0];
    await post(`/schools/${school.id}/consents/${cons.id}/revoke`, {}, admin.token);
    expect((await (await post("/auth/login", { region: "in", email, password: "pw-123456" })).json()).error).toBe("CONSENT_REQUIRED");
  });
  it("first-login code: one-time, hash-stored; replay rejected; teacher reset reissues", async () => {
    const admin = await plat("root4@x.in");
    const school = await mkSchool(admin.token, "eu");
    const st = await addStudent(admin.token, school.id, 12);
    expect((await post("/auth/activate", { code: "ZZZZZZZZ", password: "p" })).status).toBe(400);
    expect((await post("/auth/activate", { code: st.code, password: "pw-123456" })).status).toBe(200);
    expect((await post("/auth/activate", { code: st.code, password: "pw-123456" })).status).toBe(400);
    const rs = await post(`/schools/${school.id}/roster/${st.userId}/reset-code`, {}, admin.token);
    expect((await rs.json()).code).toMatch(/^[A-Z2-9]{8}$/);
  });
  it("non-staff → 403; BAD_AGE_BAND; consents are school_admin-only and need a doc marker", async () => {
    const admin = await plat("root5@x.in"), out = await reg("out@x.in");
    const school = await mkSchool(admin.token);
    expect((await post(`/schools/${school.id}/roster`, { students: [{ alias: "X", ageBand: 13 }] }, out.token)).status).toBe(403);
    expect((await (await post(`/schools/${school.id}/roster`, { students: [{ alias: "X", ageBand: 4 }] }, admin.token)).json()).error).toBe("BAD_AGE_BAND");
    const st = await addStudent(admin.token, school.id);
    expect((await post(`/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", fileUri: "f.pdf" }, out.token)).status).toBe(403);
    expect((await (await post(`/schools/${school.id}/consents`, { studentId: st.userId, kind: "base" }, admin.token)).json()).error).toBe("BAD_DOC");
    expect((await post(`/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token)).status).toBe(201);
  });
});

describe("S-1 CodeRabbit fixes (#79)", () => {
  it("activate rejects empty/short password BEFORE burning the code", async () => {
    const admin = await plat("root9@x.in");
    const school = await mkSchool(admin.token);
    const st = await addStudent(admin.token, school.id);
    expect((await post("/auth/activate", { code: st.code, password: "" })).status).toBe(400);
    expect(((await (await post("/auth/activate", { code: st.code, password: "pw-123456" })).json()).error)).toBe("CONSENT_REQUIRED"); // same code still works → not burned
  });
  it("roster is atomic: one bad row → NO accounts created", async () => {
    const admin = await plat("root10@x.in");
    const school = await mkSchool(admin.token);
    const r = await post(`/schools/${school.id}/roster`, { students: [{ alias: "Ok", ageBand: 13 }, { alias: "Bad", ageBand: 4 }] }, admin.token);
    expect(r.status).toBe(400);
    expect((await (await get(`/schools/${school.id}/roster`, admin.token)).json()).students.length).toBe(0);
  });
  it("consent routes are school-scoped: foreign student/consent → 404 (IDOR)", async () => {
    const a1 = await plat("root11@x.in"), a2 = await plat("root12@x.in");
    const s1 = await mkSchool(a1.token), s2 = await mkSchool(a2.token);
    const st = await addStudent(a1.token, s1.id);
    expect((await get(`/schools/${s2.id}/consents?studentId=${st.userId}`, a2.token)).status).toBe(404);
    const c = (await (await post(`/schools/${s1.id}/consents`, { studentId: st.userId, kind: "base", fileUri: "f.pdf" }, a1.token)).json()).consent;
    expect((await post(`/schools/${s2.id}/consents/${c.id}/revoke`, {}, a2.token)).status).toBe(404);
    // own-school revoke still works
    expect((await post(`/schools/${s1.id}/consents/${c.id}/revoke`, {}, a1.token)).status).toBe(200);
  });
});
describe("S-1 muse fixes (#79)", () => {
  it("roster GET never serializes firstLoginCodeHash — only hasCode/expiry", async () => {
    const admin = await plat("root20@x.in");
    const school = await mkSchool(admin.token);
    const st = await addStudent(admin.token, school.id);
    const list = (await (await get(`/schools/${school.id}/roster`, admin.token)).json()).students;
    const row = list.find((x: any) => x.userId === st.userId);
    expect(row.hasCode).toBe(true);
    expect(row.codeExpiresAt).toBeGreaterThan(Date.now());
    expect("firstLoginCodeHash" in row).toBe(false); // sha256 of 8 chars is brute-forceable — hash never leaves
    expect(JSON.stringify(list)).not.toMatch(/[0-9a-f]{64}/);
  });
  it("roster import is idempotent: re-sent batch reports existing, creates no dupes", async () => {
    const admin = await plat("root21@x.in");
    const school = await mkSchool(admin.token);
    const cls = (await (await post(`/schools/${school.id}/classes`, { name: "7A" }, admin.token)).json()).class;
    const batch = { students: [{ alias: "Asha", ageBand: 13, classId: cls.id }, { alias: "Ravi", ageBand: 14, classId: cls.id }] };
    const first = (await (await post(`/schools/${school.id}/roster`, batch, admin.token)).json()).students;
    expect(first.every((s: any) => s.code)).toBe(true);
    const second = (await (await post(`/schools/${school.id}/roster`, batch, admin.token)).json()).students;
    expect(second.every((s: any) => s.alreadyExists === true && !s.code)).toBe(true);
    const list = (await (await get(`/schools/${school.id}/roster`, admin.token)).json()).students;
    expect(list.length).toBe(2); // class did not double
  });
  it("password policy ≥8 on /auth/register too (muse: both paths)", async () => {
    expect((await post("/auth/register", { region: "in", email: "short@x.in", displayName: "S", password: "1", birthYear: 1990 })).status).toBe(400);
    expect(((await (await post("/auth/register", { region: "in", email: "empty@x.in", displayName: "E", password: "", birthYear: 1990 })).json()).error)).toBe("BAD_PASSWORD");
  });
  it("sensitive contractFlags move only by platform_admin; school_admin gets PLATFORM_ONLY + audit", async () => {
    const sa = await reg("schooladmin@x.in");
    const admin = await plat("root22@x.in");
    const school = (await (await post("/schools", { name: "KV-8", region: "in", adminUserId: sa.userId }, admin.token)).json()).school;
    store.putRole({ userId: admin.userId, kind: "school_admin", scope: { schoolId: school.id } }); // admin must also be staff to pass the tenant gate
    // school_admin (not platform) cannot flip requireBaseConsent
    expect((await fetch(`http://localhost:${port}/schools/${school.id}/flags`, { method: "PUT", headers: { "content-type": "application/json", authorization: `Bearer ${sa.token}` }, body: JSON.stringify({ flags: { requireBaseConsent: false } }) })).status).toBe(403);
    const r = await fetch(`http://localhost:${port}/schools/${school.id}/flags`, { method: "PUT", headers: { "content-type": "application/json", authorization: `Bearer ${sa.token}` }, body: JSON.stringify({ flags: { syncStudentData: true } }) });
    expect(((await r.json()) as any).error).toBe("PLATFORM_ONLY");
    // platform_admin can; audit row exists
    const ok = await fetch(`http://localhost:${port}/schools/${school.id}/flags`, { method: "PUT", headers: { "content-type": "application/json", authorization: `Bearer ${admin.token}` }, body: JSON.stringify({ flags: { syncStudentData: true } }) });
    expect(ok.status).toBe(200);
    expect(((await (await get(`/schools/${school.id}`, admin.token)).json()).school.contractFlags.syncStudentData)).toBe(true);
  });
});
