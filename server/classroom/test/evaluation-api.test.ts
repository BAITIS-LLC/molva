import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, enroll } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memBookStore, uploadBook, addChapter } from "../src/books";
import { memUnitStore, runChapter } from "../src/bookpipe";
import { memAssemblyStore, assembleCourse } from "../src/bookcourse";
import { memProjectStore } from "../src/projects";
import { register } from "../src/auth";

const TEXT = "Lighting sets the mood. Volumetric fog scatters light. Lumen computes bounce. " +
  "Artists tune exposure per shot. Post-process volumes clamp ranges. Shadows sell depth.";

const users = memStore(), courses = memCourseStore(), progress = memProgressStore(),
  books = memBookStore(), units = memUnitStore(), assemblies = memAssemblyStore(),
  projects = memProjectStore();
let srv: Server, port: number, teacherId = "", strangerId = "";

beforeAll(async () => {
  teacherId = register(users, { region: "us", email: "t@x.dev", displayName: "T", password: "pw123456", birthYear: 1990 }).id;
  strangerId = register(users, { region: "us", email: "s@x.dev", displayName: "S", password: "pw123456", birthYear: 1990 }).id;
  srv = makeApi(users, courses, progress, undefined as never, {}, undefined as never, projects,
    undefined as never, undefined as never, undefined as never, undefined as never, undefined as never,
    undefined as never, undefined as never, undefined as never, undefined as never, books, units,
    undefined as never, assemblies).listen(0);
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

const mkAssembly = async () => {
  const b = uploadBook(books, teacherId, { title: "UE", format: "txt", rights: "mine" });
  const ch = addChapter(books, b.id, { title: "C1", content: TEXT });
  await runChapter(books, units, b.id, ch.id);
  return assembleCourse(books, units, assemblies, b.id);
};

describe("V-1 API: /courses/:id/evaluation + /metrics + publish gates", () => {
  it("evaluation: owner sees gates+blocks; stranger 403; unauth 401", async () => {
    const a = await mkAssembly();
    const [t, s] = await Promise.all(["t@x.dev", "s@x.dev"].map(tok));
    const r = await req("GET", `/courses/${a.id}/evaluation`, undefined, t);
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.allGatesPass).toBe(true);
    expect(j.gates.length).toBe(10);
    expect(j.blocks.length).toBe(7);
    expect(j.score).toBeGreaterThan(0);
    expect((await req("GET", `/courses/${a.id}/evaluation`, undefined, s)).status).toBe(403);
    expect((await req("GET", `/courses/${a.id}/evaluation`)).status).toBe(401);
  });

  it("sabotaged assembly → POST /publish returns 422 EVAL_GATES with explanations", async () => {
    const a = await mkAssembly();
    const t = await tok("t@x.dev");
    for (const u of units.unitsOfBook(a.bookId)) { u.status = "approved"; units.updateUnit(u); }
    a.lessons[0]!.script = a.lessons[0]!.script.slice(0, -1); // drop the next-step closing row
    assemblies.putAssembly(a);
    const r = await req("POST", `/assemblies/${a.id}/publish`, {}, t);
    expect(r.status).toBe(422);
    const j = await r.json();
    expect(j.error).toBe("EVAL_GATES");
    expect(j.gates.map((g: { id: string }) => g.id)).toContain("next_step_at_end");
    expect(j.gates[0].detail.length).toBeGreaterThan(0); // explanation, not a bare id
  });

  it("metrics: published course shows enrolled/completion/portfolio numbers; stranger 403", async () => {
    const a = await mkAssembly();
    const t = await tok("t@x.dev"), s = await tok("s@x.dev");
    for (const u of units.unitsOfBook(a.bookId)) { u.status = "approved"; units.updateUnit(u); }
    const pub = await req("POST", `/assemblies/${a.id}/publish`, {}, t);
    expect(pub.status).toBe(200);
    const { courseId } = await pub.json();
    const r = await req("GET", `/courses/${courseId}/metrics`, undefined, t);
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.metrics.enrolled).toBe(0); // no enrollments yet — nulls where undefined
    expect(j.metrics.completionRate).toBeNull();
    expect((await req("GET", `/courses/${courseId}/metrics`, undefined, s)).status).toBe(403);
    // student enrolls → enrolled=1
    enroll(courses, strangerId, courseId, "us");
    const r2 = await req("GET", `/courses/${courseId}/metrics`, undefined, t);
    expect((await r2.json()).metrics.enrolled).toBe(1);
  });
});
