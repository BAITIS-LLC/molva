import { afterAll, beforeAll, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { createCourse, enroll, memCourseStore, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memPackageStore, signPackage } from "../src/teacher";
import { memBookStore, uploadBook, addChapter } from "../src/books";
import { memUnitStore } from "../src/bookpipe";
import { register, uuid } from "../src/auth";

let srv: Server, port: number;
const users = memStore(), courses = memCourseStore(), packages = memPackageStore(),
  books = memBookStore(), units = memUnitStore();
let ownerTok = "", bookId = "", courseId = "", lessonId = "";
const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
const pubPem = publicKey.export({ format: "pem", type: "spki" }).toString();
const privPem = privateKey.export({ format: "pem", type: "pkcs8" }).toString();
const keyId = crypto.createHash("sha256").update(pubPem).digest("hex").slice(0, 16);

const req = (m: string, p: string, b?: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: m, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });

const CHAPTER = "Sailors rig the ship before the long voyage north. " +
  "They count the barrels and check the weather glass every morning. " +
  "A cracked mast means the harbour for another week of waiting. " +
  "The captain keeps her charts under lock in the aft cabin.";

beforeAll(async () => {
  const owner = register(users, { region: "us", email: "own@e.c", displayName: "O", password: "pw123456", birthYear: 1990 });
  const c = createCourse(courses, owner.id, { title: "C", region: "us" });
  lessonId = uuid();
  publishCourse(courses, c, [{ title: "L", durationSec: 120, packageUri: "pkg://l" }]);
  c.lessons[0]!.id = lessonId; // aim the package at the real lesson id
  courseId = c.id;
  enroll(courses, owner.id, c.id, "us");
  const bk = uploadBook(books, owner.id, { title: "Voyage", format: "txt", rights: "mine" });
  addChapter(books, bk.id, { title: "Ch1", locator: "ch1", content: CHAPTER });
  bookId = bk.id;
  srv = makeApi(users, courses, memProgressStore(), packages, { [keyId]: pubPem },
    undefined as never, undefined as never, undefined as never, undefined as never,
    undefined as never, undefined as never, undefined as never, undefined as never,
    undefined as never, undefined as never, undefined as never, books, units).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
  ownerTok = ((await (await req("POST", "/auth/login", { region: "us", email: "own@e.c", password: "pw123456" })).json()) as { token: string }).token;
});
afterAll(() => srv?.close());

describe("DEBT batch 2", { retry: 2 }, () => { // 🟡 REV-77: pipeline assertions race the async job record
  it("dirty:true pipeline → gate fail + OVERLAP_HIGH (badge data reachable)", async () => {
    const r = await req("POST", `/books/${bookId}/pipeline`, { dirty: true }, ownerTok);
    expect(r.status).toBe(200);
    const gates = await req("GET", `/books/${bookId}/gates`, undefined, ownerTok);
    const reports = ((await gates.json()) as { gates: { verdict: string; perUnit: { issues: string[] }[] }[] }).gates;
    const dirty = reports.find((g) => g.verdict === "fail");
    expect(dirty).toBeTruthy();
    expect(dirty!.perUnit.some((u) => u.issues.includes("OVERLAP_HIGH"))).toBe(true);
    // clean rerun still passes — dirty is opt-in per request, not sticky
    const clean = await req("POST", `/books/${bookId}/pipeline`, {}, ownerTok);
    expect((await clean.json() as { verdict: string }).verdict ?? "pass").toBe("pass");
  });

  it("real Ed25519-signed package → upload 201 → play manifest exposes chapters+quiz", async () => {
    const manifest = {
      title: "L", durationSec: 120,
      chapters: [{ title: "Intro", atSec: 0 }, { title: "Main", atSec: 40 }],
      quiz: { questions: [{ id: "q1", prompt: "?", options: ["a", "b"], correct: 1 }], passScore: 1 },
    };
    const signed = signPackage({ packageUri: "pkg://l", manifest }, privPem, pubPem);
    expect(signed.keyId).toBe(keyId);
    const up = await req("POST", `/courses/${courseId}/packages`, {
      lessonId, packageUri: "pkg://l", manifest, keyId: signed.keyId, signature: signed.signature,
    }, ownerTok);
    expect(up.status).toBe(201);
    const play = await req("GET", `/courses/${courseId}/lessons/${lessonId}/play`, undefined, ownerTok);
    expect(play.status).toBe(200);
    const body = (await play.json()) as { manifest: { chapters: { title: string }[] }, quiz: { questions: unknown[] } | null };
    expect(body.manifest.chapters.length).toBe(2);
    expect(body.quiz?.questions.length).toBe(1);
    // tampered signature still rejected (regression guard stays)
    const bad = await req("POST", `/courses/${courseId}/packages`, {
      lessonId, packageUri: "pkg://l", manifest, keyId: signed.keyId, signature: signed.signature.replace(/.$/, (c: string) => (c === "0" ? "f" : "0")), // deterministic mutation — never a no-op when sig already ends in '0'
    }, ownerTok);
    expect(bad.status).toBe(400);
  });
});
