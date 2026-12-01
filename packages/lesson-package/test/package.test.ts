import { describe, expect, it } from "vitest";
import {
  buildScormZip,
  crc32,
  dosDateOf,
  lessonStatements,
  scormManifest,
  scormPlayerHtml,
  zipBytes,
  type PackageInput,
} from "../src/index";

const INPUT: PackageInput = {
  title: "Why the Sky Is Blue",
  objective: "Explain Rayleigh scattering",
  fps: 30,
  width: 1280,
  height: 720,
  durationFrames: 1950,
  chapters: [
    { frame: 0, title: "Hook" },
    { frame: 300, title: "Why" },
  ],
  quizzes: {
    sunset_red: {
      question: "Why is the sunset red?",
      options: [
        { id: "a", text: "Red scatters most" },
        { id: "b", text: "Blue is scattered away" },
      ],
      correct: "b",
      explanation: "Blue is scattered on the long path.",
    },
  },
  quizOrder: ["sunset_red"],
};

describe("zip", () => {
  it("crc32 of a known vector matches the reference value", () => {
    // "123456789" -> 0xCBF43926 per the CRC-32 check value.
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("produces a readable archive with correct signatures", () => {
    const data = zipBytes([{ name: "a.txt", data: new TextEncoder().encode("hi") }]);
    // local header + EOCD signatures
    expect([...data.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const eocd = data.slice(-22);
    expect([...eocd.slice(0, 4)]).toEqual([0x50, 0x4b, 0x05, 0x06]);
    expect(new TextDecoder().decode(data)).toContain("a.txt");
    expect(dosDateOf(data)).toEqual({ year: 2026, month: 5, day: 1 });
  });
});

describe("scorm", () => {
  it("manifest is SCORM 1.2 with one SCO and all assets declared", () => {
    const m = scormManifest(INPUT);
    expect(m).toContain("<schemaversion>1.2</schemaversion>");
    expect(m).toContain('adlcp:scormtype="sco"');
    for (const f of ["index.html", "video.mp4", "package.json"])
      expect(m).toContain(`<file href="${f}"/>`);
    expect(m).toContain("<title>Why the Sky Is Blue</title>");
  });

  it("player embeds chapters, quizzes and SCORM calls", () => {
    const html = scormPlayerHtml(INPUT);
    expect(html).toContain("LMSInitialize");
    expect(html).toContain("cmi.core.lesson_status");
    expect(html).toContain("cmi.core.score.raw");
    expect(html).toContain('"Why is the sunset red?"');
    expect(html).toContain('"title":"Why"');
    expect(html).toContain('data-presenter="baked"');
    expect(html).toContain('src="video.mp4"');
    expect(html).toContain('data-presenter-x="76"');
  });

  it("buildScormZip bundles manifest, player, media and data", () => {
    const zip = buildScormZip(INPUT, new Uint8Array([0, 1, 2, 3]));
    expect(zip.length).toBeGreaterThan(500);
    expect([...zip.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const text = new TextDecoder().decode(zip);
    expect(text).toContain("imsmanifest.xml");
    expect(text).toContain("index.html");
    expect(text).toContain("video.mp4");
  });
});

describe("xapi", () => {
  it("emits attempted → answered → completed → passed in order", () => {
    const st = lessonStatements(
      { name: "Test Learner", mbox: "mailto:t@example.org" },
      INPUT,
      { sunset_red: "b" },
    );
    expect(st.map((s) => s.verb.id.split("/").pop())).toEqual([
      "attempted",
      "answered",
      "completed",
      "passed",
    ]);
    expect(st[1]!.result!.success).toBe(true);
    expect(st[1]!.result!.response).toBe("b");
    const passed = st[3]!;
    expect((passed.result as { score: { scaled: number } }).score.scaled).toBe(1);
    expect(st[0]!.object.definition.name["en-US"]).toBe(INPUT.title);
  });

  it("uses ru-RU when the lesson language is ru", () => {
    const st = lessonStatements(
      { name: "Ученик", mbox: "mailto:t@example.org" },
      { ...INPUT, lang: "ru", title: "Фазы Луны" },
      { sunset_red: "b" },
    );
    expect(st[0]!.object.definition.name["ru-RU"]).toBe("Фазы Луны");
    expect(st[0]!.object.definition.name["en-US"]).toBeUndefined();
    expect(st[0]!.verb.display["ru-RU"]).toBe("attempted");
  });

  it("wrong answers produce success=false and a <70% score fails the pass threshold", () => {
    const input2 = {
      ...INPUT,
      quizzes: {
        ...INPUT.quizzes,
        q2: { ...INPUT.quizzes.sunset_red!, question: "Q2" },
      },
      quizOrder: ["sunset_red", "q2"],
    };
    const st = lessonStatements(
      { name: "T", mbox: "mailto:t@x.y" },
      input2,
      { sunset_red: "a", q2: "b" },
    );
    const passed = st.find((s) => s.verb.id.endsWith("passed"))!;
    expect(passed.result!.success).toBe(false); // 50% < 70%
    expect(st[1]!.result!.success).toBe(false);
  });

  it("no quizzes → no answered/passed statements", () => {
    const st = lessonStatements(
      { name: "T", mbox: "mailto:t@x.y" },
      { ...INPUT, quizzes: {}, quizOrder: [] },
      {},
    );
    expect(st.map((s) => s.verb.id.split("/").pop())).toEqual(["attempted", "completed"]);
  });
});
