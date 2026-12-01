import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseLesson } from "@saitory/lesson-format";
import { assetRefs, resolveAssets } from "../src/asset-files";
import { buildTimeline } from "../src/index";
import { playerSidecar } from "../src/sidecar";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("lamp")]);
const CLIP = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from("turntable")]);
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const A = sha(PNG), B = sha(CLIP), GONE = "c".repeat(64);
const script = `Title: T\nObjective: O\n\n.LESSON Demo\n\nPRESENTER\n[SCREEN image asset:${A} "The finished lamp"]\nLook at the silhouette first.\n[SCREEN demo asset:${B} ""]\nNow the turntable.\n[SCREEN image asset:${A} "Again"]\nThe same lamp once more.\n[SCREEN image asset:${GONE} "Never exported"]\nA picture that is missing.\n[SCREEN image "Only described"]\nWords only.\n[SCREEN text "Recap"]\nThat is all.\n`;

describe("files a script names", () => {
  const doc = parseLesson(script).doc;

  it("are listed once each, in script order; rows without a file name none", () => {
    expect(assetRefs(doc)).toEqual([A, B, GONE]);
    expect(assetRefs(parseLesson(`Title: T\nObjective: O\n\n.LESSON A\n\nPRESENTER\nhi\n[SCREEN text "x"]\n`).doc)).toEqual([]);
  });

  it("are copied for the render by hash; a missing file and a file that is not what its name says are reported, not used", () => {
    const dir = mkdtempSync(join(tmpdir(), "render-assets-"));
    const assetsDir = join(dir, "lesson.assets"), publicDir = join(dir, "public");
    mkdirSync(assetsDir);
    writeFileSync(join(assetsDir, `${A}.png`), PNG);
    writeFileSync(join(assetsDir, `${B}.webm`), CLIP);
    writeFileSync(join(assetsDir, `${A}.txt`), "not a picture type");
    const found = resolveAssets(assetRefs(doc), assetsDir, publicDir);
    expect(found.assets).toEqual({ [A]: { src: `lesson-assets/${A}.png`, mime: "image/png" }, [B]: { src: `lesson-assets/${B}.webm`, mime: "video/webm" } });
    expect(found.missing).toEqual([GONE]);
    expect(readFileSync(join(publicDir, "lesson-assets", `${A}.png`)).equals(PNG)).toBe(true);

    // someone replaced the file but kept its name
    writeFileSync(join(assetsDir, `${B}.webm`), "different bytes");
    const again = resolveAssets([B], assetsDir, join(dir, "public2"));
    expect(again).toEqual({ assets: {}, missing: [], mismatched: [`${B}.webm`] });
    expect(existsSync(join(dir, "public2", "lesson-assets", `${B}.webm`))).toBe(false);
    // no folder at all: everything is missing, nothing throws
    expect(resolveAssets([A], join(dir, "nope"), publicDir)).toEqual({ assets: {}, missing: [A], mismatched: [] });
  });

  it("each named file is its own shot in the timeline, with the hash still in its arguments", () => {
    const m = buildTimeline(doc);
    expect(m.segments.map((s) => s.screen?.kind)).toEqual(["image", "demo", "image", "image", "image", "text"]);
    expect(m.segments[0]!.screen!.args).toBe(`asset:${A} "The finished lamp"`);
  });
});

describe("sidecar for the player", () => {
  it("gives the render's chapters and captions in seconds", () => {
    const m = buildTimeline(parseLesson(script).doc);
    const sc = playerSidecar(m);
    expect(sc.chapters).toEqual([{ title: "Demo", atSec: 0 }]);
    expect(sc.captions).toHaveLength(6);
    expect(sc.captions[0]).toMatchObject({ startSec: 0, text: "Look at the silhouette first." });
    for (let i = 1; i < sc.captions.length; i++) expect(sc.captions[i]!.startSec).toBeGreaterThanOrEqual(sc.captions[i - 1]!.endSec - 0.11);
    expect(sc.captions.at(-1)!.endSec).toBeCloseTo(m.durationFrames / m.fps, 0);
    // a render at real speech timings: frames, not the script's estimate, decide the seconds
    expect(playerSidecar({ fps: 25, chapters: [{ frame: 50, title: "Why" }], subtitles: [{ startFrame: 50, endFrame: 125, text: "hi" }, { startFrame: 9, endFrame: 9, text: "empty" }] }))
      .toEqual({ chapters: [{ title: "Why", atSec: 2 }], captions: [{ startSec: 2, endSec: 5, text: "hi" }] });
  });
});
