import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memBookStore } from "../src/books";
import { memUnitStore } from "../src/bookpipe";
import { memTutorStore } from "../src/tutor";

const store = memStore();
const courses = memCourseStore();
const progress = memProgressStore();
const schools = memSchoolStore();
const books = memBookStore();
const units = memUnitStore();
const tutor = memTutorStore();
process.env.RATE_LIMIT_PER_MIN = "5000";
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(
    store, courses, progress,
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined,
    undefined, books, units,
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    schools, undefined, tutor,
  ).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const req = async (method: string, p: string, b?: object, t?: string) =>
  (await fetch(`http://localhost:${port}${p}`, {
    method, headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  })).json().then((body) => ({ status: 0, body }));
const statusOf = async (method: string, p: string, b?: object, t?: string) =>
  (await fetch(`http://localhost:${port}${p}`, {
    method, headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  })).status;
const reg = async (email: string) => {
  const u = (await (await fetch(`http://localhost:${port}/auth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ region: "in", email, displayName: "Adult", password: "pw-123456", birthYear: 1990 }) })).json()) as any;
  const l = (await (await fetch(`http://localhost:${port}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ region: "in", email, password: "pw-123456" }) })).json()) as any;
  return { token: l.token as string, userId: u.user.id as string };
};

const putUnit = (uid: string, bookId: string, over: Record<string, unknown>) =>
  units.putUnit({ id: `u-${Math.random().toString(36).slice(2, 8)}`, bookId, ownerUserId: uid, title: "u", summary: "s", objective: "o", prerequisites: [], related: [], level: 2, estMinutes: 5, mistakes: [], examples: [], provenance: "author", status: "approved", createdAt: Date.now(), ...over } as never);

describe("general course contexts + «объясни проще»", () => {
  it("GET /contexts whitelist; POST /courses/from-context builds a published course from the template; BAD_CONTEXT on unknown; student → NOT_TEACHER", async () => {
    const t1 = await reg("ctxteach@x.in");
    store.putRole({ userId: t1.userId, kind: "teacher", scope: {} });
    const ctxs = (await req("GET", "/contexts", undefined, t1.token)).body as any;
    expect(ctxs.contexts.map((c: { id: string }) => c.id)).toContain("sports-scores");
    const made = (await req("POST", "/courses/from-context", { contextId: "sports-scores" }, t1.token)).body as any;
    expect(made.course.status).toBe("published");
    expect(made.course.lessons.length).toBe(4);
    expect(made.course.lessons[0].packageUri).toContain("context://sports-scores/");
    expect(made.course.curriculumTags.context).toBe("sports-scores");
    expect(await statusOf("POST", "/courses/from-context", { contextId: "ramayana" }, t1.token)).toBe(400);
    const st = await reg("ctxstu@x.in"); // no teacher role → gate, not silent
    expect(await statusOf("POST", "/courses/from-context", { contextId: "sports-scores" }, st.token)).toBe(403);
    expect(await statusOf("GET", "/contexts")).toBe(401); // unauth refused
  });

  it("every course context is location-neutral and passes the banned-text scan", async () => {
    const { COURSE_CONTEXTS, checkContext } = await import("../src/contexts");
    for (const c of COURSE_CONTEXTS) expect(checkContext(c)).toBeNull();
    const all = COURSE_CONTEXTS.flatMap((c) => [c.name, c.blurb, ...c.lessons.map((l) => `${l.title} ${l.hook} ${l.skill}`)]).join(" ").toLowerCase();
    for (const related of ["india", "indian", "hinglish", "₹", "rupee", "cricket", "monsoon"]) expect(all).not.toContain(related);
    for (const bad of ["temple", "mosque", "church", "god", "deity", "election", "party", "prayer", "prasad"]) expect(all).not.toContain(bad);
  });

  it("tutor «объясни проще»: cites a unit one level lower when one exists; honest no_simpler_unit else; same grounding gate", async () => {
    const t1 = await reg("ctxteach2@x.in");
    store.putRole({ userId: t1.userId, kind: "teacher", scope: {} });
    const stu = await reg("ctxstu2@x.in");
    const bk = { id: "bk-ctx" };
    books.putBook({ id: bk.id, ownerUserId: t1.userId, title: "Math", format: "txt", rights: "mine", chapters: [], createdAt: Date.now() } as never);
    // two units on the same topic, one simpler (level 1) one harder (level 4)
    putUnit(t1.userId, bk.id, { id: "u-easy", title: "Fractions first steps", summary: "a half is one of two equal parts", level: 1 });
    putUnit(t1.userId, bk.id, { id: "u-hard", title: "Fractions of fractions", summary: "a half is one of two equal parts multiplied", level: 4 });
    // the harder unit covers "multiplied" → normal ask grounds on it…
    const normal = (await req("POST", "/tutor/ask", { bookId: bk.id, question: "what is a half of two equal parts multiplied?", }, stu.token)).body as any;
    expect(normal.entry.flagged).toBe(false);
    expect(normal.entry.answer).toContain("Fractions of fractions");
    // …and «объясни проще» cites the same topic one level lower
    const simpler = (await req("POST", "/tutor/ask", { bookId: bk.id, question: "what is a half of two equal parts multiplied?", simpler: true }, stu.token)).body as any;
    expect(simpler.entry.flagged).toBe(false);
    expect(simpler.entry.answer).toContain("Проще");
    expect(simpler.entry.answer).toContain("Fractions first steps"); // level-1 unit, not the level-4 one
    // when no lower-level unit exists → honest refusal, teacher queue, no hallucination
    units.putUnit({ id: "u-only", bookId: bk.id, ownerUserId: t1.userId, title: "Prime factorization", summary: "breaking numbers into prime factors", objective: "factors", prerequisites: [], related: [], level: 1, estMinutes: 5, mistakes: [], examples: [], provenance: "author", status: "approved", createdAt: Date.now() } as never);
    const solo = (await req("POST", "/tutor/ask", { bookId: bk.id, question: "explain prime factors", simpler: true }, stu.token)).body as any;
    expect(solo.entry.flaggedReason).toBe("no_simpler_unit");
    expect(solo.entry.answer).toBeNull();
    // grounding gate still applies to the simpler path — off-curriculum stays refused
    const off = (await req("POST", "/tutor/ask", { bookId: bk.id, question: "what is the capital of France?", simpler: true }, stu.token)).body as any;
    expect(off.entry.flagged).toBe(true);
    expect(off.entry.answer).toBeNull();
  });
});
