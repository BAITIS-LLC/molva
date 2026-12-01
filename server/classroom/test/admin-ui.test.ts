import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeStores, apiFor } from "../src/boot";
import { serverIdentity } from "../src/classerver";
import { register } from "../src/auth";

const stores = makeStores();
let srv: Server;
let port = 0;
const req = (method: string, path: string, body?: unknown, token?: string) =>
  fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
const json = async (r: Response) => r.json() as Promise<Record<string, any>>;
let adminTok = "";

beforeAll(async () => {
  process.env.RATE_LIMIT_PER_MIN = "5000";
  const admin = register(stores.store, { region: "in", email: "ui-admin@example.com", displayName: "UI Admin", password: "password123", birthYear: 1980 });
  stores.store.putRole({ userId: admin.id, kind: "platform_admin", scope: {} });
  srv = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
  adminTok = (await json(await req("POST", "/auth/login", { region: "in", email: "ui-admin@example.com", password: "password123" }))).token;
});
afterAll(() => srv?.close());

describe("admin screens' API", () => {
  it("lists schools, toggles classmate messaging, and shows the audit log", async () => {
    const created = await json(await req("POST", "/schools", { name: "Admin School", region: "in" }, adminTok));
    const list = await json(await req("GET", "/schools", undefined, adminTok));
    expect(list.schools.some((s: { id: string }) => s.id === created.school.id)).toBe(true);
    const flagged = await json(await req("PUT", `/schools/${created.school.id}/flags`, { flags: { messaging: true, peerMessaging: true } }, adminTok));
    expect(flagged.school.contractFlags.messaging).toBe(true);
    expect(flagged.school.contractFlags.peerMessaging).toBe(true);
    const audit = await json(await req("GET", "/admin/audit", undefined, adminTok));
    expect(audit.entries.some((e: { action: string }) => e.action === "school.flags")).toBe(true);
  });
});
