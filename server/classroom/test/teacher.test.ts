import { describe, expect, it } from "vitest";
import crypto from "node:crypto";
import { createCourse, enroll, memCourseStore, publishCourse } from "../src/courses";
import { memPackageStore, signPackage, teacherDashboard, verifyPackage, canonicalize } from "../src/teacher";
import { register } from "../src/auth";
import { memStore } from "../src/store";

const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
const priv = privateKey.export({ format: "pem", type: "pkcs8" }).toString();
const pub = publicKey.export({ format: "pem", type: "spki" }).toString();
const otherPub = crypto.generateKeyPairSync("ed25519").publicKey.export({ format: "pem", type: "spki" }).toString();
const keyring = (pem: string) => ({ [crypto.createHash("sha256").update(pem).digest("hex").slice(0, 16)]: pem });

describe("teacher dashboard + Ed25519 packages", () => {
  it("aggregates own courses with enrollment counts", () => {
    const users = memStore(), cs = memCourseStore();
    const t = register(users, { region: "in", email: "t@t.c", displayName: "T", password: "pw123456", birthYear: 1990 });
    const s = register(users, { region: "in", email: "s@t.c", displayName: "S", password: "pw123456", birthYear: 1990 });
    const c = createCourse(cs, t.id, { title: "C", region: "in" });
    createCourse(cs, t.id, { title: "Draft", region: "in" });
    publishCourse(cs, c, [{ title: "L1", durationSec: 60, packageUri: "p" }]);
    enroll(cs, s.id, c.id, s.regionCode);
    const d = teacherDashboard(cs, t.id);
    expect(d.published).toBe(1);
    expect(d.drafts).toBe(1);
    expect(d.courses.find((x) => x.title === "C")!.enrollments).toBe(1);
  });

  it("🔴 Ed25519: valid passes; forged sig, wrong key, mutated field all reject", () => {
    const manifest = { title: "L1", durationSec: 60, chapters: [{ at: 0, t: "Intro" }] };
    const { keyId, signature } = signPackage({ packageUri: "pkg://s/1", manifest }, priv, pub);
    const keys = keyring(pub);
    expect(verifyPackage({ packageUri: "pkg://s/1", manifest, keyId, signature }, keys)).toBe(true);
    // forged signature
    const forged = signature.endsWith("0") ? signature.slice(0, -1) + "1" : signature.slice(0, -1) + "0";
    expect(verifyPackage({ packageUri: "pkg://s/1", manifest, keyId, signature: forged }, keys)).toBe(false);
    // key the classroom doesn't hold (forgery impossible without the private key)
    expect(verifyPackage({ packageUri: "pkg://s/1", manifest, keyId, signature }, keyring(otherPub))).toBe(false);
    // mutated manifest field → signature no longer covers it
    expect(verifyPackage({ packageUri: "pkg://s/1", manifest: { ...manifest, durationSec: 999 }, keyId, signature }, keys)).toBe(false);
    // mutated packageUri → reject
    expect(verifyPackage({ packageUri: "pkg://evil/1", manifest, keyId, signature }, keys)).toBe(false);
    // malformed signature never throws
    expect(verifyPackage({ packageUri: "pkg://s/1", manifest, keyId, signature: "ff" }, keys)).toBe(false);
    memPackageStore();
  });

  it("canonicalize sorts keys so both sides sign identical bytes", () => {
    expect(canonicalize({ b: 1, a: { d: 2, c: 3 } })).toBe(canonicalize({ a: { c: 3, d: 2 }, b: 1 }));
  });
});
