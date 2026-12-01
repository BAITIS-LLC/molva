// pg-real — the Postgres mode against a REAL database (not the fake Q of pg.test.ts).
//
//   PG_TEST_URL=postgres://postgres@localhost:55432/saitory_pg_test?host=/tmp npx vitest run test/pg-real.test.ts
//
// Skipped without PG_TEST_URL. ⚠ The database at PG_TEST_URL is WIPED (schema
// public is dropped) — point it at a throw-away database only.
//
// Scenario (synthetic data only): boot exactly like main.ts (migrate → hydrate →
// write-through), drive a full school day over HTTP, drain the writer, stop the
// server; boot a SECOND instance on the same database (migrate must apply
// nothing, hydrate must bring everything back) and compare what the API shows.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { apiFor, attachPg, makeStores, type Stores } from "../src/boot";
import { serverIdentity } from "../src/classerver";
import { signPackage } from "../src/teacher";
import { correctIndex } from "../src/raid";
import type { PgWriter, Q } from "../src/pg";

const URL_ = process.env.PG_TEST_URL;
const MIG = path.join(import.meta.dirname, "..", "migrations");
process.env.RATE_LIMIT_PER_MIN = "5000";
process.env.MEDIA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "pg-real-media-"));
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(2048, 3)]); // synthetic EBML header + filler

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const pubPem = publicKey.export({ type: "spki", format: "pem" }) as string;
const privPem = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
const keyId = signPackage({ packageUri: "x", manifest: {} }, privPem, pubPem).keyId;
const identity = serverIdentity();

interface Inst { srv: Server; base: string; S: Stores; w: PgWriter; pool: Q & { end(): Promise<void> }; applied: string[]; errors: string[] }
const boot = async (): Promise<Inst> => {
  const { Pool } = await import("pg");
  const { installPgTypeParsers } = await import("../src/pg");
  await installPgTypeParsers();
  const pool = new Pool({ connectionString: URL_ ?? "" }) as unknown as Inst["pool"];
  const S = makeStores(), errors: string[] = [];
  const { applied, writer } = await attachPg(pool, S, MIG, (e, sql) => errors.push(`${(e as Error).message} :: ${sql.slice(0, 120)}`));
  const srv = apiFor(S, { [keyId]: pubPem }, identity).listen(0);
  await new Promise((r) => srv.once("listening", r));
  return { srv, base: `http://127.0.0.1:${(srv.address() as { port: number }).port}`, S, w: writer, pool, applied, errors };
};
const stop = async (i: Inst) => {
  await i.w.drain();
  await new Promise((r) => i.srv.close(r));
  await i.pool.end();
};

let I: Inst;
const req = async (m: string, p: string, b?: unknown, t?: string) => {
  const r = await fetch(I.base + p, { method: m, headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: b === undefined ? null : JSON.stringify(b) });
  const text = await r.text();
  let body: any; try { body = JSON.parse(text); } catch { body = text; }
  return { status: r.status, body };
};
const ok = async (m: string, p: string, b?: unknown, t?: string, want = [200, 201]) => {
  const r = await req(m, p, b, t);
  if (!want.includes(r.status)) throw new Error(`${m} ${p} → ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
};
const login = async (email: string) => (await ok("POST", "/auth/login", { region: "in", email, password: "pw-123456" })).token as string;
const reg = async (email: string) => {
  const u = await ok("POST", "/auth/register", { region: "in", email, displayName: "Adult", password: "pw-123456", birthYear: 1985 });
  return { userId: u.user.id as string, token: await login(email) };
};

const MOMENTS = [
  { id: "m1", atSec: 60, kind: "question", prompt: "2+2?", options: ["3", "4"], correct: 1 },
  { id: "m2", atSec: 240, kind: "keyword", prompt: "Pick the keyword", options: ["orbit", "sugar"], correct: 0 },
];

describe.skipIf(!URL_)("Postgres mode on a real database (PG_TEST_URL)", () => {
  // ids collected while driving the scenario
  const W: Record<string, any> = {};

  beforeAll(async () => {
    const { Pool } = await import("pg");
    const c = new Pool({ connectionString: URL_ ?? "" }) as unknown as Inst["pool"];
    await c.query("drop schema if exists public cascade; create schema public;");
    await c.end();
    I = await boot();
  }, 60_000);
  afterAll(async () => { if (I?.srv.listening) await stop(I); });

  it("first boot applies every migration exactly once", () => {
    const files = fs.readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort();
    expect(I.applied).toEqual(files);
  });

  it("full school scenario over HTTP; every write lands without a pg error", async () => {
    // people + school
    const admin = await reg("admin@pgreal.test");
    I.S.store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} }); // ops bootstrap (seed)
    const school = (await ok("POST", "/schools", { name: "Synthetic School", region: "in" }, admin.token)).school;
    await ok("PUT", `/schools/${school.id}/reminder-policy`, { policy: { quietFrom: "00:00", quietTo: "00:00" } }, admin.token); // never quiet
    const teacher = await reg("teacher@pgreal.test");
    I.S.store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId: school.id } });

    // course: create, publish, sections, gate, exam
    const course = (await ok("POST", "/courses", { title: "Orbits", description: "Synthetic", region: "in" }, teacher.token)).course;
    const pub = (await ok("POST", `/courses/${course.id}/publish`, { lessons: [
      { title: "L1", durationSec: 600, packageUri: "pkg://1" }, { title: "L2", durationSec: 300, packageUri: "pkg://2" }, { title: "L3", durationSec: 300, packageUri: "pkg://3" },
    ] }, teacher.token)).course;
    const [l1, l2, l3] = pub.lessons.map((l: any) => l.id as string);
    const sec1 = (await ok("POST", `/courses/${course.id}/sections`, { title: "Part 1" }, teacher.token)).section;
    const sec2 = (await ok("POST", `/courses/${course.id}/sections`, { title: "Part 2" }, teacher.token)).section;
    await ok("POST", `/courses/${course.id}/sections/${sec1.id}/lessons/${l1}`, undefined, teacher.token);
    await ok("POST", `/courses/${course.id}/sections/${sec2.id}/lessons/${l2}`, undefined, teacher.token);
    await ok("POST", `/courses/${course.id}/sections/${sec2.id}/lessons/${l3}`, undefined, teacher.token);
    const gate = (await ok("POST", `/courses/${course.id}/gates`, { afterSectionId: sec1.id, title: "Checkpoint", requires: {} }, teacher.token)).gate;
    const exam = (await ok("POST", `/courses/${course.id}/exams`, { title: "Final", passScore: 5, criteria: [{ id: "c1", label: "Orbits", max: 10 }] }, teacher.token)).exam;

    // signed package with moments for L1 + lesson video
    const manifest = { moments: MOMENTS };
    const s = signPackage({ packageUri: "pkg://1", manifest }, privPem, pubPem);
    await ok("POST", `/courses/${course.id}/packages`, { packageUri: "pkg://1", manifest, lessonId: l1, ...s }, teacher.token);
    const vid = await fetch(`${I.base}/courses/${course.id}/lessons/${l1}/video`, { method: "POST", headers: { authorization: `Bearer ${teacher.token}` }, body: WEBM });
    expect(vid.status).toBe(201);

    // class, roster, consents, activation
    const cls = (await ok("POST", `/schools/${school.id}/classes`, { name: "7A", teacherIds: [teacher.userId], courseIds: [course.id] }, admin.token)).class;
    const mkStu = async (alias: string) => {
      const st = (await ok("POST", `/schools/${school.id}/roster`, { students: [{ alias, ageBand: 13, classId: cls.id }] }, admin.token)).students[0];
      await ok("POST", `/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token);
      await ok("POST", "/auth/activate", { code: st.code, password: "pw-123456" });
      return { userId: st.userId as string, email: `st-${st.userId}@school.local`, token: await login(`st-${st.userId}@school.local`) };
    };
    const s1 = await mkStu("Asha"), s2 = await mkStu("Ravi");

    // enrol (class courses enrol lazily on auth; the explicit call must be idempotent too)
    await ok("POST", `/courses/${course.id}/enroll`, undefined, s1.token);
    await ok("GET", "/enrollments", undefined, s2.token);

    // moments + progress
    await ok("POST", "/progress", { courseId: course.id, lessonId: l1, state: "started", positionSec: 30 }, s1.token);
    expect((await ok("POST", `/courses/${course.id}/lessons/${l1}/moments/m1`, { answer: 1 }, s1.token)).correct).toBe(true);
    await ok("POST", `/courses/${course.id}/lessons/${l1}/moments/m2`, { answer: 0 }, s1.token);
    await ok("POST", "/progress", { courseId: course.id, lessonId: l1, state: "watched", positionSec: 600 }, s1.token);

    // gate submission + review, exam attempt
    const sub = (await ok("POST", `/gates/${gate.id}/submissions`, { artifactUri: "link://synthetic" }, s1.token)).submission;
    await ok("POST", `/gate-submissions/${sub.id}/review`, { accept: true, note: "ok" }, teacher.token);
    await ok("POST", `/exams/${exam.id}/attempts`, { userId: s1.userId, scores: { c1: 8 } }, teacher.token);

    // team, room phrase, raid turn
    await ok("POST", `/schools/${school.id}/classes/${cls.id}/teams`, { name: "Tigers", memberUserIds: [s1.userId, s2.userId] }, teacher.token);
    await ok("POST", "/me/room/chat", { courseId: course.id, lessonId: l1, phraseId: "clap" }, s1.token);
    const raid = (await ok("POST", `/schools/${school.id}/classes/${cls.id}/raids`, { courseId: course.id, creatureId: "manticore", title: "Orbit Manticore", usePool: false,
      questions: [{ prompt: "1+1", options: ["1", "2", "3"], correct: 1 }, { prompt: "2+2", options: ["4", "5"], correct: 0 }] }, teacher.token)).raid;
    await ok("POST", `/me/raids/${raid.id}/role`, { role: "guardian" }, s1.token);
    const q = (await ok("POST", `/me/raids/${raid.id}/question`, { action: "attack" }, s1.token)).question;
    const def = I.S.dungeons.raids.raidById(raid.id)!;
    const hit = await ok("POST", `/me/raids/${raid.id}/answer`, { qid: q.id, answer: correctIndex(raid.id, def.questions.find((x) => x.id === q.id)!) }, s1.token);
    expect(hit.correct).toBe(true);
    await ok("GET", `/me/raids/${raid.id}`, undefined, s2.token); // Ravi joins the party

    // homework: from the course (auto) + own task (submit → accept → item)
    const hwBase = `/schools/${school.id}/classes/${cls.id}/homework`;
    const hwL = (await ok("POST", hwBase, { kind: "lesson", courseId: course.id, lessonId: l1, dueAt: "2099-12-31", reward: "shield" }, teacher.token)).assignment;
    const hwC = (await ok("POST", hwBase, { kind: "custom", title: "Moon diary", text: "Draw the moon for 3 nights.", dueAt: "2099-12-31", reward: "potion" }, teacher.token)).assignment;
    await ok("POST", `/me/homework/${hwC.id}/submit`, { text: "Night 1: half moon" }, s1.token);
    await ok("POST", `${hwBase}/${hwC.id}/review`, { userId: s1.userId, decision: "accept" }, teacher.token);
    await ok("GET", "/me/homework", undefined, s1.token); // statuses → items minted once

    // hero gear: starter kit on first read, a loadout change
    await ok("GET", "/me/hero/gear", undefined, s1.token);
    await ok("PUT", "/me/hero/gear", { slot: "head", itemId: null }, s1.token);

    Object.assign(W, { admin, teacher, school, cls, course, l1, l2, l3, sec1, sec2, gate, exam, s1, s2, raid, hwL, hwC, hwBase });
    await I.w.drain();
    expect(I.errors).toEqual([]);
    expect(I.w.errors).toBe(0);
  }, 60_000);

  /** what the API shows — compared before and after the restart */
  const snapshot = async () => {
    const { admin, teacher, school, cls, course, l1, s1, s2, raid, hwBase, hwC } = W;
    const strip = (x: any) => JSON.parse(JSON.stringify(x, (k, v) => {
      if (k === "serverNow") return undefined;
      if (k === "videoUrl" && typeof v === "string") return v.replace(/\?.*$/, "");
      return v;
    }));
    const play = await ok("GET", `/courses/${course.id}/lessons/${l1}/play`, undefined, s1.token);
    return strip({
      roster: await ok("GET", `/schools/${school.id}/roster`, undefined, admin.token),
      myClasses: await ok("GET", "/me/classes", undefined, s1.token),
      course: await ok("GET", `/courses/${course.id}`, undefined, s1.token),
      sections: await ok("GET", `/courses/${course.id}/sections`, undefined, s1.token),
      gates: await ok("GET", `/courses/${course.id}/gates`, undefined, s1.token),
      exams: await ok("GET", `/courses/${course.id}/exams`, undefined, s1.token),
      enrollments: await ok("GET", "/enrollments", undefined, s1.token),
      play,
      videos: await ok("GET", `/courses/${course.id}/videos`, undefined, teacher.token),
      gamify: await ok("GET", "/gamify", undefined, s1.token),
      room: await ok("GET", `/me/room?courseId=${course.id}&lessonId=${l1}`, undefined, s2.token),
      raids: await ok("GET", "/me/raids", undefined, s1.token),
      raid: await ok("GET", `/me/raids/${raid.id}`, undefined, s1.token),
      raidTeacher: await ok("GET", `/schools/${school.id}/classes/${cls.id}/raids`, undefined, teacher.token),
      homework: await ok("GET", "/me/homework", undefined, s1.token),
      hwTeacher: await ok("GET", hwBase, undefined, teacher.token),
      hwOne: await ok("GET", `${hwBase}/${hwC.id}`, undefined, teacher.token),
      gear: await ok("GET", "/me/hero/gear", undefined, s1.token),
    });
  };

  it("restart: a second instance on the same database hydrates everything back", async () => {
    const before = await snapshot();
    // sanity on the "before" picture — the scenario really produced state
    expect(before.roster.students ?? before.roster.roster).toHaveLength(2);
    expect(before.play.moments).toHaveLength(2);
    expect(before.play.manifest.videoUrl).toMatch(/^\/media\//);
    expect(before.gates.gates[0].mySubmission.status).toBe("accepted");
    expect(before.exams.exams[0].myAttempt.passed).toBe(true);
    expect(before.raid.boss.hp).toBeLessThan(before.raid.boss.hpMax);
    expect(before.room.messages.length).toBeGreaterThanOrEqual(1);
    await I.w.drain();
    expect(I.errors).toEqual([]);
    await stop(I);

    I = await boot();
    expect(I.applied).toEqual([]); // nothing re-applied
    // old tokens still work (sessions persisted), and passwords too
    expect((await req("GET", "/me/hero/gear", undefined, W.s1.token)).status).toBe(200);
    expect(await login(W.s2.email)).toBeTruthy();
    const after = await snapshot();
    expect(after).toEqual(before);
    // the video file still streams through a freshly signed URL
    const play = await ok("GET", `/courses/${W.course.id}/lessons/${W.l1}/play`, undefined, W.s1.token);
    const v = await fetch(I.base + play.manifest.videoUrl);
    expect(v.status).toBe(200);
    expect(Buffer.from(await v.arrayBuffer()).equals(WEBM)).toBe(true);
    // the restarted instance keeps writing
    await ok("POST", "/me/room/chat", { courseId: W.course.id, lessonId: W.l1, phraseId: "help_this" }, W.s2.token);
    await I.w.drain();
    expect(I.errors).toEqual([]);
  }, 60_000);
});
