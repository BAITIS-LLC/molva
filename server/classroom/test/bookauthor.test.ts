import { describe, expect, it } from "vitest";
import { memBookStore, uploadBook, addChapter } from "../src/books";
import { memUnitStore, runChapter } from "../src/bookpipe";
import { memAssemblyStore, assembleCourse } from "../src/bookcourse";
import { memNoteStore, editUnit, approveUnit, reorderLessons, publishCheck, publishAssembly } from "../src/bookauthor";
import { memCourseStore } from "../src/courses";

const TEXT = "Lighting sets the mood. Volumetric fog scatters light. Lumen computes bounce. " +
  "Artists tune exposure per shot. Post-process volumes clamp ranges. Shadows sell depth.";

const mk = async () => {
  const books = memBookStore(), units = memUnitStore(), assemblies = memAssemblyStore(),
    notes = memNoteStore(), courses = memCourseStore();
  const b = uploadBook(books, "owner1", { title: "UE", format: "txt", rights: "mine" });
  addChapter(books, b.id, { title: "C1", content: TEXT });
  await runChapter(books, units, b.id, books.chaptersOf(b.id)[0]!.id);
  const a = assembleCourse(books, units, assemblies, b.id);
  return { books, units, assemblies, notes, courses, b, a };
};

describe("BC-6: author layer + approval", () => {
  it("edit flips provenance to author; approve marks status", async () => {
    const { units } = await mk();
    const u = units.unitsOfOwner("owner1")[0]!;
    const e = editUnit(units, u.id, { title: "Author retitle" });
    expect(e.provenance).toBe("author");
    expect(e.title).toBe("Author retitle");
    expect(approveUnit(units, u.id).status).toBe("approved");
  });

  it("reorder is a permutation; rejects non-permutation", async () => {
    const { assemblies, a } = await mk();
    const ids = a.lessons.map((l) => l.id);
    const r = reorderLessons(assemblies, a.id, [...ids].reverse());
    expect(r.lessons[0]!.id).toBe(ids[ids.length - 1]);
    expect(r.lessons[0]!.ordinal).toBe(0);
    expect(() => reorderLessons(assemblies, a.id, [ids[0]!])).toThrow("BAD_ORDER");
  });

  it("publishCheck blocks unapproved units; publish creates a Course", async () => {
    const { books, units, assemblies, courses, a } = await mk();
    expect(publishCheck(books, units, a).ok).toBe(false); // drafts unapproved
    expect(() => publishAssembly(books, units, assemblies, courses, a.id)).toThrow("PUBLISH_BLOCKED");
    for (const u of units.unitsOfBook(a.bookId)) approveUnit(units, u.id);
    expect(publishCheck(books, units, a).ok).toBe(true);
    const c = publishAssembly(books, units, assemblies, courses, a.id);
    expect(c.status).toBe("published");
    expect(c.lessons.length).toBe(a.lessons.length);
    expect(c.sections.length).toBe(a.modules.length);
    expect(c.lessons[0]!.packageUri).toContain("bookpipe://");
    expect(() => publishAssembly(books, units, assemblies, courses, a.id)).toThrow("ALREADY_PUBLISHED");
  });
});
