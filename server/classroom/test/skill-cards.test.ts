import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import type { Server } from "node:http";
import { resetCertKeysForTests } from "../src/cert";
import { signExternally, type DelegationBody, type SkillAttestationBody } from "../src/skill-cards";
import { makeStores, apiFor } from "../src/boot";
import { register, issueSession } from "../src/auth";
import { createCourse } from "../src/courses";
import { serverIdentity } from "../src/classerver";

const pair = () => crypto.generateKeyPairSync("ed25519", {
  publicKeyEncoding: { format: "pem", type: "spki" }, privateKeyEncoding: { format: "pem", type: "pkcs8" },
});
const school = pair();
const savedTrusted = process.env.CERT_TRUSTED_KEYS_JSON;

describe("skill cards API", () => {
  let stores: ReturnType<typeof makeStores>;
  let server: Server;
  let base = "";
  let authorTok = "", examinerTok = "", studentTok = "", otherTeacherTok = "";
  let authorId = "", examinerId = "", studentId = "", student2Id = "", courseId = "", skillId = "";
  const authorKey = pair(), examinerKey = pair(), strangerKey = pair();

  beforeAll(async () => {
    // a certified school's issuing station is trusted through the keyring
    process.env.CERT_TRUSTED_KEYS_JSON = JSON.stringify([{ publicKey: school.publicKey, issuer: "school:pune-7", status: "active" }]);
    resetCertKeysForTests();
    stores = makeStores();
    const mk = (email: string, name: string, birthYear: number) => register(stores.store, { region: "in", email, displayName: name, password: "pw-123456", birthYear });
    const author = mk("sk-author@example.com", "Author", 1985);
    const examiner = mk("sk-examiner@example.com", "Examiner", 1988);
    const other = mk("sk-other@example.com", "Other Teacher", 1990);
    const student = mk("sk-student@example.com", "Asha", 2001);
    const student2 = mk("sk-student2@example.com", "Ravi", 2001);
    for (const u of [author, examiner, other]) stores.store.putRole({ userId: u.id, kind: "teacher", scope: {} });
    authorId = author.id; examinerId = examiner.id; studentId = student.id; student2Id = student2.id;
    const tok = (u: typeof author) => issueSession(stores.store, u, "in", stores.schools).token;
    authorTok = tok(author); examinerTok = tok(examiner); studentTok = tok(student); otherTeacherTok = tok(other);
    courseId = createCourse(stores.courses, author.id, { title: "Unreal Engine Basics", region: "in" }).id;
    server = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
    await new Promise<void>((r) => server.once("listening", () => r()));
    const a = server.address();
    base = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
  });
  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    if (savedTrusted === undefined) delete process.env.CERT_TRUSTED_KEYS_JSON; else process.env.CERT_TRUSTED_KEYS_JSON = savedTrusted;
    resetCertKeysForTests();
  });
  afterEach(() => undefined);

  const call = async (method: string, path: string, token?: string, body?: unknown) => {
    const r = await fetch(`${base}${path}`, {
      method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: r.status, body: await r.json() as any };
  };
  const body = (tier: SkillAttestationBody["tier"], issuer: string, extra: Partial<SkillAttestationBody> = {}): SkillAttestationBody => ({
    type: "SkillAttestation", v: 1, tier, skillDefId: skillId, subjectUserId: studentId, issuer,
    value: 3_800, environment: "Unreal 5.4, template A", at: Date.now(), ...extra,
  });
  const video = "a".repeat(64);

  it("only the course author defines a skill, with ordered thresholds", async () => {
    const def = {
      courseId, title: "Place and light a scene", kind: "engine_action", metric: "time_ms", direction: "lower",
      standardTask: "Place 5 given props and set up three-point lighting in the template level.",
      environment: "Unreal 5.4, template A", thresholds: { bronze: 9_000, silver: 6_000, gold: 4_000 },
    };
    expect((await call("POST", "/skills", otherTeacherTok, def)).status).toBe(403);
    expect((await call("POST", "/skills", authorTok, { ...def, thresholds: { bronze: 1, silver: 2, gold: 3 } })).status).toBe(400);
    const r = await call("POST", "/skills", authorTok, def);
    expect(r.status).toBe(201);
    skillId = r.body.skill.id;
  });

  it("tier 1: measurement by the course staff, compared on the same hardware class", async () => {
    expect((await call("POST", `/skills/${skillId}/measure`, studentTok, { userId: studentId, value: 1, hardwareClass: "lab-i3" })).status).toBe(403);
    const r = await call("POST", `/skills/${skillId}/measure`, authorTok, { userId: studentId, value: 5_000, hardwareClass: "lab-i3" });
    expect(r.status).toBe(201);
    expect(r.body.card).toMatchObject({ highestTier: "measured", medal: "silver", freshness: "fresh", valid: true });
    await call("POST", `/skills/${skillId}/measure`, authorTok, { userId: student2Id, value: 7_000, hardwareClass: "lab-i3" });
    await call("POST", `/skills/${skillId}/measure`, authorTok, { userId: student2Id, value: 1_000, hardwareClass: "gaming-rtx" });
    const mine = await call("GET", "/me/skills", studentTok);
    // beats the only peer on the SAME hardware; the fast gaming-PC result is not compared
    expect(mine.body.cards[0].percentileOnSameHardware).toBe(100);
  });

  it("tier 2: a school station attests offline with a video hash; a stranger's key or no video fails", async () => {
    const forged = signExternally(body("school_verified", "school:pune-7", { videoSha256: video }), strangerKey.privateKey, strangerKey.publicKey);
    expect((await call("POST", `/skills/${skillId}/attestations`, studentTok, { attestation: forged })).body.reason).toBe("UNKNOWN_KEY");
    const noVideo = signExternally(body("school_verified", "school:pune-7"), school.privateKey, school.publicKey);
    expect((await call("POST", `/skills/${skillId}/attestations`, studentTok, { attestation: noVideo })).body.reason).toBe("VIDEO_HASH_REQUIRED");
    const ok = signExternally(body("school_verified", "school:pune-7", { videoSha256: video }), school.privateKey, school.publicKey);
    const r = await call("POST", `/skills/${skillId}/attestations`, studentTok, { attestation: ok });
    expect(r.status).toBe(201);
    expect(r.body.card.highestTier).toBe("school_verified");
    expect((await call("POST", `/skills/${skillId}/attestations`, studentTok, { attestation: ok })).status).toBe(409);
  });

  it("tier 3: an examiner needs the author's delegation; tier 4: only the author's own key", async () => {
    expect((await call("POST", "/me/signing-keys", studentTok, { publicKey: authorKey.publicKey })).status).toBe(403);
    expect((await call("POST", "/me/signing-keys", authorTok, { publicKey: authorKey.publicKey, label: "laptop" })).status).toBe(201);
    expect((await call("POST", "/me/signing-keys", examinerTok, { publicKey: examinerKey.publicKey })).status).toBe(201);
    expect((await call("POST", "/me/signing-keys", examinerTok, { publicKey: authorKey.publicKey })).status).toBe(409);

    const noDelegation = signExternally(body("examiner", `user:${examinerId}`), examinerKey.privateKey, examinerKey.publicKey);
    expect((await call("POST", `/skills/${skillId}/attestations`, examinerTok, { attestation: noDelegation })).body.reason).toBe("DELEGATION_REQUIRED");
    const now = Date.now();
    const dBody: DelegationBody = { type: "ExaminerDelegation", v: 1, authorUserId: authorId, examinerUserId: examinerId, scope: { courseId }, validFrom: now - 1000, validUntil: now + 86_400_000 };
    // a delegation the examiner signed for themselves is worthless
    const selfDelegated = signExternally(body("examiner", `user:${examinerId}`, { delegation: signExternally(dBody, examinerKey.privateKey, examinerKey.publicKey) }), examinerKey.privateKey, examinerKey.publicKey);
    expect((await call("POST", `/skills/${skillId}/attestations`, examinerTok, { attestation: selfDelegated })).body.reason).toBe("DELEGATION_NOT_BY_AUTHOR");
    const delegation = signExternally(dBody, authorKey.privateKey, authorKey.publicKey);
    const exam = signExternally(body("examiner", `user:${examinerId}`, { delegation, value: 3_500 }), examinerKey.privateKey, examinerKey.publicKey);
    const r = await call("POST", `/skills/${skillId}/attestations`, examinerTok, { attestation: exam });
    expect(r.status).toBe(201);
    expect(r.body.card).toMatchObject({ highestTier: "examiner", medal: "gold" });

    // the examiner cannot claim the author tier
    const fakeAuthor = signExternally(body("author", `user:${examinerId}`), examinerKey.privateKey, examinerKey.publicKey);
    expect((await call("POST", `/skills/${skillId}/attestations`, examinerTok, { attestation: fakeAuthor })).body.reason).toBe("NOT_SKILL_AUTHOR");
    const byAuthor = signExternally(body("author", `user:${authorId}`), authorKey.privateKey, authorKey.publicKey);
    const r2 = await call("POST", `/skills/${skillId}/attestations`, authorTok, { attestation: byAuthor });
    expect(r2.body.card.highestTier).toBe("author");
  });

  it("public verification lists every attestation; revoking a personal key invalidates what it signed", async () => {
    const mine = (await call("GET", "/me/skills", studentTok)).body.cards[0];
    const pub = await call("GET", `/verify/skill/${mine.cardId}`);
    expect(pub.body.attestations.map((a: any) => a.tier)).toEqual(["measured", "school_verified", "examiner", "author"]);
    expect(pub.body.attestations.every((a: any) => a.valid)).toBe(true);
    const keys = (await call("GET", "/verify/keys")).body.personalKeys;
    expect(keys.some((k: any) => k.issuer === `user:${authorId}`)).toBe(true);

    const authorKeys = (await call("GET", "/me/signing-keys", authorTok)).body.keys;
    expect((await call("POST", `/me/signing-keys/${authorKeys[0].keyId}/revoke`, authorTok, {})).status).toBe(200);
    const after = await call("GET", `/verify/skill/${mine.cardId}`);
    // author tier gone, and the examiner's delegation was signed by that key too
    expect(after.body.highestTier).toBe("school_verified");
    expect(after.body.attestations.find((a: any) => a.tier === "examiner").reason).toBe("DELEGATION_PERSONAL_KEY_REVOKED");
  });

  it("the course author can revoke a skill card", async () => {
    const mine = (await call("GET", "/me/skills", studentTok)).body.cards[0];
    expect((await call("POST", `/cards/${mine.cardId}/revoke`, otherTeacherTok, { reason: "proxy at exam" })).status).toBe(403);
    expect((await call("POST", `/cards/${mine.cardId}/revoke`, authorTok, { reason: "proxy at exam" })).status).toBe(200);
    expect((await call("GET", `/verify/skill/${mine.cardId}`)).body).toMatchObject({ valid: false, revoked: true });
  });
});
