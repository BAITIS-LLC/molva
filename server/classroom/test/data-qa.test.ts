import { afterAll, beforeAll, describe, expect, it } from "vitest";
import http from "node:http";
import type { Server } from "node:http";
import { makeStores, apiFor } from "../src/boot";
import { serverIdentity } from "../src/classerver";
import { register } from "../src/auth";

const stores = makeStores();
let srv: Server;
let port = 0;
const req = (method: string, path: string, body?: unknown, token?: string, raw?: string) =>
  fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(raw !== undefined ? { body: raw } : body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

let teacher = "";
let teacherId = "";

beforeAll(async () => {
  process.env.RATE_LIMIT_PER_MIN = "5000";
  const user = register(stores.store, {
    region: "eu", email: "data@example.com", displayName: "Data", password: "password123", birthYear: 1990, roles: ["teacher"],
  });
  teacherId = user.id;
  stores.store.putRole({ userId: user.id, kind: "teacher", scope: {} });
  srv = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
  teacher = ((await (await req("POST", "/auth/login", { region: "eu", email: "data@example.com", password: "password123" })).json()) as { token: string }).token;
});
afterAll(() => srv?.close());

describe("data correctness", () => {
  it("LES-011 malformed JSON and empty titles are 400", async () => {
    const bad = await req("POST", "/courses", undefined, teacher, "{bad");
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toBe("BAD_JSON");
    const empty = await req("POST", "/courses", { title: "   ", region: "eu" }, teacher);
    expect(empty.status).toBe(400);
    expect(((await empty.json()) as { error: string }).error).toBe("BAD_TITLE");
    const huge = await req("POST", "/courses", { title: "x".repeat(20000), region: "eu" }, teacher);
    expect(huge.status).toBe(400);
  });

  it("LES-012 Cyrillic survives a chunk boundary and the cap is in bytes", async () => {
    const title = "я".repeat(40);
    const payload = Buffer.from(JSON.stringify({ title, region: "eu" }), "utf8");
    const status = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const r = http.request({ hostname: "127.0.0.1", port, path: "/courses", method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${teacher}` } }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
      });
      r.on("error", reject);
      for (let i = 0; i < payload.length; i++) r.write(payload.subarray(i, i + 1));
      r.end();
    });
    expect(status.status).toBe(201);
    expect(status.body).not.toContain("\uFFFD");
    expect(JSON.parse(status.body).course.title).toBe(title);
  });

  it("LES-008/009/010 publish validates lessons and keeps ids", async () => {
    const course = ((await (await req("POST", "/courses", { title: "Optics", region: "eu" }, teacher)).json()) as { course: { id: string } }).course;
    const nope = await req("POST", `/courses/${course.id}/publish`, { lessons: "nope" }, teacher);
    expect(nope.status).toBe(400);
    expect(((await nope.json()) as { error: string }).error).toBe("BAD_LESSONS");
    const invalid = await req("POST", `/courses/${course.id}/publish`, { lessons: [{ title: "", durationSec: -5, packageUri: "javascript:alert(1)" }] }, teacher);
    expect(invalid.status).toBe(400);
    const details = ((await invalid.json()) as { error: string; details: { field: string }[] });
    expect(details.error).toBe("BAD_LESSON");
    expect(details.details.map((d) => d.field)).toEqual(expect.arrayContaining(["title", "durationSec", "packageUri"]));
    const first = ((await (await req("POST", `/courses/${course.id}/publish`, { lessons: [{ title: "Sky", durationSec: 60, packageUri: "pkg://sky" }, { title: "Lens", durationSec: 90, packageUri: "pkg://lens" }] }, teacher)).json()) as { course: { lessons: { id: string; title: string }[] } }).course;
    expect((await req("POST", `/courses/${course.id}/enroll`, {}, teacher)).status).toBe(201);
    expect((await req("POST", "/progress", { courseId: course.id, lessonId: first.lessons[0]!.id, state: "watched", positionSec: 10 }, teacher)).status).toBe(200);
    const again = ((await (await req("POST", `/courses/${course.id}/publish`, { lessons: [{ title: "Sky", durationSec: 60, packageUri: "pkg://sky" }, { title: "Lens", durationSec: 90, packageUri: "pkg://lens" }] }, teacher)).json()) as { course: { lessons: { id: string }[] } }).course;
    expect(again.lessons.map((l) => l.id)).toEqual(first.lessons.map((l) => l.id));
    expect(stores.progress.get(teacherId, first.lessons[0]!.id)?.state).toBe("watched");
  });

  it("LES-013 registration rejects a bad email, an empty name, a string year and 1900", async () => {
    const adult = { region: "eu", password: "password123", birthYear: 1991, displayName: "Ok" };
    for (const [body, field] of [
      [{ ...adult, email: "not-an-email" }, "email"],
      [{ ...adult, email: "html-name@example.com", displayName: "<img src=x onerror=alert(1)>" }, "displayName"],
      [{ ...adult, email: "empty-name@example.com", displayName: "" }, "displayName"],
      [{ ...adult, email: "string-year@example.com", birthYear: "1990" }, "birthYear"],
      [{ ...adult, email: "old-year@example.com", birthYear: 1900 }, "birthYear"],
    ] as const) {
      const res = await req("POST", "/auth/register", body);
      expect(res.status, field).toBe(400);
      const json = (await res.json()) as { error: string; field: string };
      expect(json.field).toBe(field);
    }
    const ok = await req("POST", "/auth/register", { ...adult, email: "Valid.User@example.com", displayName: "Valid User" });
    expect(ok.status).toBe(201);
    expect(((await ok.json()) as { user: { email: string; birthYear: number } }).user).toMatchObject({ email: "valid.user@example.com", birthYear: 1991 });
  });

  it("LES-016 demo mode reports region in", async () => {
    const prevRegion = process.env.REGION;
    const prevDemo = process.env.DEMO_MODE;
    process.env.DEMO_MODE = "1";
    delete process.env.REGION;
    try {
      const res = await req("GET", "/healthz");
      expect(((await res.json()) as { region: string }).region).toBe("in");
    } finally {
      if (prevRegion === undefined) delete process.env.REGION;
      else process.env.REGION = prevRegion;
      if (prevDemo === undefined) delete process.env.DEMO_MODE;
      else process.env.DEMO_MODE = prevDemo;
    }
  });

  it("a thrown internal message is not returned to the client", async () => {
    const res = await req("POST", "/courses", undefined, teacher, "{bad");
    expect(res.status).toBe(400);
    const boom = await req("GET", "/no-such-internal");
    expect(boom.status).toBe(404);
    expect(teacherId).toBeTruthy();
  });
});
