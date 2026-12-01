import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";

let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(memStore(), memCourseStore(), memProgressStore()).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const post = (p: string, b: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(b),
  });
const loginTok = async (email: string) =>
  (await (await post("/auth/login", { region: "us", email, password: "pw123456" })).json()).token as string;

const ADULT = { region: "us", password: "pw123456", birthYear: 1990, birthMonth: 3, };

describe("api", () => {
  it("register → login → /me round-trip; 🔴 no passwordHash in any response", async () => {
    const r = await post("/auth/register", { ...ADULT, email: "a@b.c", displayName: "A" });
    expect(r.status).toBe(201);
    expect(JSON.stringify(await r.clone().json())).not.toContain("passwordHash");
    const me = await fetch(`http://localhost:${port}/me`, { headers: { authorization: `Bearer ${await loginTok("a@b.c")}` } });
    expect(me.status).toBe(200);
    const mj = await me.json();
    expect(mj.roles[0].kind).toBe("student");
    expect(JSON.stringify(mj)).not.toContain("passwordHash");
    expect((await fetch(`http://localhost:${port}/me`)).status).toBe(401);
  });

  it("🔴 реш.246: <18 can't register by password; no birthdate ⇒ AGE_RESTRICTED; nothing persists", async () => {
    const yr = new Date().getUTCFullYear() - 9;
    const r = await post("/auth/register", { region: "us", email: "k2@b.c", displayName: "K", password: "pw123456", birthYear: yr });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe("AGE_RESTRICTED");
    expect((await post("/auth/register", { ...ADULT, email: "nb@b.c", birthYear: null })).status).toBe(400);
    // nothing persisted: same e-mail can now register as an adult
    const adult = await post("/auth/register", { region: "us", email: "k2@b.c", displayName: "K", password: "pw123456", birthYear: 1999 });
    expect(adult.status).toBe(201);
    expect((await adult.json()).user.status).toBe("active");
  });

  it("🔴 реш.246: <18 can't register via OIDC either (no birthdate ⇒ AGE_RESTRICTED)", async () => {
    process.env.OIDC_STUB = "1";
    process.env[`OIDC_GOOGLE_ISSUER`] = "https://accounts.google.com";
    const start = await post("/auth/oidc/start", { provider: "google" });
    const { nonce } = await start.json();
    const yr = new Date().getUTCFullYear() - 9;
    const r = await post("/auth/oidc", { region: "us", provider: "google", sub: "kid-sub", email: "k@x.c", displayName: "K", birthYear: yr, nonce });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe("AGE_RESTRICTED");
    // 🔴 no birthdate sent by a client ⇒ refused too
    const r2 = await post("/auth/oidc", { region: "us", provider: "google", sub: "kid-sub2", email: "k2@x.c", displayName: "K", nonce });
    expect(r2.status).toBe(400);
    delete process.env.OIDC_STUB;
  });

  it("🔴 OIDC stub is 501 without the flag", async () => {
    delete process.env.OIDC_STUB;
    const r = await post("/auth/oidc", { region: "us", provider: "google", sub: "s1", email: "o@b.c", displayName: "O" });
    expect(r.status).toBe(501);
  });

  it("🔴 self-assigned school_admin → 400; teacher → teacher_pending in /me roles", async () => {
    const r = await post("/auth/register", { ...ADULT, email: "sa@b.c", displayName: "SA", roles: ["school_admin"] });
    expect(r.status).toBe(400);
    await post("/auth/register", { ...ADULT, email: "t@b.c", displayName: "T", roles: ["teacher"] });
    const me = await fetch(`http://localhost:${port}/me`, { headers: { authorization: `Bearer ${await loginTok("t@b.c")}` } });
    expect((await me.json()).roles[0].kind).toBe("teacher_pending");
  });

  it("lets only the configured first account claim platform admin once", async () => {
    const previous = process.env.INITIAL_PLATFORM_ADMIN_USER_ID;
    try {
      const registered = await (await post("/auth/register", { ...ADULT, email: "first-admin@b.c", displayName: "First Admin" })).json() as { user: { id: string } };
      const token = await loginTok("first-admin@b.c");
      const other = await post("/auth/register", { ...ADULT, email: "other-admin@b.c", displayName: "Other Admin" });
      expect(other.status).toBe(201);
      const otherToken = await loginTok("other-admin@b.c");

      delete process.env.INITIAL_PLATFORM_ADMIN_USER_ID;
      expect((await fetch(`http://localhost:${port}/auth/initial-platform-admin`, { headers: { authorization: `Bearer ${token}` } })).status).toBe(200);
      process.env.INITIAL_PLATFORM_ADMIN_USER_ID = registered.user.id;
      const otherStatus = await fetch(`http://localhost:${port}/auth/initial-platform-admin`, { headers: { authorization: `Bearer ${otherToken}` } });
      expect((await otherStatus.json()).eligible).toBe(false);
      expect((await post("/auth/initial-platform-admin", {}, otherToken)).status).toBe(403);
      expect((await fetch(`http://localhost:${port}/auth/initial-platform-admin`, { headers: { authorization: `Bearer ${token}` } }).then((r) => r.json())).eligible).toBe(true);
      expect((await post("/auth/initial-platform-admin", {}, token)).status).toBe(200);
      const me = await fetch(`http://localhost:${port}/me`, { headers: { authorization: `Bearer ${token}` } });
      expect((await me.json()).roles.some((r: { kind: string }) => r.kind === "platform_admin")).toBe(true);
      expect((await post("/auth/initial-platform-admin", {}, token)).status).toBe(409);
    } finally {
      if (previous === undefined) delete process.env.INITIAL_PLATFORM_ADMIN_USER_ID;
      else process.env.INITIAL_PLATFORM_ADMIN_USER_ID = previous;
    }
  });
});
