import { describe, expect, it } from "vitest";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { lintLesson } from "../src/index";
import { canonicalize, emptyDraft, packageFromDraft, toFountain, type LessonDraft } from "../src/studio-draft";

function filled(): LessonDraft {
  const d = emptyDraft();
  d.title = "Небо";
  d.objective = "Объяснить, почему небо голубое";
  d.beats = d.beats.map((b, i) => ({ ...b, says: `Фраза ${i} про небо и рассеяние света`, onScreen: `Кадр ${i}` }));
  d.chapters = [{ title: "Начало", atSec: 0 }];
  d.captions = [{ startSec: 0, endSec: 3, text: "Небо" }];
  d.quiz = [{ prompt: "Почему?", options: ["рассеяние", "краска"], correct: 0 }];
  d.infographic = { title: "Шаги", steps: ["Свет", "Воздух"] };
  return d;
}

describe("studio draft", () => {
  it("writes a two-column script whose Russian beats are inside the template", () => {
    const text = toFountain(filled());
    expect(text).toContain("PRESENTER");
    expect(text).toContain("[SCREEN text");
    const { findings } = lintLesson(text);
    expect(findings.some((f) => f.message.includes("outside the default template"))).toBe(false);
    expect(findings.some((f) => f.code === "LESSON_OBJECTIVE_MISSING")).toBe(false);
  });

  it("builds a signed package manifest the classroom key id can verify", () => {
    const pkg = packageFromDraft(filled(), "pkg://sky");
    expect(pkg.manifest.quiz).toMatchObject({ questions: [{ prompt: "Почему?", correct: 0 }] });
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const pem = publicKey.export({ type: "spki", format: "pem" }).toString();
    const keyId = createHash("sha256").update(pem).digest("hex").slice(0, 16);
    const signature = sign(null, Buffer.from(canonicalize(pkg)), privateKey).toString("hex");
    expect(keyId).toMatch(/^[0-9a-f]{16}$/);
    expect(signature.length).toBeGreaterThan(32);
    expect(canonicalize({ b: 1, a: 2 })).toBe(canonicalize({ a: 2, b: 1 }));
  });
});

import {
  autoCaptions, autoChapters, autoScreens, draftDurationSec, draftFindings, EN_BEATS, hasRows, LESSON_RECIPES, normalizeDraft, objectiveTerms,
  draftAssets, MAX_ROW_WORDS, parseScreenArgs, publishBlockers, publishedQuiz, recipeById, recipeTargetSec, rowsOf, speechSeconds, splitSpeech, timeline,
} from "../src/studio-draft";
import { DEFAULT_TEMPLATE, MAX_DURATION_SEC, MIN_DURATION_SEC } from "../src/checks";

/** n words of speech */
const speech = (n: number, word = "light") => Array.from({ length: n }, () => word).join(" ");

function rowsDraft(): LessonDraft {
  const d = normalizeDraft(emptyDraft("en"));
  d.title = "Three-point lighting";
  d.objective = "Light a character with key, fill and rim lights";
  d.beats = d.beats.map((b, i) => ({ ...b, rows: [
    { says: `${speech(20)} beat${i}.`, onScreen: `Slide ${i}a` },
    { says: speech(20), onScreen: `Diagram ${i}b`, visual: "infographic" as const },
  ] }));
  d.beats[5]!.rows![1] = { says: "So a key light shapes, a fill softens and a rim separates.", onScreen: "Key · fill · rim" };
  d.quiz = [{ prompt: "Which light separates the subject from the background?", options: ["Rim light", "", "Fill light"], correct: 0 }];
  return d;
}

describe("studio draft: rows", () => {
  it("an English draft uses the template's own beat names and roles", () => {
    const d = emptyDraft("en");
    expect(d.beats.map((b) => b.name)).toEqual([...EN_BEATS]);
    expect(d.beats.map((b) => b.role)).toEqual([...DEFAULT_TEMPLATE]);
    expect(emptyDraft().beats[0]!.name).toBe("Вступление");
    expect(lintLesson(toFountain(rowsDraft())).findings.filter((f) => f.code === "LESSON_TEMPLATE_ORDER")).toEqual([]);
  });

  it("a saved single-row draft opens as rows with nothing lost", () => {
    const old = filled();
    const d = normalizeDraft(old);
    expect(hasRows(old)).toBe(false);
    expect(hasRows(d)).toBe(true);
    expect(d.beats.map((b) => rowsOf(b)[0])).toEqual(old.beats.map((b) => ({ says: b.says, onScreen: b.onScreen })));
    expect(d.beats.every((b) => b.says === "" && b.onScreen === "")).toBe(true);
    expect(normalizeDraft(d)).toEqual(d);
  });

  it("each row is a picture followed by its line, so the pacing check sees every visual change", () => {
    const text = toFountain(rowsDraft());
    expect(text).toContain('[SCREEN text "Slide 0a"]');
    expect(text).toContain('[SCREEN infographic "Diagram 0b"]');
    const { doc, findings } = lintLesson(text);
    expect(doc.beats).toHaveLength(6);
    expect(doc.beats[0]!.directives).toHaveLength(2);
    expect(doc.beats[0]!.says).toHaveLength(2);
    // 20 words = 8 s per row: no pacing gap, although the beat is 16 s long
    expect(findings.filter((f) => f.code === "LESSON_PACING_GAP")).toEqual([]);
    expect(findings.filter((f) => f.severity === "error")).toEqual([]);
  });

  it("an empty on-screen column is no longer hidden from the sound-off check", () => {
    const d = rowsDraft();
    d.beats[2]!.rows = [{ says: speech(10), onScreen: "" }];
    const { findings } = lintLesson(toFountain(d));
    expect(findings.filter((f) => f.code === "LESSON_SILENT_TEST").map((f) => f.message)).toEqual([expect.stringContaining('"Concept"')]);
    // the legacy shape keeps its placeholder, so drafts saved before this change lint as they did
    expect(lintLesson(toFountain(emptyDraft())).findings.some((f) => f.code === "LESSON_SILENT_TEST")).toBe(false);
  });

  it("one long row is a pacing gap, and the finding names the row", () => {
    const d = rowsDraft();
    d.beats[3]!.rows = [{ says: speech(60), onScreen: "One slide for 24 seconds" }];
    expect(lintLesson(toFountain(d)).findings.some((f) => f.code === "LESSON_PACING_GAP")).toBe(true);
    expect(draftFindings(d).filter((f) => f.code === "ROW_TOO_LONG")).toEqual([expect.objectContaining({ beat: 3, row: 0, severity: "warning" })]);
  });
});

describe("studio draft: timing derived from the script", () => {
  it("rows and beats fall in time at the linter's speaking rate", () => {
    const tl = timeline(rowsDraft());
    expect(tl.rows[0]).toMatchObject({ beat: 0, row: 0, startSec: 0, words: 21 });
    expect(tl.rows[0]!.endSec).toBeCloseTo(8.4, 5);
    expect(tl.beats[1]!.startSec).toBeCloseTo(16.4, 5);
    expect(tl.totalSec).toBeCloseTo(tl.beats.at(-1)!.endSec, 5);
    expect(draftDurationSec(emptyDraft("en"))).toBe(1);
  });

  it("chapters follow the beats; an empty beat gets none", () => {
    const d = rowsDraft();
    d.beats[1]!.rows = [{ says: "", onScreen: "" }];
    const ch = autoChapters(d);
    expect(ch.map((c) => c.title)).toEqual(["Hook", "Concept", "Demo", "Example", "Recap+Quiz"]);
    expect(ch[0]!.atSec).toBe(0);
    expect(ch.map((c) => c.atSec)).toEqual([...ch.map((c) => c.atSec)].sort((a, b) => a - b));
  });

  it("captions cover the speech in order, in chunks short enough to read", () => {
    const d = rowsDraft();
    d.beats[0]!.rows = [{ says: "What makes a face look flat? It is almost always the light. Move one lamp to the side and the same face has a shape, a mood and a direction you can read from across the room.", onScreen: "Flat or shaped?" }];
    const caps = autoCaptions(d);
    const first = caps.filter((c) => c.endSec <= timeline(d).beats[0]!.endSec + 0.05);
    expect(first.length).toBeGreaterThanOrEqual(3);
    expect(first.map((c) => c.text).join(" ")).toBe(d.beats[0]!.rows![0]!.says);
    for (const c of caps) { expect(c.text.length).toBeLessThanOrEqual(100); expect(c.endSec).toBeGreaterThan(c.startSec); }
    for (let i = 1; i < caps.length; i++) expect(caps[i]!.startSec).toBeGreaterThanOrEqual(caps[i - 1]!.startSec);
    expect(caps.at(-1)!.endSec).toBeCloseTo(timeline(d).totalSec, 0);
  });

  it("the package carries the derived chapters, captions, quiz and runtime", () => {
    const d = rowsDraft();
    d.chapters = [{ title: "typed by hand", atSec: 99 }];
    const m = packageFromDraft(d, "pkg://x").manifest as any;
    expect(m.chapters).toEqual(autoChapters(d));
    expect(m.captions).toEqual(autoCaptions(d));
    expect(m.durationSec).toBe(draftDurationSec(d));
    // the right-hand column travels too: the player shows it as slides until a video is attached
    expect(m.screens).toEqual(autoScreens(d));
    expect(m.screens[0]).toEqual({ atSec: 0, kind: "text", text: "Slide 0a" });
    expect(m.screens[1]).toMatchObject({ kind: "infographic", text: "Diagram 0b" });
    expect(m.screens.map((x: any) => x.atSec)).toEqual([...m.screens.map((x: any) => x.atSec)].sort((a: number, b: number) => a - b));
    expect(m.quiz.questions).toEqual([{ id: "q1", prompt: "Which light separates the subject from the background?", options: ["Rim light", "Fill light"], correct: 0 }]);
    // a legacy draft still publishes what was typed
    expect((packageFromDraft(filled(), "pkg://y").manifest as any).chapters).toEqual([{ title: "Начало", atSec: 0 }]);
  });
});

describe("studio draft: quiz and findings", () => {
  it("blank answers are dropped and the key follows its answer", () => {
    const d = rowsDraft();
    d.quiz = [{ prompt: "Q", options: ["", "wrong", "right", ""], correct: 2 }, { prompt: " ", options: ["a", "b"], correct: 0 }];
    expect(publishedQuiz(d)).toEqual([{ id: "q1", prompt: "Q", options: ["wrong", "right"], correct: 1 }]);
  });

  it("a complete draft has nothing blocking; each gap names where to fix it", () => {
    expect(publishBlockers(rowsDraft())).toEqual([]);
    expect(draftFindings(rowsDraft())).toEqual([]);

    const d = rowsDraft();
    d.title = " ";
    d.objective = "";
    d.beats[4]!.rows = [{ says: "", onScreen: "" }];
    d.beats[0]!.rows![0]!.onScreen = "";
    d.quiz = [{ prompt: "Which?", options: ["same", "Same"], correct: 0 }, { prompt: "And?", options: ["only one", ""], correct: 1 }, { prompt: "Key?", options: ["a", "b", ""], correct: 2 }];
    const f = draftFindings(d);
    expect(f.map((x) => x.code)).toEqual(["TITLE_MISSING", "OBJECTIVE_MISSING", "ROW_NO_SCREEN", "BEAT_EMPTY", "QUIZ_DUPLICATE", "QUIZ_OPTIONS", "QUIZ_KEY"]);
    expect(f.find((x) => x.code === "BEAT_EMPTY")).toMatchObject({ beat: 4, severity: "error" });
    expect(f.find((x) => x.code === "ROW_NO_SCREEN")).toMatchObject({ beat: 0, row: 0, severity: "warning" });
    expect(f.find((x) => x.code === "QUIZ_KEY")).toMatchObject({ question: 2 });
    expect(publishBlockers(d).map((x) => x.code)).toEqual(["TITLE_MISSING", "OBJECTIVE_MISSING", "BEAT_EMPTY", "QUIZ_DUPLICATE", "QUIZ_OPTIONS", "QUIZ_KEY"]);
    d.quiz = [];
    expect(draftFindings(d).some((x) => x.code === "QUIZ_MISSING")).toBe(true);
  });

  it("the objective is followed through: the recap and the quiz should come back to it", () => {
    expect(objectiveTerms("Light a character with key, fill and rim lights")).toEqual(["ligh", "charac", "fill", "light"]);
    expect(objectiveTerms("Объяснить, почему небо голубое")).toEqual(["объясн", "небо", "голубо"]);
    const d = rowsDraft();
    d.beats[5]!.rows = [{ says: "That is all for today, see you next time.", onScreen: "Bye" }];
    d.quiz = [{ prompt: "What is the capital of France?", options: ["Paris", "Rome"], correct: 0 }];
    expect(draftFindings(d).map((x) => [x.code, x.severity])).toEqual([["OBJECTIVE_NOT_IN_RECAP", "hint"], ["OBJECTIVE_NOT_IN_QUIZ", "hint"]]);
    expect(publishBlockers(d)).toEqual([]);
  });
});

describe("lesson recipes", () => {
  it("every recipe is the six template beats in order, and plans a lesson inside the 6–10 minute target", () => {
    expect(LESSON_RECIPES.length).toBeGreaterThanOrEqual(5);
    expect(new Set(LESSON_RECIPES.map((r) => r.id)).size).toBe(LESSON_RECIPES.length);
    for (const r of LESSON_RECIPES) {
      expect(r.beats.map((b) => b.role), r.id).toEqual([...DEFAULT_TEMPLATE]);
      expect(recipeTargetSec(r), r.id).toBeGreaterThanOrEqual(MIN_DURATION_SEC);
      expect(recipeTargetSec(r), r.id).toBeLessThanOrEqual(MAX_DURATION_SEC);
      for (const b of r.beats) { expect(b.say.length).toBeGreaterThan(15); expect(b.show.length).toBeGreaterThan(10); }
    }
    expect(recipeById("tool-demo").title).toBe("Show a technique in a tool");
    expect(recipeById("nope").id).toBe("concept");
    expect(recipeById(undefined).id).toBe("concept");
  });
});

describe("splitting a long line", () => {
  it("every piece fits one picture, nothing is lost, and cuts prefer sentence ends", () => {
    expect(MAX_ROW_WORDS).toBe(25);
    const text = "A key light shapes the form. It is the brightest light in the scene, and it decides where the shadows fall on the face. The fill light sits on the other side and softens those shadows without removing them. The rim light comes from behind, outlines the shoulders and hair, and separates the subject from the background.";
    const parts = splitSpeech(text);
    expect(parts.join(" ")).toBe(text);
    expect(parts.length).toBeGreaterThanOrEqual(3);
    for (const p of parts) { expect(p.split(" ").length).toBeLessThanOrEqual(MAX_ROW_WORDS); expect(speechSeconds(p)).toBeLessThanOrEqual(10); }
    expect(parts.filter((p) => /[.!?]$/.test(p)).length).toBeGreaterThanOrEqual(parts.length - 1);
  });
  it("short text is left alone; text with no punctuation is still cut", () => {
    expect(splitSpeech("  One short line.  ")).toEqual(["One short line."]);
    expect(splitSpeech("")).toEqual([]);
    const flat = Array.from({ length: 60 }, (_, i) => `w${i}`).join(" ");
    const parts = splitSpeech(flat);
    expect(parts.map((p) => p.split(" ").length)).toEqual([25, 25, 10]);
    expect(splitSpeech(Array.from({ length: 27 }, () => "w").join(" ")).map((p) => p.split(" ").length)).toEqual([25, 2]);
  });
});

describe("pictures and clips in the script", () => {
  const A = "a".repeat(64), B = "b".repeat(64);
  function withFiles(): LessonDraft {
    const d = rowsDraft();
    d.beats[3]!.rows = [
      { says: speech(15), onScreen: "The finished lamp", visual: "image", asset: { id: A, mime: "image/png", name: "lamp.png" } },
      { says: speech(15), onScreen: "", visual: "demo", asset: { id: B, mime: "video/webm", name: "turntable.webm" } },
      { says: speech(10), onScreen: "The same lamp again", visual: "image", asset: { id: A, mime: "image/png", name: "lamp.png" } },
      { says: speech(10), onScreen: "A reference photo", visual: "image" },
      { says: speech(10), onScreen: "Plain words", visual: "text", asset: { id: B, mime: "video/webm", name: "left over" } },
    ];
    return d;
  }

  it("the script names a file by its hash; the linter reads it as a picture like any other", () => {
    const text = toFountain(withFiles());
    expect(text).toContain(`[SCREEN image asset:${A} "The finished lamp"]`);
    expect(text).toContain(`[SCREEN demo asset:${B} ""]`);
    // a text row does not carry a file left over from when it was a picture
    expect(text).toContain('[SCREEN text "Plain words"]');
    const { doc, findings } = lintLesson(text);
    expect(findings.filter((f) => f.severity === "error")).toEqual([]);
    expect(doc.beats[3]!.directives).toHaveLength(5);
    expect(parseScreenArgs(doc.beats[3]!.directives[0]!.args)).toEqual({ asset: A, text: "The finished lamp" });
    expect(parseScreenArgs(doc.beats[3]!.directives[1]!.args)).toEqual({ asset: B, text: "" });
    expect(parseScreenArgs('"Just words"')).toEqual({ asset: null, text: "Just words" });
    expect(parseScreenArgs("scheme sunlight_scatter")).toEqual({ asset: null, text: "scheme sunlight_scatter" });
    expect(parseScreenArgs(`asset:${"z".repeat(64)} "not a hash"`).asset).toBeNull();
  });

  it("the package lists each slide's file, and the draft lists every file once", () => {
    const d = withFiles();
    const beat = timeline(d).beats[3]!;
    const screens = (packageFromDraft(d, "pkg://x").manifest as any).screens.filter((x: any) => x.atSec >= beat.startSec - 0.05 && x.atSec < beat.endSec - 0.05);
    expect(screens.map((x: any) => [x.kind, x.text, x.asset ?? null])).toEqual([
      ["image", "The finished lamp", A], ["demo", "", B], ["image", "The same lamp again", A], ["image", "A reference photo", null], ["text", "Plain words", null],
    ]);
    expect(draftAssets(d).map((a) => a.id)).toEqual([A, B]);
    expect(draftAssets(rowsDraft())).toEqual([]);
  });

  it("a saved draft opens with its files still attached", () => {
    const d = withFiles();
    const reopened = normalizeDraft(JSON.parse(JSON.stringify(d)) as LessonDraft);
    expect(reopened).toEqual(d);
    expect(draftAssets(reopened).map((a) => a.name)).toEqual(["lamp.png", "turntable.webm"]);
  });

  it("a picture with a file and no caption is on screen; a described picture with no file is a hint", () => {
    const f = draftFindings(withFiles());
    expect(f.filter((x) => x.code === "ROW_NO_SCREEN")).toEqual([]);
    expect(f.filter((x) => x.code === "ROW_NO_FILE")).toEqual([expect.objectContaining({ beat: 3, row: 3, severity: "hint" })]);
    expect(publishBlockers(withFiles())).toEqual([]);
  });
});
