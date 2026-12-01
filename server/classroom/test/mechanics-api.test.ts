import { describe, expect, it } from "vitest";
import { createServer } from "node:http";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memClassServerStore } from "../src/classerver";
import { memMechanicsStore } from "../src/rpg";
import { makeApi } from "../src/api";
type S = ReturnType<typeof createServer>;
const MARKS = [
  { id: "r1", atSec: 10, kind: "rhythm" },
  { id: "k1", atSec: 20, kind: "keyword", keyword: "gravity" },
];
const pkgs = { forLesson: () => ({ manifest: { marks: MARKS } }) };
const mk = async (flags: Record<string, unknown> = {}) => {
  const store = memStore(), schools = memSchoolStore(), classServer = memClassServerStore(), mechanics = memMechanicsStore();
  schools.putSchool({ id: "s1", name: "Sc", region: "in", contractFlags: flags as never, createdAt: 1 });
  const srv = makeApi(store, memCourseStore(), memProgressStore(), pkgs as never, {}, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, schools, classServer, undefined, undefined, undefined, undefined, undefined, mechanics) as unknown as S;
  await new Promise<void>((r) => srv.listen(0, () => r()));
  const b = `http://localhost:${(srv.address() as { port: number }).port}`;
  return { srv, b, store, schools, classServer, mechanics };
};
const req = async (u: string, m: string, o: { t?: string; b?: object } = {}) => {
  const r = await fetch(u, { method: m, headers: { "content-type": "application/json", ...(o.t ? { authorization: `Bearer ${o.t}` } : {}) }, body: o.b ? JSON.stringify(o.b) : undefined } as RequestInit);
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};
const U = { region: "in", email: "m@x.io", displayName: "M", password: "secret-pw1", birthYear: 1990 };
const tok = async (b: string, email: string) => {
  await req(`${b}/auth/register`, "POST", { b: { ...U, email } });
  const l = await req(`${b}/auth/login`, "POST", { b: { region: "in", email, password: U.password } });
  return l.body.token as string;
};
// A/B arm is deterministic per (user, lesson) — pick a lid in the "mechanics"
// arm so applyInput actually records (control runs ignore inputs by design).
const mechLid = async (uid: string) => {
  const { mechanicsVariant } = await import("../src/rpg");
  return Array.from({ length: 20 }, (_, i) => `l${i + 1}`).find((x) => mechanicsVariant(uid, x) === "mechanics")!;
};
describe("S-6 DEBT: mechanics hardening", () => {
  it("tSec is required — missing → 400 TSEC_REQUIRED (late was unreachable before)", async () => {
    const { srv, b, store } = await mk();
    const t = await tok(b, U.email);
    const lid = await mechLid(store.userByEmail("in", U.email)!.id);
    const r = await req(`${b}/me/mechanics/${lid}/input`, "POST", { t, b: { markId: "r1", tapAtSec: 10.5 } });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("TSEC_REQUIRED");
    srv.close();
  });
  it("tSec can't regress below the newest completed mark — TSEC_REGRESSION", async () => {
    const { srv, b, store } = await mk();
    const t = await tok(b, U.email);
    const lid = await mechLid(store.userByEmail("in", U.email)!.id);
    await req(`${b}/me/mechanics/${lid}/input`, "POST", { t, b: { markId: "r1", tapAtSec: 10.5, tSec: 30 } });
    const r = await req(`${b}/me/mechanics/${lid}/input`, "POST", { t, b: { markId: "k1", text: "gravity", tSec: 20 } });
    expect(r.status).toBe(400); // 20 < 30 — can't rewind after a completed mark
    expect(r.body.error).toBe("TSEC_REGRESSION");
    srv.close();
  });
  it("per-request accessibility flag is ignored; persistent PUT /me/accessibility applies (late keyword then hits)", async () => {
    const { srv, b, store } = await mk();
    const t = await tok(b, U.email);
    const lid = await mechLid(store.userByEmail("in", U.email)!.id);
    const bad = await req(`${b}/me/mechanics/${lid}/input`, "POST", { t, b: { markId: "k1", text: "gravity", tSec: 40, accessibility: true } });
    expect((bad.body.run as { results: Record<string, { hit: boolean }> }).results["k1"]?.hit).toBe(false); // 20s late, ad-hoc flag ignored
    const put = await req(`${b}/me/accessibility`, "PUT", { t, b: { enabled: true } });
    expect(put.status).toBe(200);
    const ok = await req(`${b}/me/mechanics/${lid}/input`, "POST", { t, b: { markId: "r1", tapAtSec: 10.5, tSec: 40 } }); // tap in-window but declared 30s late — only the persisted flag lifts it
    expect((ok.body.run as { results: Record<string, { hit: boolean }> }).results["r1"]?.hit).toBe(true); // persisted flag lifts the deadline
    srv.close();
  });
  it("A/B off for school minors without contractFlags.abEnabled → control; enabled → deterministic variant", async () => {
    const { srv, b, store, schools } = await mk();
    const t = await tok(b, U.email);
    const uid = store.userByEmail("in", U.email)!.id;
    const lid = await mechLid(uid);
    schools.putSchoolStudent({ userId: uid, schoolId: "s1", classId: "c1", ageBand: 13, firstLoginCodeHash: null, firstLoginExpiresAt: null });
    const g = await req(`${b}/me/mechanics/${lid}`, "GET", { t });
    expect((g.body.run as { variant: string }).variant).toBe("control"); // school has no abEnabled → no experiment on a minor
    srv.close();
    const { srv: srv2, b: b2, store: s2, schools: sc2 } = await mk({ abEnabled: true });
    const t2 = await tok(b2, U.email);
    const uid2 = s2.userByEmail("in", U.email)!.id;
    const lid2 = await mechLid(uid2);
    sc2.putSchoolStudent({ userId: uid2, schoolId: "s1", classId: "c1", ageBand: 13, firstLoginCodeHash: null, firstLoginExpiresAt: null });
    const g2 = await req(`${b2}/me/mechanics/${lid2}`, "GET", { t: t2 });
    expect((g2.body.run as { variant: string }).variant).toBe("mechanics"); // flag on → deterministic arm (lid chosen in the mechanics arm)
    srv2.close();
  });
  it("POST /stats lands a mech_stats event in the sync journal", async () => {
    const { srv, b, classServer } = await mk();
    const t = await tok(b, U.email);
    const r = await req(`${b}/me/mechanics/l9/stats`, "POST", { t, b: { courseId: "c1", deviceId: "d1", stats: { marks: 2, hits: 1, accuracy: 0.5 } } });
    expect(r.status).toBe(200);
    const ev = classServer.syncEvents().find((e) => e.kind === "mech_stats");
    expect(ev).toBeTruthy();
    expect((ev as { data: unknown }).data).toEqual({ marks: 2, hits: 1, accuracy: 0.5 });
    srv.close();
  });
});
