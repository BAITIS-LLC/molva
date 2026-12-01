import { Pool } from "pg";
import { fileURLToPath } from "node:url";
import { migrate } from "../server/classroom/src/pg";

// Development maintenance only. Never run in a publishing build or production.
if (process.env.NODE_ENV !== "development" || process.env.REPLIT_DEPLOYMENT === "1")
  throw new Error("Development migration only; production schema belongs to Publish");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
try {
  const applied = await migrate(pool, fileURLToPath(new URL("../server/classroom/migrations", import.meta.url)));
  console.log(`Development schema: ${applied.length} migrations applied`);
} finally { await pool.end(); }
