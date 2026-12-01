import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";

let srv: Server, port: number;
const users = memStore();
const req = (m: string, p: string, b?: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: m,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });

beforeAll(async () => {
  srv = makeApi(users, memCourseStore(), memProgressStore()).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv?.close());

describe("OPS-3: metrics + admin audit", () => {
  it("requests are counted and /metrics serves prometheus text", async () => {
    await req("POST", "/auth/register", { region: "us", email: "m@b.c", displayName: "M", password: "pw123456", birthYear: 1990 });
    const text = await (await req("GET", "/metrics")).text();
    expect(text).toContain("saitory_http_requests_total");
    expect(text).toContain('method="POST"');
    expect(text).toContain('status="201"');
  });

  it("🔴 audit: non-admin 403; school_admin reads the sensitive-action log", async () => {
    const login = await req("POST", "/auth/login", { region: "us", email: "m@b.c", password: "pw123456" });
    const { token, user } = (await login.json()) as { token: string; user: { id: string } };
    expect((await req("GET", "/admin/audit", undefined, token)).status).toBe(403);
    // grant admin directly in the store (only an existing admin may grant it via API)
    users.putRole({ userId: user.id, kind: "school_admin", scope: {} });
    const r = await req("GET", "/admin/audit", undefined, token);
    expect(r.status).toBe(200);
    const { entries } = (await r.json()) as { entries: { action: string; actorId: string | null }[] };
    expect(entries.some((e) => e.action === "auth.register" && e.actorId === user.id)).toBe(true);
    expect(entries.some((e) => e.action === "auth.login")).toBe(true);
  });

  it("failed logins land in the audit trail without an actor", async () => {
    await req("POST", "/auth/login", { region: "us", email: "m@b.c", password: "wrong" });
    await new Promise((r) => setTimeout(r, 600)); // outlast the D-1 delay window
    const adminTok = (await (await req("POST", "/auth/login", { region: "us", email: "m@b.c", password: "pw123456" })).json()) as { token: string };
    const { entries } = (await (await req("GET", "/admin/audit", undefined, adminTok.token)).json()) as { entries: { action: string; actorId: string | null; targetId: string }[] };
    const fail = entries.find((e) => e.action === "auth.login_failed");
    expect(fail?.actorId).toBeNull();
    expect(fail?.targetId).toBe("m@b.c");
  });
});
