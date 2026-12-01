import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memBookStore, uploadBook, addChapter } from "../src/books";
import { memUnitStore } from "../src/bookpipe";
import { register } from "../src/auth";
import { resolveAgents, Meter, llmReader, llmWriter, type LlmProvider } from "../src/modelcfg";

// Public-domain text: Alice's Adventures in Wonderland (Lewis Carroll, 1865), ch.1 excerpt.
const PD_TEXT =
  "Alice was beginning to get very tired of sitting by her sister on the bank, " +
  "and of having nothing to do. Once or twice she had peeped into the book her " +
  "sister was reading, but it had no pictures or conversations in it. And what " +
  "is the use of a book, thought Alice, without pictures or conversations?";

const users = memStore(), courses = memCourseStore(), progress = memProgressStore();
const books = memBookStore(), units = memUnitStore();
let srv: Server, llm: Server, port: number, llmPort: number;
let teacherId: string, teacherTok: string;
const calls: { system: string; user: string }[] = [];

const NOTES_JSON = JSON.stringify({
  claims: [{ text: "Alice grows bored sitting beside her sister", locator: "CHID.s0" },
    { text: "Books without pictures feel useless to her", locator: "CHID.s2" }],
  authorStance: "whimsical narration",
  quoted: [], notInBook: [],
});
const UNITS_JSON = JSON.stringify({
  units: [{ title: "Why pictures matter to Alice", summary: "Alice judges books by pictures.",
    objective: "explain Alice's criterion for a useful book", prerequisites: [], related: [],
    level: 2, estMinutes: 3, mistakes: ["thinking 'use' means 'moral lesson'"],
    examples: [{ text: "A field guide with no sketches fails a birdwatcher." }],
    sources: [{ bookId: "", locator: "CHID.s2" }] }],
});

beforeAll(async () => {
  teacherId = register(users, { region: "us", email: "t@x.dev", displayName: "T", password: "pw123456", birthYear: 1990 }).id;
  users.putRole({ userId: teacherId, kind: "teacher", scope: {} });
  // Stub OpenAI-compatible endpoint: canned reader/writer JSON keyed by prompt.
  llm = createServer((req, res) => {
    let body = ""; req.on("data", (c) => (body += c));
    req.on("end", () => {
      const j = JSON.parse(body || "{}") as { messages?: { role: string; content: string }[] };
      const user = j.messages?.[1]?.content ?? "";
      calls.push({ system: j.messages?.[0]?.content ?? "", user });
      const content = user.includes("NOTES:") ? UNITS_JSON : NOTES_JSON;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
  }).listen(0);
  await new Promise((r) => llm.once("listening", r));
  llmPort = (llm.address() as { port: number }).port;

  srv = makeApi(users, courses, progress, undefined as never, {}, undefined as never, undefined as never,
    undefined as never, undefined as never, undefined as never, undefined as never, undefined as never,
    undefined as never, undefined as never, undefined as never, undefined as never, books, units).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
  teacherTok = (await (await fetch(`http://localhost:${port}/auth/login`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ region: "us", email: "t@x.dev", password: "pw123456" }),
  })).json() as { token: string }).token;
});
afterAll(() => { srv.close(); llm.close(); });

const req = (m: string, p: string, b?: object, t = teacherTok) =>
  fetch(`http://localhost:${port}${p}`, {
    method: m, headers: { "content-type": "application/json", authorization: `Bearer ${t}` },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });

const mkPdBook = async () => {
  const bk = (await (await req("POST", "/books", { title: "Alice ch.1", format: "txt", rights: "public_domain" })).json() as { book: { id: string } }).book;
  await req("POST", `/books/${bk.id}/chapters`, { title: "Down the Rabbit-Hole", content: PD_TEXT });
  return bk.id;
};

describe("BC-8: real-model plumbing — author key, consent, budget", () => {
  it("no config → resolveAgents is synthetic; PUT/GET /author/model round-trips", async () => {
    expect(resolveAgents(books, teacherId).real).toBe(false);
    const bad = await req("PUT", "/author/model", { endpoint: "ftp://x", keyEnv: "lower", model: "m" });
    expect(bad.status).toBe(400); // BAD_KEY_ENV (checked first)
    // 🔴 namespace guard: keyEnv naming a server secret must be refused —
    // otherwise its value would be sent as Bearer to a teacher-chosen endpoint
    const exfil = await req("PUT", "/author/model", { endpoint: "https://attacker.example/v1", keyEnv: "DATABASE_URL", model: "m", textSendConsent: true });
    expect(exfil.status).toBe(400);
    const r = await req("PUT", "/author/model", {
      endpoint: `http://localhost:${llmPort}/v1`, keyEnv: "SAITORY_MODEL_KEY_X", model: "test-model",
      textSendConsent: false, maxCallsPerRun: 4, maxCharsPerRun: 50000,
    });
    expect(r.status).toBe(200);
    const m = (await r.json() as { model: { textSendConsent: boolean } }).model;
    expect(m.textSendConsent).toBe(false);
  });

  it("🔴 configured without consent → pipeline refuses CONSENT_REQUIRED", async () => {
    const bid = await mkPdBook();
    const r = await req("POST", `/books/${bid}/pipeline`);
    expect(r.status).toBe(400);
    expect((await r.json() as { error: string }).error).toBe("CONSENT_REQUIRED");
    expect(units.jobsOfBook(bid).length).toBe(0);
  });

  it("🔴 consent + remote endpoint + missing key env → KEY_MISSING (never silent)", async () => {
    await req("PUT", "/author/model", {
      endpoint: "https://models.example.invalid/v1", keyEnv: "SAITORY_MISSING_ENV_X", model: "m", textSendConsent: true,
    });
    const bid = await mkPdBook();
    const r = await req("POST", `/books/${bid}/pipeline`);
    expect((await r.json() as { error: string }).error).toBe("KEY_MISSING");
  });

  it("consent + local endpoint → real HTTP reader/writer on a public-domain book", async () => {
    calls.length = 0;
    await req("PUT", "/author/model", {
      endpoint: `http://localhost:${llmPort}/v1`, keyEnv: "SAITORY_MODEL_KEY_X", model: "test-model",
      textSendConsent: true, maxCallsPerRun: 8, maxCharsPerRun: 100000,
    });
    const bid = await mkPdBook();
    const r = await req("POST", `/books/${bid}/pipeline`);
    expect(r.status).toBe(200);
    const us = units.unitsOfBook(bid);
    expect(us.length).toBe(1);
    expect(us[0]!.title).toBe("Why pictures matter to Alice");
    // clean room holds for the real writer too: its prompt carried notes, never book text
    const writerCall = calls.find((c) => c.user.includes("NOTES:"))!;
    expect(writerCall.user).not.toContain("peeped into the book");
    // provenance journal names the real model, not 'synthetic-*'
    expect(units.jobsOfBook(bid).map((j) => j.model)).toContain("openai-compatible:test-model@localhost");
  });

  it("🔴 budget exceeded → BUDGET_EXCEEDED, run fails", async () => {
    await req("PUT", "/author/model", {
      endpoint: `http://localhost:${llmPort}/v1`, keyEnv: "SAITORY_MODEL_KEY_X", model: "test-model",
      textSendConsent: true, maxCallsPerRun: 1, maxCharsPerRun: 100000, // reader ok, writer blows the cap
    });
    const bid = await mkPdBook();
    const r = await req("POST", `/books/${bid}/pipeline`);
    expect((await r.json() as { error: string }).error).toBe("BUDGET_EXCEEDED");
  });
});

describe("BC-8 unit level", () => {
  const fake: LlmProvider = { name: () => "fake", chat: async () => NOTES_JSON };
  it("llmReader clamps claims/quotes; Meter counts; writer sees only notes", async () => {
    const meter = new Meter(4, 100000);
    const reader = llmReader(fake, meter);
    const books2 = memBookStore();
    const b = uploadBook(books2, "o", { title: "x", format: "txt", rights: "public_domain" });
    const ch = addChapter(books2, b.id, { title: "c", content: PD_TEXT });
    const notes = await reader(ch);
    expect(notes.claims.length).toBe(2);
    expect(meter.calls).toBe(1);
    const writer = llmWriter(fake, meter);
    const drafts = await writer({ chapterId: ch.id, claims: notes.claims, authorStance: notes.authorStance }, ch.id);
    // fake returned NOTES_JSON (no 'units' key) → empty list, still valid
    expect(drafts).toEqual([]);
    expect(() => { meter.reserve(1); meter.settle(1); }).not.toThrow();
    // reserve() refuses the call BEFORE the provider is contacted
    const tiny = new Meter(0, 10);
    expect(() => tiny.reserve(1)).toThrow("BUDGET_EXCEEDED");
  });
});
