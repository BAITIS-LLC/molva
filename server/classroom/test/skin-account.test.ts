/** Skins (ADR-SKINS step 3): the picked skin follows the account; ids only. */
import { describe, expect, it } from "vitest";
import { memStore } from "../src/store";
import { publicUser } from "../src/auth";

describe("skin on the account", () => {
  it("is part of the person's own profile and not of what others see", () => {
    const s = memStore();
    const u = { id: "u1", regionCode: "ru", email: "a@b.c", displayName: "Аня", birthYear: 2000, birthMonth: null, locale: "ru", createdVia: "email", passwordHash: null, status: "active", createdAt: 0 } as never;
    s.putUser(u);
    s.updateUser({ ...(u as object), skin: "slavic" } as never);
    const me = s.userById("u1")!;
    expect(publicUser(me, true)).toMatchObject({ skin: "slavic" });
    expect(publicUser(me, false)).not.toHaveProperty("skin");
  });
});

import { beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";

const store = memStore();
const schools = memSchoolStore();
process.env.RATE_LIMIT_PER_MIN = "5000";
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(
    store, memCourseStore(), memProgressStore(),
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined, undefined, undefined,
    undefined,
    schools,
  ).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

async function req(m: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(`http://localhost:${port}${path}`, {
    method: m,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : null,
  });
  return { status: res.status, body: await res.json() };
}

describe("PUT /me/skin", () => {
  it("keeps a built-in skin id on the account and refuses anything else", async () => {
    await req("POST", "/auth/register", { region: "ru", email: "skin@test.ru", displayName: "Аня", password: "pw-123456", birthYear: 1990 });
    const token = (await req("POST", "/auth/login", { region: "ru", email: "skin@test.ru", password: "pw-123456" })).body.token as string;
    expect((await req("PUT", "/me/skin", { skin: "signal" })).status).toBe(401);
    expect((await req("PUT", "/me/skin", { skin: "Эльфы" }, token)).body).toEqual({ error: "BAD_SKIN" });
    expect((await req("PUT", "/me/skin", { skin: "signal" }, token)).body).toEqual({ skin: "signal" });
    expect((await req("GET", "/me", undefined, token)).body.user.skin).toBe("signal");
  });
});
