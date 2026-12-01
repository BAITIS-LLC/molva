/**
 * Load-test server: the real Classroom API (in-memory stores, production code
 * paths) seeded with N synthetic learners in classes of CLASS_SIZE, teams of 4
 * and one raid per class. Synthetic data only.
 *
 *   LEARNERS=2000 PORT=8899 OUT=/tmp/load-tokens.json tsx scripts/load/server.ts
 *
 * Prints "READY" when seeded; tokens go to OUT for the load generator.
 */
import { writeFileSync } from "node:fs";
import { makeStores, apiFor } from "../../src/boot";
import { serverIdentity } from "../../src/classerver";
import { ensureUnrealDemoCourse } from "../../src/unreal-demo-content";

process.env.RATE_LIMIT_PER_MIN ??= "1000000000"; // the generator comes from one IP
const N = Number(process.env.LEARNERS ?? 2000);
const CLASS_SIZE = Number(process.env.CLASS_SIZE ?? 40);
const PORT = Number(process.env.PORT ?? 8899);
const OUT = process.env.OUT ?? "/tmp/load-tokens.json";
const password = "load-test-pw-1";

const s = makeStores();
const server = apiFor(s, {}, serverIdentity());
server.keepAliveTimeout = 65_000;
await new Promise<void>((r) => server.listen(PORT, "127.0.0.1", () => r()));
const base = `http://127.0.0.1:${PORT}`;
const call = async (method: string, path: string, body?: unknown, token?: string) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const j: any = await r.json().catch(() => ({}));
  if (r.status >= 400) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(j).slice(0, 160)}`);
  return j;
};
const reg = async (email: string, name: string) => {
  const u = await call("POST", "/auth/register", { region: "in", email, displayName: name, password, birthYear: 1986 });
  return { userId: u.user.id as string, token: (await call("POST", "/auth/login", { region: "in", email, password })).token as string };
};

const t0 = Date.now();
const admin = await reg("admin@load.test", "Admin");
s.store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
const school = (await call("POST", "/schools", { name: "Load School", region: "in", contractFlags: { demo: true } }, admin.token)).school;
s.store.putRole({ userId: admin.userId, kind: "school_admin", scope: { schoolId: school.id } });
const teacher = await reg("teacher@load.test", "Teacher");
s.store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId: school.id } });
const course = ensureUnrealDemoCourse(s.courses, teacher.userId, s.gates);

type L = { userId: string; token: string; raidId: string; classId: string };
const learners: L[] = [];
for (let c = 0; learners.length < N; c++) {
  const size = Math.min(CLASS_SIZE, N - learners.length);
  const cls = (await call("POST", `/schools/${school.id}/classes`, { name: `C${c}`, teacherIds: [teacher.userId], courseIds: [course.id] }, admin.token)).class;
  const roster = (await call("POST", `/schools/${school.id}/roster`, { students: Array.from({ length: size }, (_, i) => ({ alias: `S${c}-${i}`, ageBand: 13, classId: cls.id })) }, admin.token)).students;
  const mine: L[] = [];
  await Promise.all(roster.map(async (st: any) => {
    for (const kind of ["base", "ai_usage"]) await call("POST", `/schools/${school.id}/consents`, { studentId: st.userId, kind, formReceived: true }, admin.token);
    await call("POST", "/auth/activate", { code: st.code, password });
    const token = (await call("POST", "/auth/login", { region: "in", email: `st-${st.userId}@school.local`, password })).token;
    await call("POST", `/courses/${course.id}/enroll`, {}, token).catch(() => {});
    mine.push({ userId: st.userId, token, raidId: "", classId: cls.id });
  }));
  const classPath = `/schools/${school.id}/classes/${cls.id}`;
  for (let i = 0; i < mine.length; i += 4) {
    await call("POST", `${classPath}/teams`, { name: `T${c}-${i / 4}`, memberUserIds: mine.slice(i, i + 4).map((m) => m.userId) }, teacher.token);
  }
  const raid = (await call("POST", `${classPath}/raids`, {
    title: `Raid ${c}`, courseId: course.id, creatureId: "dustmoth", usePool: false,
    questions: Array.from({ length: 6 }, (_, k) => ({ prompt: `Q${k}: 2+${k}?`, options: [`${2 + k}`, `${3 + k}`, `${4 + k}`], correct: 0, lessonId: course.lessons[k]!.id })),
  }, teacher.token)).raid;
  for (const [i, m] of mine.entries()) {
    m.raidId = raid.id;
    await call("POST", `/me/raids/${raid.id}/role`, { role: ["guardian", "healer", "scout", "sage"][i % 4] }, m.token).catch(() => {});
  }
  learners.push(...mine);
}
writeFileSync(OUT, JSON.stringify({ base, courseId: course.id, lessonIds: course.lessons.map((l) => l.id), learners }));
console.log(`READY ${learners.length} learners in ${((Date.now() - t0) / 1000).toFixed(1)}s rss=${(process.memoryUsage().rss / 1e6).toFixed(0)}MB pid=${process.pid}`);
process.on("SIGINT", () => process.exit(0)); process.on("SIGTERM", () => process.exit(0));
