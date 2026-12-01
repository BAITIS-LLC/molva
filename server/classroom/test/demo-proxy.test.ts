import { afterAll, beforeAll, expect, test } from "vitest";
import { createServer } from "node:http";
import { DemoProxy } from "../src/demo-proxy";

const proxy = new DemoProxy();
const server = createServer((req, res) => { void proxy.handle(req, res); });
let base = "";
beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test port");
  base = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
  proxy.stop();
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
async function call(path: string, body?: object, token?: string) {
  const response = await fetch(`${base}/demo${path}`, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { response, data: await response.json() as any };
}

test("starts a secret-free memory demo and allows all six synthetic personas", async () => {
  const { response, data } = await call("/auth/demo");
  expect(response.status).toBe(200);
  expect(data.enabled).toBe(true);
  expect(data.personas.map((p: any) => p.role)).toEqual(["student", "teacher", "member", "partner", "expert", "moderator"]);
  for (const persona of data.personas) {
    const login = await call("/auth/demo", { email: persona.email });
    expect(login.response.status).toBe(200);
    const me = await call("/me", undefined, login.data.token);
    expect(me.response.status).toBe(200);
  }
}, 65_000);

test("rejects arbitrary registration, credentials, oversized bodies and real-looking tokens", async () => {
  for (const path of ["/auth/register", "/auth/login", "/auth/activate"])
    expect((await call(path, { email: "not-a-demo@example.test" })).response.status).toBe(403);
  expect((await call("/me", undefined, "not-a-demo-token")).response.status).toBe(401);
  const upload = await fetch(`${base}/demo/league/events/none/photo`, {
    method: "POST", headers: { "content-type": "application/octet-stream" }, body: "no file",
  });
  expect(upload.status).toBe(403);
  const oversized = await call("/auth/demo", { email: "x".repeat(1024 * 1024) });
  expect(oversized.response.status).toBe(403);
});

test("keeps every mock provider, consent cookie and redirect in the demo namespace", async () => {
  for (const provider of ["vk", "yandex", "mailru", "onlygames"]) {
    const start = await call("/auth/social/start", { provider, region: "ru" });
    expect(start.response.status).toBe(200);
    expect(start.data.authorizeUrl).toMatch(/^\/api\/demo\/auth\/social\/stub\?/);
    const state = new URL(start.data.authorizeUrl, base).searchParams.get("state");
    const cookie = start.response.headers.get("set-cookie")!;
    expect(cookie).toMatch(/^molva_demo_social=/);
    expect(cookie).toContain("Path=/api/demo;");
    const callback = await fetch(`${base}/demo/auth/social/callback?state=${state}&code=stub-${provider}`, {
      redirect: "manual", headers: { cookie: cookie.split(";")[0]! },
    });
    expect(callback.status).toBe(302);
    const location = callback.headers.get("location")!;
    expect(location).toMatch(/^\/demo\/#\/social\?handoff=/);
    const handoff = new URLSearchParams(location.split("?")[1]).get("handoff");
    const finish = await call("/auth/social/finish", { handoff, birthYear: 2000 });
    expect(finish.response.status).toBe(200);
    expect(finish.data.token).toBeTruthy();
  }
});
