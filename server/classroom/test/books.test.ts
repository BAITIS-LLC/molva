import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memBookStore, uploadBook, createTopic, addChapter, topicReady } from "../src/books";
import { register } from "../src/auth";

const users = memStore(), courses = memCourseStore(), progress = memProgressStore(), books = memBookStore();
let srv: Server, port: number, teacherId: string, strangerId: string;
beforeAll(async () => {
  const mk = (e: string) => register(users, { region: "us", email: e, displayName: e, password: "pw123456", birthYear: 1990 });
  teacherId = mk("t@x.dev").id; strangerId = mk("s@x.dev").id;
  // grant teacher role — register gives student by default; grant via store
  users.putRole({ userId: teacherId, kind: "teacher", scope: {} });
  srv = makeApi(users, courses, progress, undefined as never, {}, undefined as never, undefined as never,
    undefined as never, undefined as never, undefined as never, undefined as never, undefined as never,
    undefined as never, undefined as never, undefined as never, undefined as never, books).listen(0);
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

describe("BC-1: books + rights", () => {
  it("unit-level: other-rights needs a topic; topic ready at 3 books", () => {
    const t = createTopic(books, "owner1", "Unreal lighting");
    expect(() => uploadBook(books, "owner1", { title: "X", format: "txt", rights: "other" })).toThrow("TOPIC_REQUIRED");
    const b1 = uploadBook(books, "owner1", { title: "B1", format: "txt", rights: "other", topicId: t.id });
    uploadBook(books, "owner1", { title: "B2", format: "epub", rights: "licensed", topicId: t.id });
    expect(topicReady(books, t.id)).toBe(false);
    uploadBook(books, "owner1", { title: "B3", format: "pdf", rights: "public_domain", topicId: t.id });
    expect(topicReady(books, t.id)).toBe(true);
    const c = addChapter(books, b1.id, { title: "Ch 1", content: "synthetic", locator: "ch.1" });
    expect(c.ordinal).toBe(0);
    expect(books.bookById(b1.id)!.status).toBe("ready");
    expect(() => uploadBook(books, "owner1", { title: "X", format: "mobi", rights: "mine" })).toThrow("BAD_FORMAT");
    expect(() => uploadBook(books, "other-owner", { title: "X", format: "txt", rights: "mine", topicId: t.id })).toThrow("TOPIC_NOT_FOUND");
  });

  it("API: teacher uploads own book + chapters; stranger can't see it", async () => {
    const [t, s] = await Promise.all(["t@x.dev", "s@x.dev"].map(tok));
    const r1 = await req("POST", "/books", { title: "My UE notes", format: "txt", rights: "mine" }, t);
    expect(r1.status).toBe(201);
    const book = (await r1.json()).book;
    expect((await req("POST", "/books", { title: "X", format: "txt", rights: "mine" }, s)).status).toBe(403);
    expect((await req("POST", `/books/${book.id}/chapters`, { title: "Ch 1", content: "synthetic" }, t)).status).toBe(201);
    const r2 = await req("GET", `/books/${book.id}`, undefined, t);
    expect(r2.status).toBe(200);
    expect((await r2.json()).chapters).toHaveLength(1);
    expect((await req("GET", `/books/${book.id}`, undefined, s)).status).toBe(404); // not your book
    expect((await req("POST", `/books/${book.id}/chapters`, { title: "x" }, s)).status).toBe(404);
    expect((await req("GET", "/books")).status).toBe(401);
  });
});
