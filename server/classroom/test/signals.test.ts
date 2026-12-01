import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, createCourse, publishCourse, enroll } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memTrackedStore, trackObject } from "../src/tracked";
import { memSignalStore, ingestSignals, runRadarSweep, dedupKeyOf } from "../src/signals";
import { register } from "../src/auth";

const users = memStore(), courses = memCourseStore(), progress = memProgressStore(),
  tracked = memTrackedStore(), signals = memSignalStore();
let srv: Server, port: number;
let teacherId: string, studentId: string, courseId: string, objId: string;
beforeAll(async () => {
  const mk = (e: string) => register(users, { region: "us", email: e, displayName: e, password: "pw123456", birthYear: 1990 });
  teacherId = mk("t@x.dev").id; studentId = mk("s@x.dev").id;
  const c = publishCourse(courses, createCourse(courses, teacherId, { title: "UE", region: "us" }),
    [{ title: "L", durationSec: 1, packageUri: "mem://a" }]);
  courseId = c.id;
  enroll(courses, studentId, c.id, "us");
  srv = makeApi(users, courses, progress, undefined as never, {}, undefined as never, undefined as never,
    undefined as never, undefined as never, undefined as never, undefined as never, undefined as never, tracked, signals).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const req = (m: string, p: string, b?: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: m, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });
const tok = async (e: string) => (await (await req("POST", "/auth/login", { region: "us", email: e, password: "pw123456" })).json()).token as string;

describe("UP-2: signals + sweep", () => {
  it("sweep: fetcher runs per enabled object×source; uncited dropped; dedup collapses", async () => {
    const o = trackObject(tracked, courseId, {
      kind: "tool", name: "Unreal Engine",
      sources: [{ kind: "release_notes", url: "https://dev.epicgames.com/x", cadenceDays: 30, trust: "primary" }],
    });
    objId = o.id;
    const disabled = trackObject(tracked, courseId, { kind: "service", name: "OffSvc", sources: [{ kind: "vendor_blog", url: "https://x.dev", cadenceDays: 1, trust: "primary" }] });
    disabled.enabled = false; tracked.put(disabled);
    let calls = 0;
    const fetcher = async () => {
      calls++;
      return [
        { type: "new_version" as const, summary: "UE 5.6 released", confidence: "high" as const,
          evidence: [{ url: "https://dev.epicgames.com/x", fetchedAt: 1 }] },
        { type: "shutdown" as const, summary: "no citation — must be dropped", confidence: "low" as const,
          evidence: [{ url: "javascript:alert(1)", fetchedAt: 1 }] },
        { type: "new_version" as const, summary: "UE 5.6 RELEASED", confidence: "high" as const, // same dedupKey (lowercased)
          evidence: [{ url: "https://dev.epicgames.com/x2", fetchedAt: 2 }] },
      ];
    };
    const out = await runRadarSweep(tracked, signals, courseId, fetcher);
    expect(calls).toBe(1); // only the enabled object's single source
    expect(out.emitted).toBe(3);
    expect(out.kept).toHaveLength(2); // uncited dropped; dupes share dedupKey
    expect(signals.signalsOf(courseId)).toHaveLength(1); // the two UE-5.6 rows collapse into one
    const s = signals.signalsOf(courseId)[0]!;
    expect(s.dedupKey).toBe(dedupKeyOf(objId, "new_version", "UE 5.6 released"));
    expect(s.evidence[0]!.url).toContain("x2"); // latest evidence wins
  });

  it("API: owner sweeps via route, enrolled reads, others denied", async () => {
    const [t, s] = await Promise.all(["t@x.dev", "s@x.dev"].map(tok));
    expect((await req("POST", `/courses/${courseId}/radar/sweep`, {}, t)).status).toBe(200);
    expect((await req("POST", `/courses/${courseId}/radar/sweep`, {}, s)).status).toBe(403);
    expect((await req("GET", `/courses/${courseId}/signals`, undefined, s)).status).toBe(200);
    expect((await req("GET", `/courses/${courseId}/signals`)).status).toBe(401);
  });

  it("ingestSignals drops empty summary / empty evidence", () => {
    const kept = ingestSignals(signals, courseId, [
      { objectId: objId, type: "trend", summary: "  ", confidence: "low", evidence: [{ url: "https://x.dev", fetchedAt: 1 }] },
      { objectId: objId, type: "trend", summary: "x", confidence: "low", evidence: [] },
    ]);
    expect(kept).toHaveLength(0);
  });
});
