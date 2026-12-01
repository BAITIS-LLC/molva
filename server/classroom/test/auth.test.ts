import { describe, expect, it } from "vitest";
import { hashPassword, isUnder18, login, publicUser, register, sanitizeRoles, verifyPassword } from "../src/auth";
import { memStore } from "../src/store";
import { memSchoolStore } from "../src/schools";

const ADULT = { region: "us" as const, email: "a@b.c", displayName: "A", password: "pw123456", birthYear: 1990 };

describe("auth (реш. 246: adults-only 18+)", () => {
  it("scrypt hash round-trips; wrong password fails", () => {
    const h = hashPassword("pw");
    expect(verifyPassword("pw", h)).toBe(true);
    expect(verifyPassword("nope", h)).toBe(false);
    expect(verifyPassword("x", "garbage")).toBe(false);
  });

  it("register: birthdate required; <18 ⇒ AGE_RESTRICTED and NOTHING persists", () => {
    const s = memStore();
    register(s, ADULT);
    expect(s.userByEmail("us", "a@b.c")?.status).toBe("active");
    expect(s.activeConsents(s.userByEmail("us", "a@b.c")!.id, "tos").length).toBe(1);
    // 🔴 no birthdate at all
    expect(() => register(s, { ...ADULT, email: "x@b.c", birthYear: null })).toThrow("AGE_RESTRICTED");
    // 🔴 exactly under 18
    const y = new Date().getUTCFullYear() - 17;
    expect(() => register(s, { ...ADULT, email: "y@b.c", birthYear: y })).toThrow("AGE_RESTRICTED");
    // 🔴 edge: turned 18 this month passes; turning 18 next month fails
    const d = new Date();
    register(s, { ...ADULT, email: "edge@b.c", birthYear: d.getUTCFullYear() - 18, birthMonth: d.getUTCMonth() + 1 });
    expect(() => register(s, { ...ADULT, email: "edge2@b.c", birthYear: d.getUTCFullYear() - 18, birthMonth: d.getUTCMonth() + 2 })).toThrow("AGE_RESTRICTED");
    // nothing was persisted for the rejects
    expect(s.userByEmail("us", "x@b.c")).toBeUndefined();
    expect(s.userByEmail("us", "y@b.c")).toBeUndefined();
  });

  it("isUnder18 boundary", () => {
    const now = new Date("2026-10-21").getTime();
    expect(isUnder18(null, null, now)).toBe(true);          // unknown ⇒ refuse (fail-closed)
    expect(isUnder18(2008, 11, now)).toBe(true);            // turns 18 in Nov 2026
    expect(isUnder18(2008, 10, now)).toBe(false);           // 18 in Oct 2026
    expect(isUnder18(2008, 9, now)).toBe(false);            // already 18
    expect(isUnder18(2007, null, now)).toBe(false);         // Dec 2007 ⇒ 18 already
  });

  it("sanitizeRoles: student and parent self-assign; teacher → teacher_pending; admin roles rejected", () => {
    expect(sanitizeRoles(undefined)).toEqual(["student"]);
    expect(sanitizeRoles(["teacher"])).toEqual(["teacher_pending"]);
    expect(sanitizeRoles(["parent"])).toEqual(["parent"]);
    expect(() => sanitizeRoles(["school_admin"])).toThrow("ROLE_FORBIDDEN");
    expect(() => sanitizeRoles(["nope" as never])).toThrow("ROLE_UNKNOWN");
  });

  it("login: wrong password / unknown email ⇒ BAD_CREDENTIALS; disabled ⇒ ACCOUNT_DISABLED", () => {
    const s = memStore();
    const u = register(s, ADULT);
    expect(() => login(s, "us", "a@b.c", "wrong", memSchoolStore())).toThrow("BAD_CREDENTIALS");
    expect(() => login(s, "us", "ghost@b.c", "pw", memSchoolStore())).toThrow("BAD_CREDENTIALS");
    const { token } = login(s, "us", "a@b.c", "pw123456", memSchoolStore());
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    u.status = "disabled"; s.updateUser(u);
    expect(() => login(s, "us", "a@b.c", "pw123456", memSchoolStore())).toThrow("ACCOUNT_DISABLED");
  });

  it("publicUser never leaks passwordHash; private fields only for self", () => {
    const u = register(memStore(), ADULT);
    const pub = publicUser(u, false) as Record<string, unknown>;
    expect(pub.passwordHash).toBeUndefined();
    expect(pub.email).toBeUndefined();
    expect((publicUser(u, true) as Record<string, unknown>).email).toBe("a@b.c");
  });
});
