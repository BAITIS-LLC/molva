import { createServer } from "node:http";
import { Pool } from "pg";
import { installPgTypeParsers } from "./pg";
import { loadRuntimeKey } from "./runtime-keys";
import { PersistentRuntime, type DbPool } from "./replit-runtime";
import { trustedKeys } from "./cert";
import { serverIdentity } from "./classerver";
import { servePublicMedia } from "./public-media";
import { DemoProxy } from "./demo-proxy";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required; memory fallback is disabled");
  if (!process.env.SESSION_SECRET) throw new Error("SESSION_SECRET is required");
  if (process.env.DEMO_MODE === "1" || process.env.SOCIAL_STUB === "1" || process.env.OIDC_STUB === "1")
    throw new Error("Demo accounts and authentication stubs must be disabled");
  process.env.REGION = process.env.REGION || "ru";
  await installPgTypeParsers();
  const pool = new Pool({ connectionString: process.env.DATABASE_URL }) as Pool & DbPool;
  // No CREATE/ALTER/migrations here: Publish applies the development schema.
  await pool.query("SELECT revision FROM molva_runtime_state LIMIT 1");
  process.env.CERT_PRIVATE_PEM ||= await loadRuntimeKey(pool, "certificates", process.env.SESSION_SECRET);
  process.env.CLASS_SERVER_PRIVATE_KEY ||= await loadRuntimeKey(pool, "class-server", process.env.SESSION_SECRET);
  trustedKeys();
  // Reference rows are data, not DDL. They are not copied by schema-only Publish.
  await pool.query(`INSERT INTO regions(code,name,db_shard) VALUES
    ('ru','Russia','ru'),('eu','Europe','eu'),('us','United States','us'),
    ('asia','Asia','asia'),('in','India','in'),('mena','Middle East & North Africa','mena'),
    ('latam','Latin America','latam'),('sea','South-East Asia','sea') ON CONFLICT(code) DO NOTHING`);
  const runtime = new PersistentRuntime(pool, serverIdentity());
  const demo = new DemoProxy();
  const server = createServer((req, res) => {
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("cache-control", "no-store");
    if (req.url === "/api" || req.url?.startsWith("/api/") || req.url?.startsWith("/api?"))
      req.url = req.url.slice(4) || "/";
    if (req.url === "/healthz") {
      void pool.query("SELECT 1").then(() => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end('{"ok":true,"storage":"postgres","demo":false}');
      }).catch(() => { res.writeHead(503); res.end('{"ok":false}'); });
      return;
    }
    if (req.url === "/demo" || req.url?.startsWith("/demo/")) {
      // The real runtime and database are never involved in demo requests.
      if (req.url.startsWith("/demo/media/")) {
        req.url = req.url.slice("/demo".length);
        void servePublicMedia(req, res);
      } else void demo.handle(req, res);
      return;
    }
    if (req.url?.startsWith("/media/")) {
      void servePublicMedia(req, res).then((handled) => {
        if (!handled) { res.writeHead(404); res.end(); }
      });
      return;
    }
    runtime.handle(req, res);
  });
  server.requestTimeout = 35_000;
  server.headersTimeout = 20_000;
  server.listen(Number(process.env.PORT || 8080), "0.0.0.0", () => {
    console.log("MOLVA platform API ready (PostgreSQL; demo disabled)");
  });
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    demo.stop();
    server.close(() => { void runtime.drain().then(() => pool.end()).then(() => process.exit(0)); });
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}
main().catch(() => {
  console.error("MOLVA API startup failed. Check the database schema and runtime secret configuration.");
  process.exit(1);
});
