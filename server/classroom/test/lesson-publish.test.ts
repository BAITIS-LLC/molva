import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import type { Server } from "node:http";
import { apiFor, makeStores } from "../src/boot";
import { issueSession, register } from "../src/auth";
import { serverIdentity } from "../src/classerver";
import { cleanCaptions, cleanScreens, signPackage } from "../src/teacher";
import { hydrate, type Q } from "../src/pg";

/** What Studio sends: a lesson appended to a course, and a signed package that carries everything derived from the script. */
describe("publishing a lesson from Studio (HTTP)", () => {
  let srv: Server, baseUrl = "";
  const stores = makeStores();
  const tok: Record<string, string> = {};
  const call = async (who: string, method: string, path: string, body?: unknown) => {
    const r = await fetch(`${baseUrl}${path}`, { method, headers: { "content-type": "application/json", authorization: `Bearer ${tok[who]}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, body: (await r.json()) as any };
  };
  const keys = generateKeyPairSync("ed25519");
  const pem = keys.publicKey.export({ type: "spki", format: "pem" }).toString();
  const priv = keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const manifest = {
    title: "Three-point lighting", lang: "en", objective: "Light a character", durationSec: 400,
    chapters: [{ title: "Hook", atSec: 0 }, { title: "Concept", atSec: 50 }],
    captions: [{ startSec: 4, endSec: 8, text: "second" }, { startSec: 0, endSec: 4, text: "first" }, { startSec: 9, endSec: 9, text: "zero length" }, { startSec: 1, endSec: 2, text: " " }],
    screens: [{ atSec: 50, kind: "infographic", text: "The three lights" }, { atSec: 0, kind: "text", text: "Flat or shaped?" }, { atSec: 60, kind: "laser", text: "unknown kind" }, { atSec: -1, kind: "text", text: "before the start" }],
    quiz: { passScore: 1, questions: [{ id: "q1", prompt: "Which light separates?", options: ["Key", "Rim"], correct: 1 }] },
  };

  beforeAll(async () => {
    for (const name of ["teacher", "other", "learner"]) {
      const u = register(stores.store, { region: "in", email: `${name}@example.com`, displayName: name, password: "pw-123456", birthYear: 1990 });
      tok[name] = issueSession(stores.store, u, "in", stores.schools).token;
      if (name !== "learner") stores.store.putRole({ userId: u.id, kind: "teacher", scope: {} });
    }
    const api = apiFor(stores, {}, serverIdentity());
    srv = await new Promise<Server>((resolve) => { const s = api.listen(0, "127.0.0.1", () => resolve(s)); });
    const addr = srv.address();
    baseUrl = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
  });
  afterAll(async () => { await new Promise<void>((resolve) => srv.close(() => resolve())); });

  it("the author's key registers once; registering it again is not an error, for its owner only", async () => {
    const first = await call("teacher", "POST", "/me/signing-keys", { publicKey: pem, label: "Studio" });
    expect(first.status).toBe(201);
    const again = await call("teacher", "POST", "/me/signing-keys", { publicKey: pem });
    expect(again.status).toBe(200);
    expect(again.body.keyId).toBe(first.body.keyId);
    expect((await call("other", "POST", "/me/signing-keys", { publicKey: pem })).status).toBe(409);
    expect((await call("teacher", "GET", "/me/signing-keys")).body.keys).toHaveLength(1);
  });

  it("a lesson is appended to a course without touching the lessons already there", async () => {
    const course = (await call("teacher", "POST", "/courses", { title: "Lighting" })).body.course;
    const pub = await call("teacher", "POST", `/courses/${course.id}/publish`, { lessons: [{ title: "One", durationSec: 300, packageUri: "pkg://one", summary: "first" }, { title: "Two", durationSec: 310, packageUri: "pkg://two" }] });
    const before = pub.body.course.lessons;
    const added = await call("teacher", "POST", `/courses/${course.id}/lessons`, { title: "Three-point lighting", durationSec: 400, packageUri: "pkg://studio/three-point-lighting", summary: "Light a character" });
    expect(added.status).toBe(201);
    expect(added.body.lesson).toMatchObject({ ordinal: 3, title: "Three-point lighting", durationSec: 400, summary: "Light a character" });
    expect(added.body.course.lessons.slice(0, 2)).toEqual(before);
    expect(added.body.course.status).toBe("published");

    expect((await call("other", "POST", `/courses/${course.id}/lessons`, { title: "x", durationSec: 60, packageUri: "pkg://x" })).status).toBe(403);
    expect((await call("teacher", "POST", `/courses/${course.id}/lessons`, { title: " ", durationSec: 60, packageUri: "pkg://x" })).body.error).toBe("BAD_TITLE");
    expect((await call("teacher", "POST", `/courses/${course.id}/lessons`, { title: "x", durationSec: 0, packageUri: "pkg://x" })).body.error).toBe("BAD_DURATION");
    expect((await call("teacher", "POST", `/courses/${course.id}/lessons`, { title: "x", durationSec: 60, packageUri: "javascript:alert(1)" })).body.error).toBe("BAD_PACKAGE_URI");
    // a draft course is published by its first lesson from Studio
    const draft = (await call("teacher", "POST", "/courses", { title: "Empty" })).body.course;
    expect((await call("teacher", "POST", `/courses/${draft.id}/lessons`, { title: "First", durationSec: 60, packageUri: "pkg://f" })).body.course.status).toBe("published");
  });

  it("the signed package carries chapters, captions, slides and quiz to the player; nothing rewrites it afterwards", async () => {
    const course = (await call("teacher", "POST", "/courses", { title: "Lighting 2" })).body.course;
    const lesson = (await call("teacher", "POST", `/courses/${course.id}/lessons`, { title: "Three-point lighting", durationSec: 400, packageUri: "pkg://studio/tpl" })).body.lesson;
    const pkg = { packageUri: "pkg://studio/tpl", manifest };
    const signed = signPackage(pkg, priv, pem);
    // a changed manifest with the old signature is refused
    expect((await call("teacher", "POST", `/courses/${course.id}/packages`, { lessonId: lesson.id, ...pkg, manifest: { ...manifest, title: "tampered" }, ...signed })).body.error).toBe("BAD_SIGNATURE");
    const up = await call("teacher", "POST", `/courses/${course.id}/packages`, { lessonId: lesson.id, ...pkg, ...signed });
    expect(up.status).toBe(201);
    expect(up.body.package.manifest).toEqual(manifest);

    await call("learner", "POST", `/courses/${course.id}/enroll`, {});
    const play = (await call("learner", "GET", `/courses/${course.id}/lessons/${lesson.id}/play`)).body;
    expect(play.manifest).toMatchObject({ durationSec: 400, chapters: manifest.chapters, quiz: { questionCount: 1 } });
    expect(play.captions).toEqual([{ startSec: 0, endSec: 4, text: "first" }, { startSec: 4, endSec: 8, text: "second" }]);
    expect(play.screens).toEqual([{ atSec: 0, kind: "text", text: "Flat or shaped?" }, { atSec: 50, kind: "infographic", text: "The three lights" }, { atSec: 60, kind: "text", text: "unknown kind" }]);
    // the key never reaches the learner
    expect(JSON.stringify(play.quiz)).not.toMatch(/"correct"/);

    // the script was edited and re-published: the runtime follows it
    const upd = await call("teacher", "PUT", `/courses/${course.id}/lessons/${lesson.id}`, { title: "Three-point lighting (v2)", durationSec: 432 });
    expect(upd.body.lesson).toMatchObject({ title: "Three-point lighting (v2)", durationSec: 432 });
    expect((await call("teacher", "PUT", `/courses/${course.id}/lessons/${lesson.id}`, { durationSec: -5 })).body.error).toBe("BAD_DURATION");
    expect((await call("learner", "GET", `/courses/${course.id}/lessons/${lesson.id}/play`)).body.manifest.durationSec).toBe(432);
  });
});

describe("captions and slides from a client", () => {
  it("only well-formed rows survive, in time order", () => {
    expect(cleanCaptions("nope")).toEqual([]);
    expect(cleanCaptions([{ startSec: 2, endSec: 3, text: "b" }, null, { startSec: 0, endSec: 1, text: "a" }, { startSec: 5, endSec: 4, text: "backwards" }])).toEqual([{ startSec: 0, endSec: 1, text: "a" }, { startSec: 2, endSec: 3, text: "b" }]);
    expect(cleanCaptions([{ startSec: 0, endSec: 1, text: "x".repeat(900) }])[0]!.text).toHaveLength(400);
    expect(cleanScreens([{ atSec: "3", kind: "demo", text: " clip " }, { atSec: NaN, text: "x" }, { atSec: 1, text: "" }])).toEqual([{ atSec: 3, kind: "demo", text: "clip" }]);
  });

  it("they come back after a restart: they are read from the stored manifest", async () => {
    const q: Q = { async query(sql: string) {
      return { rows: sql.includes("from lesson_packages") ? [{ id: "p1", course_id: "c", lesson_id: "l", uploaded_by: "u", uploaded_at: new Date(0).toISOString(), package_uri: "pkg://x", manifest_sha256: "0", signature: "s", key_id: "k", chapters: null, quiz: null, moments: null,
        manifest: { captions: [{ startSec: 0, endSec: 2, text: "hello" }], screens: [{ atSec: 0, kind: "image", text: "a lamp" }] } }] : [] };
    } };
    const s = makeStores();
    await hydrate(q, s.store, s.courses, s.progress, s.packages);
    expect(s.packages.forLesson("l")).toMatchObject({ captions: [{ startSec: 0, endSec: 2, text: "hello" }], screens: [{ atSec: 0, kind: "image", text: "a lamp" }] });
  });
});
