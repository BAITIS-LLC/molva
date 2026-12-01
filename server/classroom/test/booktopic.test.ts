import { describe, expect, it } from "vitest";
import { memBookStore, uploadBook, addChapter, createTopic } from "../src/books";
import { memUnitStore, runChapter } from "../src/bookpipe";
import { memAssemblyStore } from "../src/bookcourse";
import { mergeTopic, assembleTopic, SHARE_MAX } from "../src/booktopic";

const TEXT = (n: number) => Array.from({ length: 6 }, (_, i) => `Point ${i} of chapter ${n}. Detail follows here.`).join(" ");

const mk = async () => {
  const books = memBookStore(), units = memUnitStore(), assemblies = memAssemblyStore();
  const t = createTopic(books, "owner1", "Lighting");
  for (let k = 0; k < 3; k++) {
    const b = uploadBook(books, "owner1", { title: `Book ${k}`, format: "txt", rights: "other", topicId: t.id });
    addChapter(books, b.id, { title: `C1-${k}`, content: TEXT(k) });
    addChapter(books, b.id, { title: `C2-${k}`, content: TEXT(k + 10) });
    for (const ch of books.chaptersOf(b.id)) await runChapter(books, units, b.id, ch.id);
  }
  return { books, units, assemblies, t };
};

describe("BC-7: multi-book topic course", () => {
  it("merges units across books, reports shares + agreement signals", async () => {
    const { books, units, t } = await mk();
    const m = mergeTopic(books, units, t.id);
    expect(m.bookIds.length).toBe(3);
    expect(m.units.length).toBeGreaterThan(0);
    for (const b of m.bookIds) expect(m.shares[b]!).toBeCloseTo(1 / 3, 1);
    expect(Array.isArray(m.disagreements)).toBe(true);
  });

  it("assembleTopic: requires ≥3 books, caps any book at 40%, assembly is draft", async () => {
    const { books, units, assemblies, t } = await mk();
    const a = assembleTopic(books, units, assemblies, t.id);
    expect(a.status).toBe("draft");
    expect(a.merge.bookIds.length).toBe(3);
    const used = a.lessons.flatMap((l) => l.unitIds);
    for (const b of a.merge.bookIds) {
      const share = used.filter((id) => units.unitById(id)!.bookId === b).length / used.length;
      expect(share).toBeLessThanOrEqual(SHARE_MAX + 0.001);
    }
    // structure comes from merged graph — never one book's TOC (mixed unitIds per lesson set)
    const bookSet = new Set(a.lessons.flatMap((l) => l.unitIds).map((id) => units.unitById(id)!.bookId));
    expect(bookSet.size).toBeGreaterThan(1);
    // tocSimilarity is really computed per source book — not hard-coded 0.
    // Each book has one chapter whose units appear in order → concordance 1.
    expect(a.tocSimilarity).toBeGreaterThan(0);
    expect(a.tocSimilarity).toBeLessThanOrEqual(1);
    expect(() => assembleTopic(books, units, assemblies, "no-topic")).toThrow("TOPIC_NOT_FOUND");
  });
});
