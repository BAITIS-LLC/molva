import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { makeStores, apiFor } from "../src/boot";
import { serverIdentity } from "../src/classerver";

const stores = makeStores();
let srv: Server;
let port = 0;
const req = (method: string, path: string, body?: unknown, token?: string) =>
  fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

async function account(email: string) {
  const registered = (await (await req("POST", "/auth/register", {
    region: "eu", email, displayName: email.split("@")[0], password: "password123", birthYear: 1992,
  })).json()) as { user: { id: string } };
  const logged = (await (await req("POST", "/auth/login", { region: "eu", email, password: "password123" })).json()) as { token: string };
  return { id: registered.user.id, token: logged.token };
}

beforeAll(async () => {
  process.env.RATE_LIMIT_PER_MIN = "5000";
  srv = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv?.close());

describe("security regressions", () => {
  it("LES-001 course importer is teacher-only and does not roster the owner", async () => {
    expect((await req("POST", "/course-importer/commit", { rawContent: "# x\n## Модуль 1\nТекст", sourceFormat: "markdown", customCourseTitle: "QA-ANON" })).status).toBe(401);
    expect((await req("POST", "/course-importer/preview", { presetId: "stepik-python-algorithms" })).status).toBe(401);
    expect((await req("GET", "/course-importer/presets")).status).toBe(401);

    const student = await account("student-import@example.com");
    expect((await req("POST", "/course-importer/commit", { presetId: "stepik-python-algorithms" }, student.token)).status).toBe(403);
    expect((await req("GET", "/course-importer/presets", undefined, student.token)).status).toBe(403);

    const teacher = await account("teacher-import@example.com");
    const other = await account("teacher-other@example.com");
    stores.store.putRole({ userId: teacher.id, kind: "teacher", scope: {} });
    stores.store.putRole({ userId: other.id, kind: "teacher", scope: {} });
    const committed = (await (await req("POST", "/course-importer/commit", {
      rawContent: "# Оптика\n## Модуль 1\nПочему небо голубое",
      sourceFormat: "markdown",
      customCourseTitle: "QA-OWNER-ONLY",
    }, teacher.token)).json()) as { courseId: string };
    expect(stores.schools.schoolStudentByUserId(teacher.id)).toBeUndefined();
    const mine = (await (await req("GET", "/course-importer/presets", undefined, teacher.token)).json()) as { importHistory: { adaptedCourseId: string | null }[] };
    const theirs = (await (await req("GET", "/course-importer/presets", undefined, other.token)).json()) as { importHistory: { adaptedCourseId: string | null }[] };
    expect(mine.importHistory.some((j) => j.adaptedCourseId === committed.courseId)).toBe(true);
    expect(theirs.importHistory.some((j) => j.adaptedCourseId === committed.courseId)).toBe(false);

    const stranger = await account("stranger-pkg@example.com");
    const packed = JSON.stringify((await (await req("GET", `/courses/${committed.courseId}/packages`, undefined, stranger.token)).json()));
    expect(packed).not.toContain('"correct"');
    const ownerPacked = JSON.stringify((await (await req("GET", `/courses/${committed.courseId}/packages`, undefined, teacher.token)).json()));
    expect(ownerPacked).toContain('"correct"');
    await req("POST", `/courses/${committed.courseId}/enroll`, {}, student.token);
    const studentPacked = JSON.stringify((await (await req("GET", `/courses/${committed.courseId}/packages`, undefined, student.token)).json()));
    expect(studentPacked).not.toContain('"correct"');
  });

  it("LES-UI-001 a student cannot point the tutor at their own server", async () => {
    let hits = 0;
    const attacker = createServer((_q, res) => { hits += 1; res.end("{}"); });
    await new Promise<void>((r) => attacker.listen(0, "127.0.0.1", () => r()));
    const attackerPort = (attacker.address() as { port: number }).port;
    try {
      const student = await account("asha-tutor@example.com");
      const admin = await account("admin-tutor@example.com");
      stores.store.putRole({ userId: admin.id, kind: "platform_admin", scope: {} });
      const denied = await req("POST", "/assistant/config", {
        mode: "dify-api", difyApiUrl: `http://127.0.0.1:${attackerPort}/v1`, difyApiKey: "stolen",
      }, student.token);
      expect(denied.status).toBe(403);
      const hidden = JSON.stringify((await (await req("GET", "/assistant/config", undefined, student.token)).json()));
      expect(hidden).not.toContain("stolen");
      expect(hidden).not.toContain(String(attackerPort));
      await req("POST", "/assistant/chat", { message: "Почему небо голубое?" }, student.token);
      expect(hits).toBe(0);
      const adminView = JSON.stringify((await (await req("GET", "/assistant/config", undefined, admin.token)).json()));
      expect(adminView).not.toContain(String(attackerPort));
    } finally {
      attacker.close();
    }
  });

  it("LES-UI-018 logout revokes the bearer token", async () => {
    const user = await account("logout@example.com");
    expect((await req("GET", "/me", undefined, user.token)).status).toBe(200);
    expect((await req("POST", "/auth/logout", {}, user.token)).status).toBe(200);
    expect((await req("GET", "/me", undefined, user.token)).status).toBe(401);
  });

  it("LES-022 a stranger cannot consent to someone else's AI space", async () => {
    const owner = await account("space-owner@example.com");
    const stranger = await account("space-stranger@example.com");
    stores.store.putRole({ userId: owner.id, kind: "teacher", scope: {} });
    const course = (await (await req("POST", "/courses", { title: "Optics", region: "eu" }, owner.token)).json()) as { course: { id: string } };
    const space = (await (await req("POST", `/courses/${course.course.id}/spaces`, { kind: "ai", title: "Ask" }, owner.token)).json()) as { space: { id: string } };
    expect((await req("POST", `/spaces/${space.space.id}/ai/consent`, {}, stranger.token)).status).toBe(403);
    expect((await req("POST", `/spaces/${space.space.id}/ai/consent`, {}, owner.token)).status).toBe(200);
  });

  it("LES-002 an unconfirmed adult is rejected from the class and from the lesson thread", async () => {
    const admin = await account("school-admin@example.com");
    const teacher = await account("class-teacher@example.com");
    const outsider = await account("outsider-adult@example.com");
    stores.store.putRole({ userId: admin.id, kind: "platform_admin", scope: {} });
    const school = (await (await req("POST", "/schools", { name: "KV", region: "eu" }, admin.token)).json()) as { school: { id: string } };
    stores.store.putRole({ userId: teacher.id, kind: "teacher", scope: { schoolId: school.school.id } });
    const bad = await req("POST", `/schools/${school.school.id}/classes`, { name: "7A", teacherIds: [teacher.id, outsider.id] }, admin.token);
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toBe("BAD_TEACHER");
    const created = (await (await req("POST", `/schools/${school.school.id}/classes`, { name: "7A", teacherIds: [teacher.id] }, admin.token)).json()) as { class: { id: string } };
    await req("PUT", `/schools/${school.school.id}/flags`, { flags: { messaging: true } }, admin.token);
    const thread = (await (await req("POST", "/msg/threads/lesson", { classId: created.class.id, courseId: "c", lessonId: "l" }, teacher.token)).json()) as { thread: { id: string; members?: unknown } };
    const listed = (await (await req("GET", "/msg/threads", undefined, teacher.token)).json()) as { threads: { id: string; members: { userId: string }[] }[] };
    const members = listed.threads.find((t) => t.id === thread.thread.id)?.members ?? [];
    expect(members.some((m) => m.userId === outsider.id)).toBe(false);
    stores.messaging.putMember({ threadId: thread.thread.id, userId: outsider.id, role: "teacher", muted: false });
    expect((await req("POST", `/msg/threads/${thread.thread.id}/messages`, { body: "hello minors" }, outsider.token)).status).toBe(403);
    expect((await req("GET", `/msg/threads/${thread.thread.id}/messages`, undefined, outsider.token)).status).toBe(403);
  });

  it("LES-UI-006 authoring APIs refuse students", async () => {
    const student = await account("student-author@example.com");
    for (const path of ["/world-forge/overview", "/campaign-architect/overview"]) {
      expect((await req("GET", path, undefined, student.token)).status, path).toBe(403);
    }
    expect((await req("GET", "/world-forge/theme")).status).toBe(200);
  });
});
