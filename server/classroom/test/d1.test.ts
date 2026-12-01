import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { clientIp, makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { register } from "../src/auth";

let srv: Server, port: number;
const users = memStore();

const req = (m: string, p: string, b?: object, xff?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: m,
    headers: { "content-type": "application/json", ...(xff ? { "x-forwarded-for": xff } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });

beforeAll(async () => {
  register(users, { region: "us", email: "v@d.c", displayName: "V", password: "pw123456", birthYear: 1990 });
  srv = makeApi(users, memCourseStore(), memProgressStore()).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv?.close());

describe("D-1: TRUST_PROXY + progressive login delay", () => {
  it("🔴 X-Forwarded-For ignored without TRUST_PROXY; honored when peer is trusted", () => {
    delete process.env.TRUST_PROXY;
    const fake = { socket: { remoteAddress: "203.0.113.9" }, headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" } } as never;
    expect(clientIp(fake)).toBe("203.0.113.9"); // spoof attempt ignored
    process.env.TRUST_PROXY = "203.0.113.9";
    expect(clientIp(fake)).toBe("1.2.3.4"); // trusted peer → first hop wins
    const direct = { socket: { remoteAddress: "9.9.9.9" }, headers: { "x-forwarded-for": "1.2.3.4" } } as never;
    expect(clientIp(direct)).toBe("9.9.9.9"); // untrusted peer's XFF still ignored
    delete process.env.TRUST_PROXY;
  });

  it("🔴 failures impose progressive delay; success resets the counter", async () => {
    const bad = () => req("POST", "/auth/login", { region: "us", email: "v@d.c", password: "wrong" });
    expect((await bad()).status).toBe(400); // 1st failure → delay 500ms
    const blocked = await bad(); // within delay window
    expect(blocked.status).toBe(429);
    const j = (await blocked.json()) as { error: string; retryAfterSec: number };
    expect(j.error).toBe("TOO_MANY_ATTEMPTS");
    expect(j.retryAfterSec).toBeGreaterThanOrEqual(1);
    // wait out the small delay, then a correct login works AND resets
    await new Promise((r) => setTimeout(r, 1100));
    const ok = await req("POST", "/auth/login", { region: "us", email: "v@d.c", password: "pw123456" });
    expect(ok.status).toBe(200);
    // counter reset: next bad login is a fresh 400, not an immediate 429
    expect((await bad()).status).toBe(400);
    // unknown email: failures don't accumulate (nothing to protect) — repeat bad
    // logins for a nonexistent account keep returning 400, never 429
    expect((await req("POST", "/auth/login", { region: "us", email: "ghost@d.c", password: "x" })).status).toBe(400);
    expect((await req("POST", "/auth/login", { region: "us", email: "ghost@d.c", password: "x" })).status).toBe(400);
  });
});
