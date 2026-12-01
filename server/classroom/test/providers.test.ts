import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  answerFromUnitsAsync,
  httpTutorEmbedder,
  localEmbed,
  ngramEmbedder,
  type TutorUnit,
} from "../src/tutor";
import {
  defaultGate,
  defaultReader,
  defaultWriter,
  httpReader,
  httpWriter,
  memUnitStore,
  runChapter,
  syntheticGate,
  syntheticReader,
  syntheticWriter,
} from "../src/bookpipe";
import { memBookStore, uploadBook, addChapter } from "../src/books";
import {
  cardsForUnit,
  defaultCardArtSvg,
  generateCardsAsync,
  httpCardImageProvider,
  memCardStore,
} from "../src/bookcards";
import {
  aiSpaceCallAsync,
  httpAiSpaceReply,
  memAiCallStore,
  syntheticReply,
} from "../src/aispace";
import type { Space } from "../src/spaces";

describe("classroom production HTTP sidecar providers & local fallbacks", () => {
  let srv: Server;
  let port: number;
  let llmCalls = 0;
  let lastWriterBody = "";

  beforeAll(async () => {
    srv = createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        if (req.url === "/v1/embeddings") {
          const body = JSON.parse(raw) as { input: string };
          // Deterministic 8-dim vector based on text
          const vec = Array.from(localEmbed(body.input, 8));
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ data: [{ embedding: vec }] }));
          return;
        }

        if (req.url === "/v1/chat/completions") {
          llmCalls++;
          const body = JSON.parse(raw) as {
            stage?: string;
            chapterId?: string;
            messages?: Array<{ role: string; content: string }>;
          };
          if (body.stage === "reader") {
            const chId = body.chapterId ?? "ch1";
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
              JSON.stringify({
                choices: [
                  {
                    message: {
                      content: JSON.stringify({
                        claims: [
                          { text: "fractions represent equal parts of a whole", locator: `${chId}.s0` },
                          { text: "denominator counts total equal parts", locator: `${chId}.s1` },
                        ],
                        authorStance: "analytic",
                        quoted: [{ text: "SECRET_VERBATIM_QUOTE", locator: `${chId}.s0` }],
                        notInBook: [],
                      }),
                    },
                  },
                ],
              }),
            );
            return;
          }
          if (body.stage === "writer") {
            lastWriterBody = raw;
            const chId = body.chapterId ?? "ch1";
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
              JSON.stringify({
                choices: [
                  {
                    message: {
                      content: JSON.stringify([
                        {
                          title: "Equal Parts",
                          summary: "A fraction splits a unit into equal pieces.",
                          objective: "identify equal parts in a fraction",
                          level: 2,
                          estMinutes: 5,
                          mistakes: ["ignoring unequal slice sizes"],
                          examples: [{ text: "Sharing one roti among four friends equally." }],
                          locator: `${chId}.s0`,
                        },
                      ]),
                    },
                  },
                ],
              }),
            );
            return;
          }

          // Tutor / AI Space chat completion
          res.writeHead(200, { "content-type": "application/json" });
          res.end(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: "Mitochondria generate ATP energy for the cell",
                  },
                },
              ],
            }),
          );
          return;
        }

        if (req.url === "/v1/images/generations") {
          const body = JSON.parse(raw) as { unitId?: string; kind?: string };
          res.writeHead(200, { "content-type": "application/json" });
          res.end(
            JSON.stringify({
              data: [
                {
                  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140"><rect width="240" height="140" fill="#111"/><text x="20" y="60">${body.unitId ?? "u"}:${body.kind ?? "recall"}</text></svg>`,
                  url: "https://cdn.example.test/card.svg",
                },
              ],
            }),
          );
          return;
        }

        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "fail" }));
      });
    });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    port = (srv.address() as { port: number }).port;
  });

  afterAll(async () => {
    await new Promise<void>((r) => srv.close(() => r()));
  });

  it("tutor: localEmbed, httpTutorEmbedder, and answerFromUnitsAsync with HTTP sidecars + graceful fallback", async () => {
    expect(localEmbed("photosynthesis", 64)).toEqual(ngramEmbedder(64).embed("photosynthesis"));

    const emb = httpTutorEmbedder({ url: `http://127.0.0.1:${port}` });
    const v = await emb.embedAsync("mitochondria powerhouse cell");
    expect(v.length).toBe(8);
    expect(Math.hypot(...v)).toBeCloseTo(1, 4);

    // Fallback when sidecar is unreachable
    const deadEmb = httpTutorEmbedder({ url: "http://127.0.0.1:1", timeoutMs: 300 });
    const fallbackVec = await deadEmb.embedAsync("mitochondria powerhouse cell");
    expect(fallbackVec.length).toBe(512);

    const units: TutorUnit[] = [
      {
        id: "u-mito",
        title: "Mitochondria and Cell Energy",
        text: "Mitochondria are organelles that produce ATP chemical energy for the cell.",
        level: 2,
      },
    ];

    const beforeCalls = llmCalls;
    const grounded = await answerFromUnitsAsync(
      "How do mitochondria produce energy for the cell?",
      units,
      "en",
      {
        embedUrl: `http://127.0.0.1:${port}`,
        llmUrl: `http://127.0.0.1:${port}`,
      },
    );
    expect(grounded.flagged).toBe(false);
    expect(grounded.answer).toContain('Из материалов курса: "Mitochondria and Cell Energy"');
    expect(grounded.answer).toContain("Mitochondria generate ATP energy for the cell");
    expect(grounded.answer).toContain("см. раздел u-mito");
    expect(llmCalls).toBe(beforeCalls + 1);

    // Safety invariant: danger questions never call the LLM and flag "danger"
    const dangerCallsBefore = llmCalls;
    const danger = await answerFromUnitsAsync("Someone wants to hurt me at school", units, "en", {
      llmUrl: `http://127.0.0.1:${port}`,
    });
    expect(danger.flagged).toBe(true);
    expect(danger.flaggedReason).toBe("danger");
    expect(danger.answer).toBeNull();
    expect(llmCalls).toBe(dangerCallsBefore);

    // Unreachable LLM sidecar gracefully falls back to deterministic citation
    const fallbackAns = await answerFromUnitsAsync(
      "How do mitochondria produce energy for the cell?",
      units,
      "en",
      {
        embedUrl: "http://127.0.0.1:1",
        llmUrl: "http://127.0.0.1:1",
        timeoutMs: 300,
      },
    );
    expect(fallbackAns.flagged).toBe(false);
    expect(fallbackAns.answer).toBe(
      'Из материалов курса: "Mitochondria and Cell Energy" — см. раздел u-mito.',
    );
  });

  it("bookpipe: defaultReader/Writer/Gate, httpReader/httpWriter clean-room + graceful fallback", async () => {
    expect(defaultReader).toBe(syntheticReader);
    expect(defaultWriter).toBe(syntheticWriter);
    expect(defaultGate).toBe(syntheticGate);

    const books = memBookStore();
    const units = memUnitStore();
    const bk = uploadBook(books, "u1", {
      title: "Fractions",
      format: "txt",
      rights: "mine",
    });
    const ch = addChapter(books, bk.id, {
      title: "Chapter 1",
      content:
        "A fraction represents equal parts of a whole object. The denominator counts total equal parts.",
    });

    const res = await runChapter(books, units, bk.id, ch.id, {
      reader: httpReader(`http://127.0.0.1:${port}`),
      writer: httpWriter(`http://127.0.0.1:${port}`),
    });
    expect(res.units.length).toBe(1);
    expect(res.units[0]!.title).toBe("Equal Parts");
    expect(res.report.verdict).toBe("pass");
    // Clean-room invariant: quoted text from reader never reaches the writer payload
    expect(lastWriterBody).not.toContain("SECRET_VERBATIM_QUOTE");

    // Fallback when sidecar is unreachable
    const bk2 = uploadBook(books, "u1", {
      title: "Fractions 2",
      format: "txt",
      rights: "mine",
    });
    const ch2 = addChapter(books, bk2.id, {
      title: "Chapter 1",
      content:
        "Photosynthesis converts sunlight into chemical energy. Chlorophyll absorbs light in leaves.",
    });
    const fallbackRes = await runChapter(books, units, bk2.id, ch2.id, {
      reader: httpReader({ url: "http://127.0.0.1:1", timeoutMs: 300 }),
      writer: httpWriter({ url: "http://127.0.0.1:1", timeoutMs: 300 }),
    });
    expect(fallbackRes.units.length).toBe(2);
    expect(fallbackRes.report.verdict).toBe("pass");
  });

  it("bookcards: defaultCardArtSvg, httpCardImageProvider, and generateCardsAsync with BOOKCARDS_IMAGE_URL + fallback", async () => {
    const books = memBookStore();
    const units = memUnitStore();
    const cards = memCardStore();
    const bk = uploadBook(books, "u1", { title: "Cells", format: "txt", rights: "mine" });
    const ch = addChapter(books, bk.id, {
      title: "Ch1",
      content:
        "Cells are the basic building blocks of life. Every organism is composed of cells.",
    });
    await runChapter(books, units, bk.id, ch.id);
    const unit = units.unitsOfBook(bk.id)[0]!;

    // Default synchronous cards have deterministic SVG and aiMarked: false
    const syncCards = cardsForUnit(unit);
    expect(syncCards[0]!.artSvg).toBe(defaultCardArtSvg(unit, "recall"));
    expect(syncCards[0]!.aiMarked).toBe(false);

    // Sidecar image-gen marks AI cards with "ИИ" and aiMarked: true
    const count = await generateCardsAsync(cards, units.unitsOfBook(bk.id), bk.id, {
      url: `http://127.0.0.1:${port}`,
    });
    expect(count).toBeGreaterThan(0);
    const deck = cards.cardsOfBook(bk.id);
    expect(deck[0]!.aiMarked).toBe(true);
    expect(deck[0]!.artSvg).toContain("ИИ");
    expect(deck[0]!.imageUrl).toBe("https://cdn.example.test/card.svg");

    // Unreachable sidecar falls back to defaultCardArtSvg with aiMarked: false
    const deadProvider = httpCardImageProvider({ url: "http://127.0.0.1:1", timeoutMs: 300 });
    const fallbackArt = await deadProvider.renderCardArt(unit, "recall");
    expect(fallbackArt.aiMarked).toBe(false);
    expect(fallbackArt.artSvg).toBe(defaultCardArtSvg(unit, "recall"));
  });

  it("aispace: httpAiSpaceReply and aiSpaceCallAsync with AISPACE_LLM_URL + fallback", async () => {
    const calls = memAiCallStore();
    const space: Space = {
      id: "sp-1",
      courseId: "course-1",
      lessonId: null,
      kind: "ai",
      title: "AI Playground",
      createdBy: "teacher-1",
      createdAt: Date.now(),
      config: { aiBudgetAcu: 5 },
    };

    const r1 = await aiSpaceCallAsync(space, calls, "student-1", true, "Explain ATP", {
      url: `http://127.0.0.1:${port}`,
    });
    expect(r1.reply).toBe("Mitochondria generate ATP energy for the cell");
    expect(r1.budgetLeft).toBe(4);

    // Fallback when unreachable
    const r2 = await aiSpaceCallAsync(space, calls, "student-1", true, "Hello", {
      url: "http://127.0.0.1:1",
      timeoutMs: 300,
    });
    expect(r2.reply).toBe(syntheticReply("Hello"));
    expect(r2.budgetLeft).toBe(3);

    // Consent check still enforced before network call
    await expect(
      aiSpaceCallAsync(space, calls, "student-1", false, "No consent", {
        url: `http://127.0.0.1:${port}`,
      }),
    ).rejects.toThrow("CONSENT_REQUIRED");

    const directFallback = await httpAiSpaceReply("test", {
      url: "http://127.0.0.1:1",
      timeoutMs: 200,
    });
    expect(directFallback).toBe(syntheticReply("test"));
  });
});
