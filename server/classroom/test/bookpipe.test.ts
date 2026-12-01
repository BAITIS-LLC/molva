import { describe, expect, it } from "vitest";
import { memBookStore, uploadBook, addChapter } from "../src/books";
import { memUnitStore, runChapter, runBook, syntheticReader, syntheticWriter, syntheticGate } from "../src/bookpipe";
import type { ChapterNotes, WriterNotes } from "../src/bookpipe";

const mk = (content: string) => {
  const books = memBookStore(), units = memUnitStore();
  const b = uploadBook(books, "owner1", { title: "My UE book", format: "txt", rights: "mine" });
  const ch = addChapter(books, b.id, { title: "Ch 1", content });
  return { books, units, b, ch };
};

const TEXT = "Lighting sets the mood. Volumetric fog scatters light. Lumen computes bounce. " +
  "Artists tune exposure per shot. Post-process volumes clamp ranges. Shadows sell depth.";

describe("BC-2: clean-room chapter pipeline", () => {
  it("reader → writer (notes only, no book text) → gate: units land, report passes", async () => {
    const { books, units, b, ch } = mk(TEXT);
    const r = await runChapter(books, units, b.id, ch.id);
    expect(r.units.length).toBeGreaterThan(0);
    expect(r.report.verdict).toBe("pass");
    expect(r.units[0]!.provenance).toBe("ai-draft");
    expect(r.units[0]!.sources[0]!.bookId).toBe(b.id);
    expect(r.units[1]!.prerequisites).toEqual([r.units[0]!.id]); // chain resolved to real ids
    // provenance journal: 3 stages recorded
    const jobs = units.jobsOfBook(b.id);
    expect(jobs.map((j) => j.stage).sort()).toEqual(["gate", "reader", "writer"]);
  });

  it("gate fails on planted overlap + foreign locator + book-copied example", async () => {
    const { books, units, b, ch } = mk(TEXT);
    const badWriter = async (notes: WriterNotes) => [{
      title: TEXT.slice(0, 60), summary: TEXT, objective: "x", prerequisites: [],
      related: [], level: 1, estMinutes: 3, mistakes: [],
      examples: [{ text: "Volumetric fog scatters light." }], // verbatim from book
      sources: [{ bookId: "", locator: "nope.s99" }],
    }];
    const r = await runChapter(books, units, b.id, ch.id, { writer: badWriter });
    expect(r.report.verdict).toBe("fail");
    const issues = r.report.perUnit[0]!.issues;
    expect(issues).toContain("LOCATOR_NOT_FOUND");
    expect(issues).toContain("EXAMPLE_FROM_BOOK");
    expect(issues).toContain("OVERLAP_HIGH");
  });

  it("writer never receives chapter content — only notes", async () => {
    const { books, units, b, ch } = mk(TEXT);
    let seenNotes: ChapterNotes | null = null, seenCid = "";
    const spyWriter: typeof syntheticWriter = async (notes, cid) => {
      seenNotes = notes as ChapterNotes; seenCid = cid;
      return syntheticWriter(notes, cid);
    };
    await runChapter(books, units, b.id, ch.id, { writer: spyWriter });
    // notes carry compressed claims (≤10 words each) — never a verbatim passage
    const longestClaim = Math.max(...seenNotes!.claims.map((c) => c.text.length));
    expect(longestClaim).toBeLessThan(80); // << any chapter sentence run
    expect(JSON.stringify(seenNotes)).not.toContain(TEXT.slice(0, 200)); // no bulk text leaks
    expect(seenCid).toBe(ch.id);
  });

  it("clean room: quoted/notInBook are stripped before the writer runs", async () => {
    const { books, units, b, ch } = mk(TEXT);
    const quotingReader = async () => ({
      chapterId: ch.id,
      claims: [{ text: "compressed claim", locator: `${ch.id}.s0` }],
      authorStance: "expository",
      quoted: [{ text: "VERBATIM BOOK SENTENCE LEAK", locator: `${ch.id}.s0` }],
      notInBook: ["external remark"],
    });
    let seen: any = null;
    const spyWriter = async (notes: any, _cid: string) => { seen = notes; return syntheticWriter(notes, _cid); };
    await runChapter(books, units, b.id, ch.id, { reader: quotingReader, writer: spyWriter });
    expect("quoted" in seen).toBe(false);
    expect("notInBook" in seen).toBe(false);
    expect(JSON.stringify(seen)).not.toContain("VERBATIM BOOK SENTENCE LEAK");
  });

  it("runBook: skips already-gated chapters (idempotent)", async () => {
    const { books, units, b } = mk(TEXT);
    addChapter(books, b.id, { title: "Ch 2", content: "Second chapter material. More detail here." });
    const r1 = await runBook(books, units, b.id);
    expect(r1.gates).toBe(2);
    const r2 = await runBook(books, units, b.id);
    expect(r2.gates).toBe(0); // nothing reprocessed
    expect(books.bookById(b.id)!.status).toBe("ready");
  });
});
