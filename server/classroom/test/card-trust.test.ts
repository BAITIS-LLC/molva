import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import type { Server } from "node:http";
import { certKeyPair, keyIdOf, resetCertKeysForTests, trustedKeys } from "../src/cert";
import {
  activateCard, appendEvidence, checkUnitCard, EVIDENCE_LOG_MAX, memCollectionStore, signUnitCard,
  canonicalCardPayload, unitCardDrop, verifyUnitCard, type UnitCard,
} from "../src/rpg";
import { canonicalize } from "../src/teacher";
import { memRevocationStore, presentCard, verifyPresentation } from "../src/card-trust";
import { makeStores, apiFor } from "../src/boot";
import { register, issueSession } from "../src/auth";
import { createCourse } from "../src/courses";
import { serverIdentity } from "../src/classerver";
import { hydrate, PgWriter, wireWriteThrough, type Q } from "../src/pg";

const ENV_KEYS = ["CERT_PRIVATE_PEM", "CERT_PUBLIC_PEM", "CERT_TRUSTED_KEYS_JSON", "NODE_ENV"] as const;
const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
const restoreEnv = () => {
  for (const k of ENV_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  resetCertKeysForTests();
};
const newPair = () => crypto.generateKeyPairSync("ed25519", {
  publicKeyEncoding: { format: "pem", type: "spki" },
  privateKeyEncoding: { format: "pem", type: "pkcs8" },
});
/** What an outside signer (attacker, or a school issuing station) would produce. */
const signWith = (card: UnitCard, privateKey: string, publicKey: string): UnitCard => {
  const payload = canonicalCardPayload(card);
  return { ...card, keyId: keyIdOf(publicKey), signature: crypto.sign(null, Buffer.from(canonicalize(payload)), privateKey).toString("hex") };
};

describe("signing key configuration", () => {
  afterEach(restoreEnv);

  it("refuses an ephemeral key in production", () => {
    delete process.env.CERT_PRIVATE_PEM;
    process.env.NODE_ENV = "production";
    resetCertKeysForTests();
    expect(() => certKeyPair()).toThrow(/CERT_PRIVATE_PEM is required/);
  });

  it("derives the public key and rejects a mismatched CERT_PUBLIC_PEM", () => {
    const a = newPair(), b = newPair();
    process.env.CERT_PRIVATE_PEM = a.privateKey;
    process.env.CERT_PUBLIC_PEM = b.publicKey;
    resetCertKeysForTests();
    expect(() => certKeyPair()).toThrow(/does not match/);
    process.env.CERT_PUBLIC_PEM = a.publicKey;
    resetCertKeysForTests();
    expect(certKeyPair().keyId).toBe(keyIdOf(a.publicKey));
    // escaped newlines (common in hosted secrets) are accepted
    process.env.CERT_PRIVATE_PEM = a.privateKey.replace(/\n/g, "\\n");
    delete process.env.CERT_PUBLIC_PEM;
    resetCertKeysForTests();
    expect(certKeyPair().keyId).toBe(keyIdOf(a.publicKey));
  });

  it("refuses to boot when the active key is listed as revoked", () => {
    const a = newPair();
    process.env.CERT_PRIVATE_PEM = a.privateKey;
    process.env.CERT_TRUSTED_KEYS_JSON = JSON.stringify([{ publicKey: a.publicKey, status: "revoked" }]);
    resetCertKeysForTests();
    expect(() => trustedKeys()).toThrow(/revoked/);
  });
});

describe("keyring: rotation, revocation, school issuers, forged keys", () => {
  afterEach(restoreEnv);

  it("old cards verify after rotation; a revoked key invalidates everything it signed", () => {
    const oldKey = newPair(), newKey = newPair();
    process.env.CERT_PRIVATE_PEM = oldKey.privateKey;
    resetCertKeysForTests();
    const card = unitCardDrop("u-rot", "c1", "l1", { id: "unit-rot", title: "Rotation" });
    expect(verifyUnitCard(card)).toBe(true);

    process.env.CERT_PRIVATE_PEM = newKey.privateKey;
    resetCertKeysForTests();
    expect(checkUnitCard(card)).toEqual({ ok: false, reason: "UNKNOWN_KEY" }); // not trusted unless listed

    process.env.CERT_TRUSTED_KEYS_JSON = JSON.stringify([{ publicKey: oldKey.publicKey, status: "retired" }]);
    resetCertKeysForTests();
    expect(verifyUnitCard(card)).toBe(true);
    // leveling a card signed by the retired key re-signs it with the active one
    expect(activateCard(card, true).keyId).toBe(keyIdOf(newKey.publicKey));

    process.env.CERT_TRUSTED_KEYS_JSON = JSON.stringify([{ publicKey: oldKey.publicKey, status: "revoked" }]);
    resetCertKeysForTests();
    expect(checkUnitCard(card)).toEqual({ ok: false, reason: "KEY_REVOKED" });
  });

  it("a card signed by a registered school issuer verifies — the platform holds no key for it", () => {
    const school = newPair();
    process.env.CERT_TRUSTED_KEYS_JSON = JSON.stringify([{ publicKey: school.publicKey, issuer: "school:delhi-12", status: "active" }]);
    resetCertKeysForTests();
    const base = unitCardDrop("u-sch", "c1", "l1", { id: "unit-sch", title: "Photosynthesis" });
    const bySchool = signWith(base, school.privateKey, school.publicKey);
    expect(checkUnitCard(bySchool)).toEqual({ ok: true, keyId: keyIdOf(school.publicKey), issuer: "school:delhi-12" });
  });

  it("a card signed with a key the server does not know is invalid", () => {
    const attacker = newPair();
    const base = unitCardDrop("u-atk", "c1", "l1", { id: "unit-atk", title: "Algebra" });
    const forged = signWith(appendEvidence({ ...base, activationLevel: 10, mastery: 100, rarity: "epic" }, { k: "activate", at: 1, ok: true, lvl: 10, m: 100 }), attacker.privateKey, attacker.publicKey);
    expect(checkUnitCard(forged)).toEqual({ ok: false, reason: "UNKNOWN_KEY" });
  });
});

describe("evidence hash-chain", () => {
  it("every mutation is chained; editing the log or the state breaks verification", () => {
    let card = unitCardDrop("u-ev", "c1", "l1", { id: "unit-ev", title: "Chains" });
    card = activateCard(card, true, 1_000);
    card = activateCard(card, false, 2_000);
    expect(card.evidenceLog!.map((e) => e.k)).toEqual(["drop", "activate", "activate"]);
    expect(verifyUnitCard(card)).toBe(true);

    const rewritten = { ...card, evidenceLog: card.evidenceLog!.map((e, i) => i === 2 ? { ...e, ok: true } : e) };
    expect(checkUnitCard(rewritten)).toEqual({ ok: false, reason: "EVIDENCE_MISMATCH" });
    const dropped = { ...card, evidenceLog: card.evidenceLog!.slice(1) };
    expect(checkUnitCard(dropped)).toEqual({ ok: false, reason: "EVIDENCE_MISMATCH" });
  });

  it("long histories are trimmed to the last events and still verify", () => {
    let card = unitCardDrop("u-long", "c1", "l1", { id: "unit-long", title: "Long" });
    for (let i = 0; i < EVIDENCE_LOG_MAX + 10; i++) card = activateCard(card, i % 3 !== 0, 10_000 + i);
    expect(card.evidenceLog).toHaveLength(EVIDENCE_LOG_MAX);
    expect(verifyUnitCard(card)).toBe(true);
  });
});

describe("presentations bind a card to its holder", () => {
  it("valid for the owner's nonce; forwarded, expired, revoked or edited ones fail", () => {
    const revocations = memRevocationStore();
    const card = activateCard(unitCardDrop("u-own", "c1", "l1", { id: "unit-own", title: "Owned" }), true);
    expect(() => presentCard(card, { id: "someone-else", displayName: "X" })).toThrow(/NOT_CARD_OWNER/);
    const p = presentCard(card, { id: "u-own", displayName: "Asha" }, { nonce: "n-123", audience: "partner-co", now: 1_000_000 });
    expect(verifyPresentation(p, { nonce: "n-123", audience: "partner-co", now: 1_000_500 }, revocations)).toMatchObject({ valid: true, holder: { id: "u-own" } });
    expect(verifyPresentation(p, { nonce: "other", now: 1_000_500 }, revocations)).toEqual({ valid: false, reason: "NONCE_MISMATCH" });
    expect(verifyPresentation(p, { now: 1_000_000 + 11 * 60_000 }, revocations)).toEqual({ valid: false, reason: "EXPIRED" });
    expect(verifyPresentation({ ...p, holder: { id: "thief", displayName: "T" } }, { now: 1_000_500 }, revocations))
      .toEqual({ valid: false, reason: "PRESENTATION_BAD_SIGNATURE" });
    revocations.put({ cardId: card.id, revokedAt: 1, revokedBy: "t", reason: "proxy exam" });
    expect(verifyPresentation(p, { now: 1_000_500 }, revocations)).toEqual({ valid: false, reason: "CARD_REVOKED" });
  });
});

describe("pg persistence keeps signatures (no silent re-sign on restart)", () => {
  it("writes signature + evidence columns and hydrates the same signature back", async () => {
    const calls: { sql: string; params: unknown[] }[] = [];
    const q: Q = { async query(sql: string, params: unknown[] = []) { calls.push({ sql, params }); return { rows: [] }; } };
    const s = makeStores();
    wireWriteThrough(new PgWriter(q), s.store, s.courses, s.progress, s.packages, s.gamify, s.projects, s.programs, s.gates, s.artifacts, s.interests, s.exams, s.tracked, s.signals, s.packs, s.runs, s.books, s.units, s.cardStore, s.assemblies, s.tests, s.notes, s.spaces, s.certs, s.aiCalls, s.schools, s.classServer, s.tutor, s.heroes, s.quests, s.collection);
    const card = activateCard(unitCardDrop("u-pg", "c1", "l1", { id: "unit-pg", title: "PG" }), true);
    s.collection.add("u-pg", card);
    await new Promise((r) => setTimeout(r, 10));
    const ins = calls.find((c) => c.sql.startsWith("insert into unit_cards"))!;
    expect(ins.sql).toContain("signature");
    expect(ins.params).toContain(card.signature);
    expect(ins.params).toContain(card.evidenceHash);

    // hydrate the row as Postgres would return it (bigint → string, jsonb → object)
    const row = {
      user_id: "u-pg", unit_id: card.unitId, id: card.id, course_id: card.courseId, title: card.title, rarity: card.rarity,
      mastery: card.mastery, stability: card.stability, last_reviewed_at: null, art_svg: card.artSvg, dropped_from: card.droppedFrom,
      activation_level: card.activationLevel, failure_streak: card.failureStreak, resting_until: null, template_id: null,
      key_id: card.keyId, signature: card.signature, issued_at: String(card.issuedAt), evidence_hash: card.evidenceHash,
      evidence_log: card.evidenceLog, evidence_base: card.evidenceBase, integrity: null,
    };
    const q2: Q = { async query(sql: string) { return { rows: sql.includes("from unit_cards") ? [row] : [] }; } };
    const collection = memCollectionStore();
    await hydrate(q2, s.store, s.courses, s.progress, s.packages, s.gamify, s.projects, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, collection);
    const back = collection.byUnit("u-pg", card.unitId)!;
    expect(back.signature).toBe(card.signature);
    expect(back.integrity).toBeUndefined();
    expect(verifyUnitCard(back)).toBe(true);

    // a row edited in the database is flagged on load, not re-signed
    const collection2 = memCollectionStore();
    const q3: Q = { async query(sql: string) { return { rows: sql.includes("from unit_cards") ? [{ ...row, activation_level: 10 }] : [] }; } };
    await hydrate(q3, s.store, s.courses, s.progress, s.packages, s.gamify, s.projects, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, collection2);
    const edited = collection2.byUnit("u-pg", card.unitId)!;
    expect(edited.integrity).toBeTruthy();
    expect(edited.signature).toBe(card.signature);
  });
});

describe("card trust API", () => {
  const stores = makeStores();
  let server: Server;
  let base = "";
  let teacherToken = "", studentToken = "", otherToken = "", adminToken = "";
  let studentId = "", courseId = "";

  beforeAll(async () => {
    const teacher = register(stores.store, { region: "us", email: "trust-teacher@example.com", displayName: "Teacher", password: "pw-123456", birthYear: 1990 });
    const student = register(stores.store, { region: "us", email: "trust-student@example.com", displayName: "Asha", password: "pw-123456", birthYear: 2000 });
    const other = register(stores.store, { region: "us", email: "trust-other@example.com", displayName: "Other", password: "pw-123456", birthYear: 2000 });
    const admin = register(stores.store, { region: "us", email: "trust-admin@example.com", displayName: "Admin", password: "pw-123456", birthYear: 1985 });
    stores.store.putRole({ userId: teacher.id, kind: "teacher", scope: {} });
    stores.store.putRole({ userId: admin.id, kind: "platform_admin", scope: {} });
    studentId = student.id;
    teacherToken = issueSession(stores.store, teacher, "us", stores.schools).token;
    studentToken = issueSession(stores.store, student, "us", stores.schools).token;
    otherToken = issueSession(stores.store, other, "us", stores.schools).token;
    adminToken = issueSession(stores.store, admin, "us", stores.schools).token;
    courseId = createCourse(stores.courses, teacher.id, { title: "Science", region: "us" }).id;
    server = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    const address = server.address();
    base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
  });
  afterAll(async () => { await new Promise<void>((resolve) => server.close(() => resolve())); });

  const call = async (method: string, path: string, token?: string, body?: unknown) => {
    const r = await fetch(`${base}${path}`, {
      method,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: r.status, body: await r.json() as any };
  };
  const giveCard = (unitId: string) => {
    const card = activateCard(unitCardDrop(studentId, courseId, "lesson-1", { id: unitId, title: `Unit ${unitId}` }), true);
    stores.collection.add(studentId, card);
    return stores.collection.byUnit(studentId, unitId)!;
  };

  it("POST /verify/card refuses caller-supplied keys; self-signed forgeries are invalid", async () => {
    const card = giveCard("u-forge");
    const attacker = newPair();
    const forged = signWith({ ...card, activationLevel: 10 }, attacker.privateKey, attacker.publicKey);
    expect((await call("POST", "/verify/card", undefined, { card: forged, publicKey: attacker.publicKey })).status).toBe(400);
    const r = await call("POST", "/verify/card", undefined, { card: forged });
    expect(r.body).toMatchObject({ valid: false, status: "TAMPERED_OR_INVALID" });
    const ok = await call("GET", `/verify/card/${card.id}`);
    expect(ok.body).toMatchObject({ valid: true, status: "VERIFIED_AUTHENTIC", keyStatus: "active" });
    expect(ok.body.verifiableCredential.issuer.id).not.toContain("saitory.edu");
  });

  it("publishes the keyring for offline verifiers", async () => {
    const r = await call("GET", "/verify/keys");
    expect(r.body.keys.some((k: any) => k.status === "active" && k.issuer === "platform" && k.publicKey.includes("PUBLIC KEY"))).toBe(true);
  });

  it("revocation: only the course owner or a platform admin; then REVOKED everywhere", async () => {
    const card = giveCard("u-rev");
    expect((await call("POST", `/cards/${card.id}/revoke`, studentToken, { reason: "self" })).status).toBe(403);
    expect((await call("POST", `/cards/${card.id}/revoke`, teacherToken, { reason: "" })).status).toBe(400);
    expect((await call("POST", `/cards/${card.id}/revoke`, teacherToken, { reason: "exam taken by someone else" })).status).toBe(200);
    expect((await call("POST", `/cards/${card.id}/revoke`, adminToken, { reason: "again" })).status).toBe(409);
    const pub = await call("GET", `/verify/card/${card.id}`);
    expect(pub.body).toMatchObject({ valid: false, status: "REVOKED", reason: "CARD_REVOKED" });
    expect(JSON.stringify(pub.body)).not.toContain("someone else"); // the reason never goes public
    expect(pub.body.revocation).toEqual({ revokedAt: expect.any(Number) });
    const list = await call("GET", "/verify/revocations");
    expect(list.body.revocations).toContainEqual({ cardId: card.id, revokedAt: expect.any(Number) });
    expect(JSON.stringify(list.body)).not.toContain("someone else"); // reasons stay private
    expect((await call("POST", `/me/collection/${card.unitId}/review`, studentToken, { grade: 2 })).body.error).toBe("CARD_REVOKED");
    expect((await call("POST", `/cards/${card.id}/present`, studentToken, {})).status).toBe(409);
  });

  it("presentation: only the owner can create one; a verifier checks it with its nonce", async () => {
    const card = giveCard("u-pres");
    expect((await call("POST", `/cards/${card.id}/present`, otherToken, { nonce: "abc" })).status).toBe(403);
    const r = await call("POST", `/cards/${card.id}/present`, studentToken, { nonce: "abc", audience: "acme-hiring" });
    expect(r.status).toBe(200);
    const ok = await call("POST", "/verify/presentation", undefined, { presentation: r.body.presentation, nonce: "abc", audience: "acme-hiring" });
    expect(ok.body).toMatchObject({ valid: true, holder: { id: studentId, displayName: "Asha" } });
    const replay = await call("POST", "/verify/presentation", undefined, { presentation: r.body.presentation, nonce: "fresh-nonce" });
    expect(replay.body).toEqual({ valid: false, reason: "NONCE_MISMATCH" });
  });

  it("a flagged card cannot be used and is reissued only by a platform admin, with stated state", async () => {
    const card = giveCard("u-flag");
    stores.collection.replace(studentId, { ...card, activationLevel: 9 }); // edited without a signature
    const flagged = stores.collection.byUnit(studentId, "u-flag")!;
    expect(flagged.integrity?.reason).toBe("EVIDENCE_MISMATCH"); // the log no longer matches the edited level
    expect((await call("GET", `/verify/card/${card.id}`)).body).toMatchObject({ valid: false, reason: "INTEGRITY_EVIDENCE_MISMATCH" });
    expect((await call("POST", `/me/collection/u-flag/review`, studentToken, { grade: 3 })).body.error).toBe("CARD_INTEGRITY");
    expect((await call("POST", `/cards/${card.id}/reissue`, teacherToken, { activationLevel: 2, mastery: 10 })).status).toBe(403);
    expect((await call("POST", `/cards/${card.id}/reissue`, adminToken, {})).status).toBe(400);
    const re = await call("POST", `/cards/${card.id}/reissue`, adminToken, { activationLevel: 2, mastery: 10 });
    expect(re.status).toBe(200);
    expect(re.body.card.evidenceLog.at(-1)).toMatchObject({ k: "reissue", lvl: 2, m: 10 });
    expect((await call("GET", `/verify/card/${card.id}`)).body.valid).toBe(true);
  });

  it("reissue repairs a card whose evidence history itself was corrupted", async () => {
    const card = giveCard("u-chain");
    const brokenLog = card.evidenceLog!.map((e, i) => i === 0 ? { ...e, src: "edited-in-db" } : e);
    stores.collection.replace(studentId, { ...card, evidenceLog: brokenLog });
    expect(stores.collection.byUnit(studentId, "u-chain")!.integrity?.reason).toBe("EVIDENCE_MISMATCH");
    const re = await call("POST", `/cards/${card.id}/reissue`, adminToken, { activationLevel: 1, mastery: 0 });
    expect(re.status).toBe(200);
    expect(re.body.card.evidenceLog.map((e: any) => e.k)).toEqual(["reissue"]);
    expect((await call("GET", `/verify/card/${card.id}`)).body.valid).toBe(true);
  });
});

describe("CARD_LEGACY_SEAL persists the seal", () => {
  it("writes sealed legacy rows back to Postgres once write-through is wired", async () => {
    const { attachPg } = await import("../src/boot");
    const { join } = await import("node:path");
    const calls: { sql: string; params: unknown[] }[] = [];
    const legacy = { user_id: "u-legacy", unit_id: "unit-legacy", id: "legacy-1", course_id: "c1", title: "Old", rarity: "uncommon", mastery: 40, stability: 3,
      last_reviewed_at: null, art_svg: "<svg/>", dropped_from: "l1", activation_level: 5, failure_streak: 0, resting_until: null, template_id: null,
      key_id: null, signature: null, issued_at: null, evidence_hash: null, evidence_log: null, evidence_base: null, integrity: null };
    const q: Q = { async query(sql: string, params: unknown[] = []) { calls.push({ sql, params }); return { rows: sql.includes("from unit_cards") ? [legacy] : [] }; } };
    process.env.CARD_LEGACY_SEAL = "1";
    try {
      const s = makeStores();
      const { writer } = await attachPg(q, s, join(import.meta.dirname, "..", "migrations"));
      await writer.drain();
      const write = calls.find((c) => c.sql.startsWith("insert into unit_cards") && c.params.includes("legacy-1"));
      expect(write).toBeTruthy();
      expect(write!.params[16]).toBe(s.collection.byUnit("u-legacy", "unit-legacy")!.signature); // signature column
      expect(verifyUnitCard(s.collection.byUnit("u-legacy", "unit-legacy")!)).toBe(true);
    } finally { delete process.env.CARD_LEGACY_SEAL; }
  });
});
