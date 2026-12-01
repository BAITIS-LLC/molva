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
let teacher = "", student = "", spaceId = "", courseId = "";
beforeAll(async () => {
  srv = makeApi(users, courses, memProgressStore()).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
  for (const em of ["a@b.c", "b@b.c"]) {
    await req("POST", "/auth/register", { region: "us", email: em, displayName: em, password: "pw123456", birthYear: 1990 });
    const l = (await (await req("POST", "/auth/login", { region: "us", email: em, password: "pw123456" })).json()) as { token: string; user: { id: string } };
    if (em.startsWith("a")) teacher = l.token; else student = l.token;
  }
  const c = createCourse(courses, (users as unknown as { userByEmail: (r: string, e: string) => { id: string } }).userByEmail("us", "a@b.c").id, { title: "C", region: "us" });
  courseId = c.id;
  publishCourse(courses, c, [{ title: "L", durationSec: 60, packageUri: "mem://x" }]);
  const s = (await (await req("POST", `/courses/${courseId}/spaces`, { kind: "ai", title: "Prompts" }, teacher)).json()) as { space: { id: string } };
  spaceId = s.space.id;
  await req("POST", `/courses/${courseId}/enroll`, { courseId }, student);
});
afterAll(() => srv?.close());

describe("SP-4: AI space consent + class budget", () => {
  it("🔴 call without ai_usage consent → 403; budget exhausts → 429; teacher sees spend only", async () => {
    expect((await req("POST", `/spaces/${spaceId}/ai/call`, { prompt: "hi" }, student)).status).toBe(403);
    // adult self-consent; budget=2 so the class pool drains fast
    await req("PUT", `/spaces/${spaceId}`, { config: { aiBudgetAcu: 2 } }, teacher);
    expect((await req("POST", `/spaces/${spaceId}/ai/consent`, undefined, student)).status).toBe(200);
    const ok = await req("POST", `/spaces/${spaceId}/ai/call`, { prompt: "hello world" }, student);
    expect(ok.status).toBe(200);
    expect((await ok.json() as { budgetLeft: number }).budgetLeft).toBe(1);
    await req("POST", `/spaces/${spaceId}/ai/consent`, undefined, teacher);
    const c2 = await req("POST", `/spaces/${spaceId}/ai/call`, { prompt: "t" }, teacher);
    expect(c2.status).toBe(200); // shared class pool: student+teacher both count
    expect((await req("POST", `/spaces/${spaceId}/ai/call`, { prompt: "x" }, student)).status).toBe(429);
    // teacher reads aggregate only — no prompts in the payload
    const u = (await (await req("GET", `/courses/${courseId}/ai-usage`, undefined, teacher)).json()) as { calls: number; acuSpent: number };
    expect(u.calls).toBe(2); expect(u.acuSpent).toBe(2);
    expect((await req("GET", `/courses/${courseId}/ai-usage`, undefined, student)).status).toBe(403);
    // wrong kind rejected
    const cs = (await (await req("POST", `/courses/${courseId}/spaces`, { kind: "code", title: "C" }, teacher)).json()) as { space: { id: string } };
    expect((await req("POST", `/spaces/${cs.space.id}/ai/call`, { prompt: "x" }, student)).status).toBe(400);
  });
});
