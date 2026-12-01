import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hydratePresenters, migrate, PgWriter, wirePresenters, type Q } from "../src/pg";
import { memPresenterStore, type PresenterProfile } from "../src/presenters";

const fake = (): Q & { calls: { sql: string; params: unknown[] }[]; rows: Record<string, unknown[]> } => {
  const calls: { sql: string; params: unknown[] }[] = [];
  return {
    calls,
    rows: {},
    async query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      const key = Object.keys(this.rows).find((k) => sql.includes(k));
      return { rows: (key ? this.rows[key] : []) ?? [] };
    },
  };
};

const profile = (id: string): PresenterProfile => ({
  id,
  ownerUserId: "teacher",
  name: "Lesson presenter",
  look: { outfit: "sari", hairStyle: "plait", bindi: true, sariColor: "#b83250", borderColor: "#e8b84b", blouseColor: "#2a5c45" },
  placement: { layout: "corner", rect: { x: 76, y: 52, w: 20, h: 28 } },
  createdAt: 1,
  updatedAt: 2,
});

describe("presenter persistence", () => {
  it("writes a profile and loads it back after a restart", async () => {
    const q = fake();
    const first = memPresenterStore();
    const writer = new PgWriter(q);
    wirePresenters(writer, first);
    first.put(profile("p1"));
    first.putCourse({ courseId: "c1", profileId: "p1", placement: profile("p1").placement });
    first.remove("gone");
    await writer.drain();
    expect(q.calls.some((c) => c.sql.includes("insert into presenter_profiles"))).toBe(true);
    expect(q.calls.some((c) => c.sql.includes("insert into course_presenters"))).toBe(true);
    expect(q.calls.some((c) => c.sql.startsWith("delete from presenter_profiles"))).toBe(true);

    const saved = q.calls.find((c) => c.sql.includes("insert into presenter_profiles"))!.params[2];
    const link = q.calls.find((c) => c.sql.includes("insert into course_presenters"))!.params[1];
    const again = fake();
    again.rows.presenter_profiles = [{ doc: saved }];
    again.rows.course_presenters = [{ doc: link }];
    again.rows.lesson_presenters = [];
    const second = memPresenterStore();
    await hydratePresenters(again, second);
    expect(second.get("p1")?.name).toBe("Lesson presenter");
    expect(second.course("c1")?.profileId).toBe("p1");
  });

  it("applies the presenter migration once", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pres-mig-"));
    writeFileSync(join(dir, "0086_presenters.sql"), "select 1");
    const q = fake();
    q.rows.schema_migrations = [];
    const applied = await migrate(q, dir);
    expect(applied).toEqual(["0086_presenters.sql"]);
  });
});
