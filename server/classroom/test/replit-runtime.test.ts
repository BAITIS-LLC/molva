import { afterAll, expect, test } from "vitest";
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { PersistentRuntime, type DbPool } from "../src/replit-runtime";
import { loadRuntimeKey } from "../src/runtime-keys";
import { installPgTypeParsers } from "../src/pg";

// Explicit opt-in: this test writes synthetic users to the DEVELOPMENT database.
const real = process.env.RUN_MOLVA_PG_TESTS === "1";
const pool = real ? new Pool({ connectionString: process.env.DATABASE_URL! }) : null;
const ids: string[] = [];
const servers: Server[] = [];
async function serverFor(db: DbPool) {
  const runtime = new PersistentRuntime(db);
  const server = createServer((req, res) => runtime.handle(req, res));
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test port");
  return { runtime, server, url: `http://127.0.0.1:${address.port}` };
}
async function request(url: string, path: string, body?: unknown, token?: string) {
  const response = await fetch(`${url}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, data: await response.json() as any };
}

afterAll(async () => {
  for (const server of servers) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  if (pool) {
    for (const id of ids) {
      await pool.query("DELETE FROM sessions WHERE user_id=$1", [id]);
      await pool.query("DELETE FROM consents WHERE subject_user_id=$1 OR granted_by_user_id=$1", [id]);
      await pool.query("DELETE FROM roles WHERE user_id=$1", [id]);
      await pool.query("DELETE FROM users WHERE id=$1", [id]);
    }
    // Test-only purpose, not the actual server's signing keys.
    await pool.query("DELETE FROM molva_runtime_keys WHERE purpose LIKE 'test-runtime-%'");
    await pool.query("UPDATE molva_runtime_state SET revision=revision+1 WHERE id=1");
    await pool.end();
  }
});

test.skipIf(!real)("registration/login survives a fresh runtime and logout invalidates other instances", async () => {
  await installPgTypeParsers();
  const first = await serverFor(pool! as DbPool);
  const credentials = {
    region: "ru", email: `runtime-${randomUUID()}@example.test`,
    displayName: "Runtime verification", password: randomUUID(),
    birthYear: 1995, birthMonth: 1,
  };
  const registered = await request(first.url, "/auth/register", credentials);
  expect(registered.status).toBe(201);
  ids.push(registered.data.user.id);
  const login = await request(first.url, "/auth/login", credentials);
  expect(login.status).toBe(200);
  const token = login.data.token;
  expect((await pool!.query("SELECT id FROM users WHERE id=$1", [ids[0]])).rows).toHaveLength(1);
  const second = await serverFor(pool! as DbPool);
  const recovered = await request(second.url, "/me", undefined, token);
  expect(recovered.status).toBe(200);
  expect(recovered.data.user.id).toBe(ids[0]);
  // Both instances now have caches; a logout must invalidate the other cache.
  expect((await request(first.url, "/auth/logout", {}, token)).status).toBe(200);
  expect((await request(second.url, "/me", undefined, token)).status).toBe(401);
  const incorrect = await request(first.url, "/auth/login", { ...credentials, password: "incorrect" });
  expect(incorrect.status).toBe(400);
  expect(incorrect.data.error).toBe("BAD_CREDENTIALS");
  expect((await request(first.url, "/auth/demo")).data.enabled).toBe(false);
}, 30_000);

test.skipIf(!real)("failed database writes roll back and never return registration success", async () => {
  const brokenPool: DbPool = {
    query: (sql, params) => pool!.query(sql, params),
    connect: async () => {
      const client = await pool!.connect();
      return {
        release: () => client.release(),
        query: (sql, params) => /insert into users\b/i.test(sql)
          ? Promise.reject(new Error("Injected write failure"))
          : client.query(sql, params),
      };
    },
  };
  const app = await serverFor(brokenPool);
  const email = `failed-${randomUUID()}@example.test`;
  const result = await request(app.url, "/auth/register", {
    region: "ru", email, displayName: "Failed write", password: randomUUID(), birthYear: 1990,
  });
  expect(result.status).toBe(503);
  expect(result.data.error).toBe("STORAGE_UNAVAILABLE");
  expect((await pool!.query("SELECT id FROM users WHERE email=$1", [email])).rows).toHaveLength(0);
}, 30_000);

test.skipIf(!real)("signing key ciphertext recovers the same identity; wrong encryption secret fails", async () => {
  const purpose = `test-runtime-${randomUUID()}`;
  const key1 = await loadRuntimeKey(pool!, purpose, "test-encryption-secret-123456");
  const key2 = await loadRuntimeKey(pool!, purpose, "test-encryption-secret-123456");
  expect(key2).toBe(key1);
  const row = (await pool!.query("SELECT encrypted_key FROM molva_runtime_keys WHERE purpose=$1", [purpose])).rows[0];
  expect(row.encrypted_key).not.toContain("PRIVATE KEY");
  await expect(loadRuntimeKey(pool!, purpose, "different-secret-12345678")).rejects.toThrow();
});
