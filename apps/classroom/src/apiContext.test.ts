import { afterEach, expect, test, vi } from "vitest";

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

test("ordinary pages retain the original API and account token", async () => {
  vi.stubGlobal("location", { pathname: "/" });
  const context = await import("./apiContext");
  expect(context.IS_DEMO).toBe(false);
  expect(context.apiUrl("/me")).toBe("/api/me");
  expect(context.DEMO_HREF).toBe("/demo/#/login");
});

test("demo pages use a separate API namespace and do not match similar paths", async () => {
  vi.stubGlobal("location", { pathname: "/demo/" });
  const context = await import("./apiContext");
  expect(context.IS_DEMO).toBe(true);
  expect(context.apiUrl("/auth/demo")).toBe("/api/demo/auth/demo");
  vi.resetModules();
  vi.stubGlobal("location", { pathname: "/demographics" });
  expect((await import("./apiContext")).IS_DEMO).toBe(false);
});

test("demo login and logout leave an existing real account token untouched", async () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  vi.stubGlobal("location", { pathname: "/" });
  const realApi = await import("./api");
  realApi.setToken("real-session-marker");
  vi.resetModules();
  vi.stubGlobal("location", { pathname: "/demo/" });
  const demoApi = await import("./api");
  expect(demoApi.getToken()).toBe("");
  demoApi.setToken("demo-session-marker");
  expect(demoApi.getToken()).toBe("demo-session-marker");
  expect(realApi.getToken()).toBe("real-session-marker");
  demoApi.setToken("");
  expect(realApi.getToken()).toBe("real-session-marker");
});
