import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { ofUser } from "../src/gamify";
import { useDayFor } from "../src/usepolicy";
import { memTrainingCampStore } from "../src/training-camp";
import { memMistakeStore } from "../src/mistakes";
import { makeStores, apiFor } from "../src/boot";
import { serverIdentity } from "../src/classerver";
import { register, issueSession } from "../src/auth";
import { webRouter } from "../src/web";

describe("per-learner index over shared arrays", () => {
  it("returns only that learner's rows, follows appends, rebuilds if the array shrinks, returns a copy", () => {
    const arr: { userId: string; n: number }[] = [{ userId: "a", n: 1 }, { userId: "b", n: 2 }];
    expect(ofUser(arr, "a").map((x) => x.n)).toEqual([1]);
    arr.push({ userId: "a", n: 3 });
    expect(ofUser(arr, "a").map((x) => x.n)).toEqual([1, 3]);
    ofUser(arr, "a").length = 0; // a caller cannot damage the index
    expect(ofUser(arr, "a")).toHaveLength(2);
    arr.splice(0, 1);
    expect(ofUser(arr, "a").map((x) => x.n)).toEqual([3]);
    expect(ofUser(arr, "nobody")).toEqual([]);
  });
  it("mistakes are listed per learner", () => {
    const m = memMistakeStore();
    m.recordMistake({ userId: "a", courseId: "c", prompt: "p1", options: ["x", "y"], chosenIndex: 1, correctIndex: 0, source: "quiz" } as any);
    m.recordMistake({ userId: "b", courseId: "c", prompt: "p1", options: ["x", "y"], chosenIndex: 1, correctIndex: 0, source: "quiz" } as any);
    expect(m.listForUser("a").open).toHaveLength(1);
    expect(m.listForUser("a").open[0]!.userId).toBe("a");
  });
  it("the school day is the same with a cached formatter", () => {
    const t = Date.parse("2026-11-08T20:00:00Z");
    expect(useDayFor("in", t)).toBe("2026-11-09"); // IST is UTC+5:30
    expect(useDayFor("in", t)).toBe("2026-11-09");
    expect(useDayFor(undefined, t)).toBe("2026-11-08");
  });
  it("a learner with no Camp sessions does not see other learners' sessions", () => {
    const camp = memTrainingCampStore();
    camp.completeDrill({ studentId: "someone", courseId: "course-math-5", mode: "target_dummy", mechanicType: "matching", scorePct: 90, avgResponseSec: 2, comboMax: 3, questionsAnswered: 5 });
    const ov = camp.getOverview("new-learner", "course-math-5");
    expect(ov.sessions.every((s) => s.studentId === "new-learner")).toBe(true);
    expect(ov.sessions).toHaveLength(0);
  });
});

describe("bytes on the wire", () => {
  const stores = makeStores();
  let server: Server, base = "", tok = "";
  beforeAll(async () => {
    const st = register(stores.store, { region: "in", email: "perf@example.com", displayName: "P", password: "pw-123456", birthYear: 2000 });
    stores.store.putRole({ userId: st.id, kind: "teacher", scope: {} });
    tok = issueSession(stores.store, st, "in", stores.schools).token;
    server = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
    await new Promise<void>((r) => server.once("listening", () => r()));
    const a = server.address();
    base = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
  });
  afterAll(async () => { await new Promise<void>((r) => server.close(() => r())); });

  it("gzips large JSON when the client accepts it, not small JSON, not without Accept-Encoding", async () => {
    const big = await fetch(`${base}/training-camp/overview`, { headers: { authorization: `Bearer ${tok}`, "accept-encoding": "gzip" } });
    expect(big.headers.get("content-encoding")).toBe("gzip");
    expect(Array.isArray((await big.json() as any).drills)).toBe(true); // fetch decodes it
    const small = await fetch(`${base}/gamify`, { headers: { authorization: `Bearer ${tok}`, "accept-encoding": "gzip" } });
    expect(small.headers.get("content-encoding")).toBeNull();
    const plain = await fetch(`${base}/training-camp/overview`, { headers: { authorization: `Bearer ${tok}`, "accept-encoding": "identity" } });
    expect(plain.headers.get("content-encoding")).toBeNull();
  });

  it("the app shell gets just the theme, cacheable", async () => {
    const r = await fetch(`${base}/world-forge/theme`);
    expect(r.headers.get("cache-control")).toContain("max-age");
    const body = await r.text();
    expect(JSON.parse(body).activeTheme.id).toBeTruthy();
    const full = await (await fetch(`${base}/world-forge/overview`, { headers: { authorization: `Bearer ${tok}`, "accept-encoding": "identity" } })).text();
    expect(body.length * 4).toBeLessThan(full.length);
  });

  it("one-port mode serves text assets gzipped", async () => {
    const dir = mkdtempSync(join(tmpdir(), "web-"));
    mkdirSync(join(dir, "assets"));
    const js = "console.log('hello');\n".repeat(500);
    writeFileSync(join(dir, "assets", "app-abc123.js"), js);
    writeFileSync(join(dir, "index.html"), "<!doctype html><title>x</title>");
    const web = createServer(webRouter((_q, s) => { s.end("api"); }, dir, null)).listen(0, "127.0.0.1");
    await new Promise<void>((r) => web.once("listening", () => r()));
    const a = web.address(); const wb = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
    const raw = await new Promise<{ enc: string | undefined; body: Buffer; cache: string | undefined }>((resolve) => {
      import("node:http").then(({ get }) => get(`${wb}/assets/app-abc123.js`, { headers: { "accept-encoding": "gzip" } }, (res) => {
        const chunks: Buffer[] = []; res.on("data", (c) => chunks.push(c)); res.on("end", () => resolve({ enc: res.headers["content-encoding"], body: Buffer.concat(chunks), cache: res.headers["cache-control"] }));
      }));
    });
    expect(raw.enc).toBe("gzip");
    expect(raw.cache).toContain("immutable");
    expect(raw.body.length * 10).toBeLessThan(js.length);
    expect(gunzipSync(raw.body).toString()).toBe(js);
    await new Promise<void>((r) => web.close(() => r()));
  });
});
