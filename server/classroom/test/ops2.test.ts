import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";

let srv: Server, port: number;
const req = (m: string, p: string, b?: object) =>
  fetch(`http://localhost:${port}${p}`, { method: m, headers: { "content-type": "application/json" }, ...(b ? { body: JSON.stringify(b) } : {}) });

beforeAll(async () => {
  process.env.REGION = "mena"; // regional deployment: only mena data lives here
  srv = makeApi(memStore(), memCourseStore(), memProgressStore()).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => { delete process.env.REGION; srv?.close(); });

describe("OPS-2: cross-region guard", () => {
  it("🔴 register/login for another region → WRONG_REGION; home region passes", async () => {
    // a eu user trying to use the mena instance is refused at the door
    const r1 = await req("POST", "/auth/register", { region: "eu", email: "x@b.c", displayName: "X", password: "pw123456", birthYear: 1990 });
    expect(r1.status).toBe(400); expect(((await r1.json()) as { error: string }).error).toBe("WRONG_REGION");
    const r2 = await req("POST", "/auth/login", { region: "eu", email: "x@b.c", password: "pw123456" });
    expect(((await r2.json()) as { error: string }).error).toBe("WRONG_REGION");
    const r3 = await req("POST", "/auth/oidc", { region: "eu", provider: "google", sub: "s", email: "x@b.c", displayName: "X" });
    expect(((await r3.json()) as { error: string }).error).toBe("WRONG_REGION");
    // mena works fine on the mena box
    const ok = await req("POST", "/auth/register", { region: "mena", email: "x@b.c", displayName: "X", password: "pw123456", birthYear: 1990 });
    expect(ok.status).toBe(201);
    expect((await req("POST", "/auth/login", { region: "mena", email: "x@b.c", password: "pw123456" })).status).toBe(200);
  });
});
