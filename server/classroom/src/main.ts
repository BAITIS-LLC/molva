import { join } from "node:path";
import { webRouter } from "./web";
import { deploySeed } from "./deploy-seed";
import { setTutorEmbedder, TUTOR_RETENTION_MS } from "./tutor";
import { setCardArtModel } from "./rpg";
import { serverIdentity } from "./classerver";
import { trustedKeys } from "./cert";
import { setImageEditModel } from "./minigames";
import type { Q } from "./pg";
import { apiFor, attachPg, makeStores } from "./boot";
import { bundledKnowledgeLibrary } from "./knowledge";

const port = Number(process.env.PORT ?? 8787);
// 🟡 REV-77: REGION is required in production — a silent "us" default would
// silently bind every user to the wrong residency zone.
if (process.env.NODE_ENV === "production" && !process.env.REGION) {
  console.error("REGION is required in production (us|eu|in|mena|latam|sea) — refusing to boot");
  process.exit(1);
}

async function main() {
  // fail fast: signing keys are validated at boot (production requires
  // CERT_PRIVATE_PEM; a mismatched public key or a bad trusted-key list stops
  // the server instead of silently invalidating cards later)
  try { trustedKeys(); } catch (e) {
    console.error("card/certificate keys:", e instanceof Error ? e.message : e, "— refusing to boot");
    process.exit(1);
  }
  const S = makeStores();
  S.knowledge.put(bundledKnowledgeLibrary());
  const { tutor, messaging, schools, squad } = S;
  // DEBT S-4b #70: optional real local model — a class-server operator ships a
  // module exporting `embed(text): Float32Array` and points TUTOR_MODEL_PATH at
  // it. Pilot candidate: intfloat/multilingual-e5-small (Apache-2.0, DONORS.md).
  // Without it the deterministic ngram embedder stays — zero external fetches.
  if (process.env.TUTOR_MODEL_PATH) {
    try {
      const mod = await import(process.env.TUTOR_MODEL_PATH);
      if (typeof mod.embed === "function") setTutorEmbedder({ embed: mod.embed });
      else console.warn("TUTOR_MODEL_PATH module lacks embed() — ngram embedder stays");
    } catch (e) { console.warn("TUTOR_MODEL_PATH load failed — ngram embedder stays", e); }
  }
  // DEBT S-7: optional card-art model — module exporting
  // `render(unitId, title, rarity): string`; its output MUST carry "ИИ".
  // Pilot candidate: Kandinsky-2.2 (Apache-2.0, DONORS.md). Procedural stays default.
  if (process.env.CARD_ART_MODEL_PATH) {
    try {
      const mod = await import(process.env.CARD_ART_MODEL_PATH);
      if (typeof mod.render === "function") setCardArtModel({ render: mod.render });
      else console.warn("CARD_ART_MODEL_PATH module lacks render() — procedural art stays");
    } catch (e) { console.warn("CARD_ART_MODEL_PATH load failed — procedural art stays", e); }
  }
  // optional AI image editing for spot-the-difference puzzles — module exporting
  // `edit({image, mime, regions}) → {image, mime}`; results are labelled as AI-changed.
  // Without it teachers edit screenshots in the browser (no model, works offline).
  if (process.env.IMAGE_EDIT_MODEL_PATH) {
    try {
      const mod = await import(process.env.IMAGE_EDIT_MODEL_PATH);
      if (typeof mod.edit === "function") setImageEditModel({ edit: mod.edit });
      else console.warn("IMAGE_EDIT_MODEL_PATH module lacks edit() — in-browser edits only");
    } catch (e) { console.warn("IMAGE_EDIT_MODEL_PATH load failed — in-browser edits only", e); }
  }
  const db = process.env.DATABASE_URL;
  let shutdownPg: (() => Promise<void>) | null = null;
  if (db) {
    // Postgres mode: migrate → hydrate mem stores → write-through all mutations.
    // `pg` is an optional runtime dep — loaded only when DATABASE_URL is set.
    const { Pool } = await import("pg");
    const { installPgTypeParsers } = await import("./pg");
    await installPgTypeParsers();
    const pool = new Pool({ connectionString: db }) as Q;
    const { applied, writer } = await attachPg(pool, S, join(import.meta.dirname, "..", "migrations"), (e, sql) => console.error("pg write failed:", sql, e));
    // write-through is async: on SIGTERM/SIGINT drain the queue before exiting
    shutdownPg = async () => { await writer.drain(); await (pool as Q & { end(): Promise<void> }).end(); };
    console.log(`postgres: ${applied.length} migrations applied, stores hydrated, write-through on`);
  }
  // muse #82 🟠: the 90-day tutor-log retention was defined but never ran —
  // purge once at boot and then daily (children's questions don't accumulate)
  tutor.purgeOlderThan(TUTOR_RETENTION_MS);
  setInterval(() => { try { tutor.purgeOlderThan(TUTOR_RETENTION_MS); } catch { /* mem-only */ } }, 24 * 3600_000).unref();
  // C-8 retention: held/rejected 90d, delivered until school-year end +30d (PLAN-C8 §6)
  messaging.purge(Date.now());
  setInterval(() => { try { messaging.purge(Date.now()); } catch { /* mem-only */ } }, 24 * 3600_000).unref();
  // IN-6: same periodic sweep for squad companion chat (claude #110)
  schools.homework.purge(Date.now()); // V-11: answers kept one school year
  setInterval(() => { try { schools.homework.purge(Date.now()); } catch { /* mem-only */ } }, 24 * 3600_000).unref();
  squad.purge(Date.now());
  setInterval(() => { try { squad.purge(Date.now()); } catch { /* mem-only */ } }, 24 * 3600_000).unref();
  // Ed25519 verify keyring: PACKAGE_KEYS_JSON='{"<keyId>":"<publicKeyPem>"}' (Classroom holds only public keys)
  const packageKeys: Record<string, string> = process.env.PACKAGE_KEYS_JSON ? JSON.parse(process.env.PACKAGE_KEYS_JSON) : {};
  const server = apiFor(S, packageKeys, serverIdentity());
  // one-port mode (Replit): WEB_DIST=apps/classroom/dist [STUDIO_DIST=apps/studio/dist]
  if (process.env.WEB_DIST) {
    const api = server.listeners("request")[0] as Parameters<typeof webRouter>[0];
    server.removeAllListeners("request");
    server.on("request", webRouter(api, process.env.WEB_DIST, process.env.STUDIO_DIST ?? null));
  }
  server.listen(port, process.env.HOST ?? "0.0.0.0", () => {
    console.log(`classroom api on :${port}${db ? " (postgres)" : " (memory)"}${process.env.WEB_DIST ? " + web" : ""}`);
    // demo deploy: synthetic demo world + course import, idempotent (deploy-seed.ts)
    if (process.env.DEMO_PASSWORD || process.env.COURSE_FILE)
      deploySeed(S, `http://127.0.0.1:${port}${process.env.WEB_DIST ? "/api" : ""}`)
        .catch((e) => console.error("deploy-seed failed:", e instanceof Error ? e.message : e));
  });
  let stopping = false;
  const stop = (sig: string) => {
    if (stopping) return; stopping = true;
    console.log(`${sig}: closing, draining pg writes`);
    server.close();
    (shutdownPg ? shutdownPg() : Promise.resolve())
      .catch((e) => console.error("drain failed", e))
      .finally(() => process.exit(0));
  };
  process.once("SIGTERM", () => stop("SIGTERM"));
  process.once("SIGINT", () => stop("SIGINT"));
}
main();
