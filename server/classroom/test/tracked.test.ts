import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, createCourse, publishCourse, enroll } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memTrackedStore, extractRadar, trackObject } from "../src/tracked";
import { register } from "../src/auth";

const users = memStore(), courses = memCourseStore(), progress = memProgressStore(), tracked = memTrackedStore();
let srv: Server, port: number;
let teacherId: string, studentId: string, strangerId: string, courseId: string;
beforeAll(async () => {
  const mk = (email: string) => register(users, { region: "us", email, displayName: email, password: "pw123456", birthYear: 1990 });
  teacherId = mk("t@x.dev").id; users.putRole({ userId: teacherId, kind: "teacher", scope: {} });
  studentId = mk("s@x.dev").id; strangerId = mk("z@x.dev").id;
  const c = publishCourse(courses, createCourse(courses, teacherId, {
    title: "Unreal Engine basics", region: "us",
    description: "Build a game in Unreal Engine, publish on Fab",
  }), [
    { title: "Unreal Engine install", durationSec: 60, packageUri: "mem://a" },
    { title: "MetaHuman quick start", durationSec: 60, packageUri: "mem://a" },
  ]);
  courseId = c.id;
  enroll(courses, studentId, c.id, "us");
  srv = makeApi(users, courses, progress, undefined as never, {}, undefined as never, undefined as never,
    undefined as never, undefined as never, undefined as never, undefined as never, undefined as never, tracked).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const req = (m: string, p: string, b?: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: m,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });
const tok = async (email: string) => (await (await req("POST", "/auth/login", { region: "us", email, password: "pw123456" })).json()).token as string;

describe("UP-1: course radar", () => {
  it("extractRadar finds UE-stack objects from titles/description, idempotent on re-run", async () => {
    const c = courses.courseById(courseId)!;
    const found = extractRadar(tracked, c);
    const names = found.map((o) => o.name);
    expect(names).toContain("Unreal Engine");
    expect(names).toContain("MetaHuman");
    expect(names).toContain("Fab");
    const ue = found.find((o) => o.name === "Unreal Engine")!;
    expect(ue.sources.every((s) => ["release_notes", "registry", "vendor_blog", "shutdown_notice", "arxiv"].includes(s.kind))).toBe(true);
    // re-run = no duplicates (dedup by courseId+name)
    const again = extractRadar(tracked, c);
    expect(again).toHaveLength(found.length);
    expect(tracked.objectsOf(courseId).length).toBe(new Set(tracked.objectsOf(courseId).map((o) => o.name)).size);
  });

  it("manual add: whitelist filters sources, dedupes by name; PATCH toggles enabled (owner only)", async () => {
    const [t, s, z] = await Promise.all(["t@x.dev", "s@x.dev", "z@x.dev"].map(tok));
    const url = `/courses/${courseId}/tracked`;
    // manual add with mixed sources — non-whitelist dropped
    const r = await req("POST", url, {
      kind: "service", name: "Quixel Megascans",
      sources: [
        { kind: "vendor_blog", url: "https://quixel.com/blog" },
        { kind: "reddit_thread", url: "https://reddit.com/r/x" }, // not whitelisted → dropped
        { kind: "vendor_blog", url: "ftp://bad" },               // not http(s) → dropped
      ],
    }, t);
    expect(r.status).toBe(201);
    const obj = (await r.json()).tracked;
    expect(obj.sources).toHaveLength(1);
    // dedup: same name again → same object, not a dup row
    const r2 = await req("POST", url, { kind: "service", name: "quixel megascans" }, t);
    expect((await r2.json()).tracked.id).toBe(obj.id);
    // toggle off
    const off = await req("PATCH", `/tracked/${obj.id}`, { enabled: false }, t);
    expect((await off.json()).tracked.enabled).toBe(false);
    // negatives: student can't add/toggle; stranger can't even read
    expect((await req("POST", url, { kind: "tool", name: "X" }, s)).status).toBe(403);
    expect((await req("PATCH", `/tracked/${obj.id}`, { enabled: true }, s)).status).toBe(403);
    expect((await req("GET", url, undefined, z)).status).toBe(403);
    expect((await req("GET", url, undefined, s)).status).toBe(200); // enrolled reads
    expect((await req("GET", url)).status).toBe(401);
    expect((await req("POST", url, { kind: "banana", name: "Y" }, t)).status).toBe(400);
    expect((await req("POST", url, { kind: "tool", name: " " }, t)).status).toBe(400);
  });

  it("trackObject throws BAD_NAME on empty name", () => {
    expect(() => trackObject(tracked, courseId, { kind: "tool", name: "  " })).toThrowError("BAD_NAME");
  });
});
