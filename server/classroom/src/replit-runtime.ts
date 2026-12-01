import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { apiFor, attachPg, makeStores } from "./boot";
import { serverIdentity, type ServerIdentity } from "./classerver";
import type { PgWriter, Q } from "./pg";

export interface DbClient extends Q { release(): void }
export interface DbPool extends Q { connect(): Promise<DbClient> }
type ApiHandler = (req: IncomingMessage, res: ServerResponse) => unknown;
type Cache = { revision: string; writer: PgWriter; handler: ApiHandler };

/** The imported app reads in-memory stores. Serialize each request against PG,
 * invalidate other instances by revision, and commit writes BEFORE HTTP success.
 * This avoids stale sessions/lost updates on autoscale and overlapping deploys. */
export class PersistentRuntime {
  private queue: Promise<unknown> = Promise.resolve();
  private activeClient: DbClient | null = null;
  private cache: Cache | null = null;
  private q: Q = {
    query: (sql, params) => {
      if (!this.activeClient) return Promise.reject(new Error("Database query outside request transaction"));
      return this.activeClient.query(sql, params);
    },
  };
  constructor(private pool: DbPool, private identity: ServerIdentity = serverIdentity()) {}

  handle(req: IncomingMessage, res: ServerResponse): void {
    const job = this.queue.then(() => this.dispatch(req, res));
    this.queue = job.catch(() => {});
    void job.catch(() => {
      if (!res.headersSent && !res.destroyed) {
        res.writeHead(503, { "content-type": "application/json", "cache-control": "no-store" });
        res.end(JSON.stringify({ error: "STORAGE_UNAVAILABLE", message: "Не удалось сохранить данные. Повторите попытку." }));
      } else if (!res.destroyed) res.destroy();
    });
  }

  async drain(): Promise<void> { await this.queue; }

  private async dispatch(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.destroyed || res.destroyed) return;
    const client = await this.pool.connect();
    this.activeClient = client;
    const originalEnd = res.end;
    const originalWrite = res.write;
    const originalWriteHead = res.writeHead;
    let restore = () => {};
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL statement_timeout = '25s'");
      // Fixed application-wide lock, held through commit; shared by all instances.
      await client.query("SELECT pg_advisory_xact_lock(1869772641, 1)");
      await client.query("INSERT INTO molva_runtime_state(id,revision) VALUES(1,0) ON CONFLICT(id) DO NOTHING");
      const revision = String((await client.query("SELECT revision FROM molva_runtime_state WHERE id=1")).rows[0].revision);
      if (!this.cache || this.cache.revision !== revision) {
        const stores = makeStores();
        const { writer } = await attachPg(this.q, stores, "", () => {
          // No SQL, personal information, credentials, or payloads in logs.
          console.error("A platform database write failed");
        }, { migrate: false });
        const server = apiFor(stores, {}, this.identity);
        this.cache = { revision, writer, handler: server.listeners("request")[0] as ApiHandler };
      }
      const cache = this.cache;
      if (/^\/auth\/(login|register|activate|otp\/|social\/|oidc)/.test(req.url ?? "")) {
        const ip = String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "unknown").split(",")[0]!.trim();
        const key = createHash("sha256").update(ip).digest("hex");
        const window = Math.floor(Date.now() / 60_000);
        const row = (await client.query(
          `INSERT INTO molva_auth_rate_limits(key,window_start,attempts) VALUES($1,$2,1)
           ON CONFLICT(key) DO UPDATE SET window_start=EXCLUDED.window_start,
           attempts=CASE WHEN molva_auth_rate_limits.window_start=EXCLUDED.window_start
             THEN molva_auth_rate_limits.attempts+1 ELSE 1 END RETURNING attempts`,
          [key, window],
        )).rows[0];
        if (row.attempts > 30) {
          await client.query("COMMIT");
          res.writeHead(429, { "content-type": "application/json", "retry-after": "60" });
          res.end('{"error":"TOO_MANY_ATTEMPTS"}');
          return;
        }
        await client.query("DELETE FROM molva_auth_rate_limits WHERE window_start < $1", [window - 10]);
      }
      const chunks: Buffer[] = [];
      let length = 0;
      let complete!: () => void;
      let fail!: (error: Error) => void;
      const ended = new Promise<void>((resolve, reject) => { complete = resolve; fail = reject; });
      // This promise can reject during the handler, before it is awaited.
      void ended.catch(() => {});
      const append = (chunk: unknown, encoding?: unknown) => {
        if (chunk === undefined || chunk === null) return;
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encoding === "string" ? encoding as BufferEncoding : "utf8");
        length += buffer.length;
        if (length > 32 * 1024 * 1024) { fail(new Error("API response exceeds buffer limit")); return; }
        chunks.push(buffer);
      };
      res.writeHead = function(this: ServerResponse, status: number, reasonOrHeaders?: unknown, headers?: unknown) {
        this.statusCode = status;
        if (typeof reasonOrHeaders === "string") this.statusMessage = reasonOrHeaders;
        const values = (typeof reasonOrHeaders === "string" ? headers : reasonOrHeaders) as Record<string, string | number | readonly string[]> | undefined;
        if (Array.isArray(values)) {
          for (let i = 0; i < values.length; i += 2) this.setHeader(String(values[i]), String(values[i + 1]));
        } else if (values) for (const [key, value] of Object.entries(values)) this.setHeader(key, value);
        return this;
      } as typeof res.writeHead;
      res.write = function(this: ServerResponse, chunk: unknown, encoding?: unknown, callback?: unknown) {
        append(chunk, encoding);
        const cb = typeof encoding === "function" ? encoding : callback;
        if (typeof cb === "function") cb();
        return true;
      } as typeof res.write;
      res.end = function(this: ServerResponse, chunk?: unknown, encoding?: unknown, callback?: unknown) {
        if (typeof chunk !== "function") append(chunk, encoding);
        complete();
        return this;
      } as typeof res.end;
      restore = () => { res.writeHead = originalWriteHead; res.write = originalWrite; res.end = originalEnd; };
      const timer = setTimeout(() => fail(new Error("API request timed out")), 30_000);
      try {
        const errorsBefore = cache.writer.errors;
        await cache.handler(req, res);
        await ended;
        await cache.writer.drain();
        if (cache.writer.errors !== errorsBefore) throw new Error("Persistence failed");
        const next = (await client.query("UPDATE molva_runtime_state SET revision=revision+1 WHERE id=1 RETURNING revision")).rows[0];
        await client.query("COMMIT");
        cache.revision = String(next.revision);
        restore();
        if (!res.destroyed) res.end(Buffer.concat(chunks));
      } finally { clearTimeout(timer); }
    } catch (error) {
      this.cache = null; // Never reuse in-memory mutations from a rolled-back request.
      await client.query("ROLLBACK").catch(() => {});
      restore();
      for (const name of res.getHeaderNames()) res.removeHeader(name);
      throw error;
    } finally {
      restore();
      this.activeClient = null;
      client.release();
    }
  }
}
