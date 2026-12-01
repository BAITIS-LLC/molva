/**
 * Isolated, disposable demo process. Never receives database credentials,
 * production signing keys or integration secrets from the parent.
 */
import { randomBytes } from "node:crypto";
import { apiFor, makeStores } from "./boot";
import { createCourse, publishCourse } from "./courses";
import { seedDemo } from "./demo-seed";
import { serverIdentity } from "./classerver";

async function main() {
  if (process.env.DATABASE_URL || process.env.SESSION_SECRET || process.env.DEMO_ISOLATED !== "1")
    throw new Error("Isolated demo configuration required");
  const stores = makeStores();
  const server = apiFor(stores, {}, serverIdentity());
  server.requestTimeout = 30_000;
  server.headersTimeout = 20_000;
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Demo listener unavailable");
  await seedDemo(address.port, stores.store, stores.courses, createCourse, publishCourse, {
    base: `http://127.0.0.1:${address.port}`,
    password: randomBytes(24).toString("base64url"),
    packages: stores.packages, gameMaster: stores.gameMaster,
    gates: stores.gates, battleCards: stores.battleCards,
  });
  process.send?.({ ready: true, port: address.port });
  process.on("disconnect", () => server.close(() => process.exit(0)));
  process.on("SIGTERM", () => server.close(() => process.exit(0)));
}
void main().catch(() => { process.send?.({ ready: false }); process.exit(1); });
