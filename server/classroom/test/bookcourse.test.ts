import { describe, expect, it } from "vitest";
import { memBookStore, uploadBook, addChapter } from "../src/books";
import { memUnitStore, runChapter } from "../src/bookpipe";
import { memAssemblyStore, assembleCourse, topoUnits } from "../src/bookcourse";

const TEXT = "Lighting sets the mood. Volumetric fog scatters light. Lumen computes bounce. " +
  "Artists tune exposure per shot. Post-process volumes clamp ranges. Shadows sell depth.";

const mk = async () => {
  const books = memBookStore(), units = memUnitStore(), assemblies = memAssemblyStore();
  const b = uploadBook(books, "owner1", { title: "UE", format: "txt", rights: "mine" });
  const ch = addChapter(books, b.id, { title: "C1", content: TEXT });
  await runChapter(books, units, b.id, ch.id);
  return { books, units, assemblies, b };
};

describe("BC-4: course assembly from units", () => {
  it("topo-orders units, clusters into modules, lessons 1–3 units w/ scripts", async () => {
    const { books, units, assemblies, b } = await mk();
    const a = assembleCourse(books, units, assemblies, b.id);
    expect(a.modules.length).toBeGreaterThan(0);
    expect(a.lessons.length).toBeGreaterThan(0);
    expect(a.status).toBe("draft");
    for (const l of a.lessons) {
      expect(l.unitIds.length).toBeLessThanOrEqual(3);
      expect(l.unitIds.length).toBeGreaterThanOrEqual(1);
      expect(l.durationSec).toBeGreaterThanOrEqual(180);
      expect(l.script.length).toBeGreaterThanOrEqual(2); // ≥ presenter+screen per unit
      expect(l.script.every((r) => r.presenter && r.screen)).toBe(true);
    }
    // every unit lands in exactly one lesson
    expect(a.lessons.flatMap((l) => l.unitIds).sort())
      .toEqual(units.unitsOfBook(b.id).map((u) => u.id).sort());
  });

  it("prerequisite chain: dependent unit never precedes its prereq", async () => {
    const { units } = await mk();
    const order = topoUnits(units.unitsOfBook("x")).length === 0;
    expect(order).toBe(true); // empty is fine
    const us = units.unitsOfBook((await mk()).b.id);
    const sorted = topoUnits(us);
    const pos = new Map(sorted.map((u, i) => [u.id, i]));
    for (const u of sorted) for (const p of u.prerequisites)
      expect(pos.get(p)!).toBeLessThan(pos.get(u.id)!);
  });

  it("rejects assembly with no units", async () => {
    const { books, units, assemblies, b } = await mk();
    expect(() => assembleCourse(books, units, assemblies, "missing-book")).toThrow("NOT_FOUND");
    const b2 = uploadBook(books, "owner1", { title: "Empty", format: "txt", rights: "mine" });
    expect(() => assembleCourse(books, units, assemblies, b2.id)).toThrow("NO_UNITS");
  });
});
