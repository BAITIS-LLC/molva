import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { createCourse, memCourseStore, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";

let srv: Server, port: number;
const users = memStore(), courses = memCourseStore();
const req = (m: string, p: string, b?: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: m, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });
let teacher = { token: "", id: "" }, other = { token: "", id: "" }, spaceId = "";
beforeAll(async () => {
  srv = makeApi(users, courses, memProgressStore()).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
  for (const [em, slot] of [["a@b.c", "t"], ["b@b.c", "o"]] as const) {
    await req("POST", "/auth/register", { region: "us", email: em, displayName: em, password: "pw123456", birthYear: 1990 });
    const l = (await (await req("POST", "/auth/login", { region: "us", email: em, password: "pw123456" })).json()) as { token: string; user: { id: string } };
    if (slot === "t") teacher = { token: l.token, id: l.user.id }; else other = { token: l.token, id: l.user.id };
  }
  const c = createCourse(courses, teacher.id, { title: "C", region: "us" });
  publishCourse(courses, c, [{ title: "L", durationSec: 60, packageUri: "mem://x" }]);
  const s = (await (await req("POST", `/courses/${c.id}/spaces`, { kind: "code", title: "Code lab" }, teacher.token)).json()) as { space: { id: string } };
  spaceId = s.space.id;
});
afterAll(() => srv?.close());

describe("SP-2: code space config", () => {
  it("🔴 PUT spec is owner-only; GET /spaces/:id is member-only", async () => {
    expect((await req("PUT", `/spaces/${spaceId}`, { config: { spec: "report([])" } }, other.token)).status).toBe(403);
    const ok = await req("PUT", `/spaces/${spaceId}`, { config: { spec: "report([{name:'x',pass:true}])" } }, teacher.token);
    expect(ok.status).toBe(200);
    const s = (await (await req("GET", `/spaces/${spaceId}`, undefined, teacher.token)).json()) as { space: { config: { spec: string } } };
    expect(s.space.config.spec).toContain("report");
    expect((await req("GET", `/spaces/${spaceId}`, undefined, other.token)).status).toBe(403); // not enrolled
    expect((await req("GET", `/spaces/nope`, undefined, teacher.token)).status).toBe(404);
  });
});
